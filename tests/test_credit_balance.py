import importlib.util
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('credit', Path(__file__).resolve().parents[1] / 'scripts/update_credit_balance.py')
credit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(credit)

class CreditBalances(unittest.TestCase):
    def test_market_mapping_and_order(self):
        rows = credit.parse_rows({'ds1': [
            {'TMPV1': '20261106', 'TMPV2': 28385643, 'TMPV3': 22067114, 'TMPV4': 6318529, 'TMPV5': 27035},
            {'TMPV1': '합계'},
            {'TMPV1': '20261105', 'TMPV2': 28771509, 'TMPV3': 22320468, 'TMPV4': 6451041}]})
        self.assertEqual(rows[-1], {'date': '2026-11-06', 'KOSPI': 22067114, 'KOSDAQ': 6318529})
        self.assertEqual(rows[0]['date'], '2026-11-05')
        self.assertEqual(rows[-1]['KOSPI'] / 100, 220671.14)

    def test_invalid_data_rejected(self):
        for value in [None, 0, -1, float('nan'), True]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                credit.parse_rows({'ds1': [{'TMPV1': '20261106', 'TMPV2': 30, 'TMPV3': value, 'TMPV4': 10}]})
        with self.assertRaises(ValueError):
            credit.parse_rows({'ds1': [{'TMPV1': '20261106', 'TMPV2': 300, 'TMPV3': 20, 'TMPV4': 10}]})
        with self.assertRaises(ValueError):
            credit.parse_rows({'ds1': []})

    def test_fetch_failure_does_not_write(self):
        from unittest.mock import patch
        import tempfile
        import json
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'credit.json'
            original = json.dumps({'rows':[{'date':'2026-11-06','KOSPI':22067114,'KOSDAQ':6318529}]})
            path.write_text(original)
            with patch.object(credit, 'OUTPUT', path), patch.object(credit, 'fetch_rows', side_effect=TimeoutError), self.assertRaises(TimeoutError):
                credit.main()
            self.assertEqual(path.read_text(), original)

class SourceResponses(unittest.TestCase):
    def test_blocked_response_is_explicit(self):
        from unittest.mock import Mock
        response = Mock(headers={'X-BotManager-Location': 'https://example.invalid/deny'})
        with self.assertRaises(credit.SourceBlockedError):
            credit.read_response(response)
        response.read.assert_not_called()

    def test_empty_response_rejected(self):
        from unittest.mock import Mock
        with self.assertRaisesRegex(ValueError, 'empty response'):
            credit.read_response(Mock(headers={}, read=lambda: b''))

    def test_block_does_not_retry(self):
        from unittest.mock import Mock, patch
        from datetime import date
        response = Mock(headers={'X-BotManager-Location':'deny'})
        manager = Mock()
        manager.__enter__ = Mock(return_value=response)
        manager.__exit__ = Mock(return_value=False)
        with patch.object(credit, 'urlopen', return_value=manager) as request:
            with self.assertRaises(credit.SourceBlockedError):
                credit.fetch_rows(date(2026,11,25), date(2026,12,1))
            self.assertEqual(request.call_count, 1)

    def test_valid_response(self):
        from unittest.mock import Mock
        raw=b'{"ds1":[{"TMPV1":"20261127","TMPV2":30,"TMPV3":20,"TMPV4":10}]}'
        self.assertEqual(credit.read_response(Mock(headers={}, read=lambda: raw))[0]['date'], '2026-11-27')
