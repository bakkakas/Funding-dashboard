import importlib.util
import ssl
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError, URLError


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location(
    "earnings_collector", ROOT / "scripts/update_earnings_comparison.py"
)
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class EarningsCollectorRetryTests(unittest.TestCase):
    def test_ssl_eof_transport_failure_is_retried(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"ok":true}'
        failure = URLError(ssl.SSLEOFError(8, "unexpected EOF"))
        with patch.object(collector.urllib.request, "urlopen", side_effect=[failure, response]) as request:
            sleep = MagicMock()
            self.assertEqual(collector.get("https://example.invalid", sleep=sleep), '{"ok":true}')
        self.assertEqual(request.call_count, 2)
        sleep.assert_called_once_with(1)

    def test_timeout_stops_after_bounded_attempts(self):
        with patch.object(collector.urllib.request, "urlopen", side_effect=TimeoutError("timed out")) as request:
            sleep = MagicMock()
            with self.assertRaises(TimeoutError):
                collector.get("https://example.invalid", sleep=sleep)
        self.assertEqual(request.call_count, collector.MAX_ATTEMPTS)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2])

    def test_access_denial_is_not_retried(self):
        failure = HTTPError("https://example.invalid", 403, "Forbidden", {}, None)
        with patch.object(collector.urllib.request, "urlopen", side_effect=failure) as request:
            sleep = MagicMock()
            with self.assertRaises(HTTPError):
                collector.get("https://example.invalid", sleep=sleep)
        self.assertEqual(request.call_count, 1)
        sleep.assert_not_called()


if __name__ == "__main__":
    unittest.main()
