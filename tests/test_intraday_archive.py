import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scripts.intraday_archive import archive_intraday, in_session
import update_foreign_flow as collector


def row(day='2026-08-14', time='10:00', foreign=5):
    return {'date': day, 'time': time, 'sourceTime': time, 'foreign': foreign, 'institution': -5, 'individual': 0}


class IntradayArchiveTests(unittest.TestCase):
    def test_confirmed_shifted_session(self):
        self.assertFalse(in_session(row('2026-11-19', '09:30')))
        self.assertTrue(in_session(row('2026-11-19', '16:30')))
        self.assertFalse(in_session(row('2026-11-20', '16:30')))

    def test_merge_keeps_old_dates_failed_markets_and_unknown_values(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            archive_intraday([{'KOSPI': [row()], 'KOSDAQ': [row()]}], directory)
            index = archive_intraday([{'KOSPI': [row(foreign=7), row('2026-12-16')]}], directory)
            old = json.loads((directory / '2026-08-14.json').read_text())['marketIntraday']
            self.assertEqual(old['KOSPI'][0]['foreign'], 7)
            self.assertEqual(old['KOSDAQ'][0]['foreign'], 5)
            self.assertNotIn('otherCorporation', old['KOSPI'][0])
            self.assertEqual([d['date'] for d in index['dates']], ['2026-08-14', '2026-12-16'])
            self.assertEqual(index['dates'][-1]['markets'], {'KOSPI': 1, 'KOSDAQ': 0})
            before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in directory.iterdir()}
            archive_intraday([{'KOSPI': [row(foreign=7), row('2026-12-16')]}], directory)
            self.assertEqual(before, {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in directory.iterdir()})

    def test_index_counts_only_actual_session_points_and_rejects_invalid_dates(self):
        with tempfile.TemporaryDirectory() as temp:
            index = archive_intraday([{'KOSPI': [row(), row(time='16:00'), row('../evil'), row('2026-02-30'), row(time='99:00'), row('2026-12-15', '18:00')]}], Path(temp))
            self.assertEqual(index['dates'], [{'date': '2026-08-14', 'markets': {'KOSPI': 1, 'KOSDAQ': 0}}])
            self.assertEqual(len(list(Path(temp).glob('*.json'))), 2)

    def test_malformed_saved_archive_fails_without_overwrite(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / '2026-08-14.json'
            path.write_text('broken')
            with self.assertRaises(ValueError):
                archive_intraday([{'KOSPI': [row()]}], Path(temp))
            self.assertEqual(path.read_text(), 'broken')

    def test_collector_archives_previous_window_before_pruning_and_new_observations(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp);output = root / 'live.json';directory = root / 'archive'
            output.write_text(json.dumps({'stocks': {}, 'marketIntraday': {'KOSPI': [row()]}}))
            with patch.object(collector, 'OUTPUT', output), patch.object(collector, 'collect', return_value=[{'date': '2026-12-16'}]), patch.object(collector, 'collect_intraday', return_value=({'KOSPI': [row('2026-12-16')]}, [])), patch.object(collector, 'archive_intraday', side_effect=lambda data: archive_intraday(data, directory)):
                collector.main()
            self.assertTrue((directory / '2026-08-14.json').exists())
            self.assertTrue((directory / '2026-12-16.json').exists())
            live = json.loads(output.read_text())
            self.assertEqual(live['marketIntraday']['KOSPI'][0]['date'], '2026-12-16')


if __name__ == '__main__':
    unittest.main()
