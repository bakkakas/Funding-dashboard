import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import update_data as collector
from funding_dashboard.persistence import write_json

class FailureContract(unittest.TestCase):
    def test_failed_source_preserves_previous_rows_and_surfaces_failure(self):
        pair=collector.PAIRS[0]
        with tempfile.TemporaryDirectory() as temp:
            data=Path(temp)/'funding.json';alerts=Path(temp)/'alerts.json'
            key=f"{pair['exchange']}:{pair['symbol']}"
            # Derive the production key from the failure result before checking retained rows.
            with patch.object(collector,'DATA_PATH',data),patch.object(collector,'ALERTS_PATH',alerts),patch.object(collector,'PAIRS',[pair]),patch.object(collector,'fetch_history',side_effect=RuntimeError('simulated outage')):
                with self.assertRaises(SystemExit):collector.main()
                result=json.loads(data.read_text());key=result['meta']['errors'][0]['key']
                self.assertEqual(set(result['pairs'][key]['windows']),set(collector.WINDOWS))
                result['pairs'][key]['latest']={'available':True,'lastFundingRate':0.01}
                result['pairs'][key]['rows']=[{'fundingTime':1,'fundingRate':0.01}]
                write_json(data,result)
                with self.assertRaises(SystemExit):collector.main()
                result=json.loads(data.read_text())
                self.assertEqual(result['pairs'][key]['rows'],[{'fundingTime':1,'fundingRate':0.01}])
                self.assertEqual(result['meta']['status'],'partial')
                self.assertFalse(result['pairs'][key]['available'])
                self.assertFalse(result['pairs'][key]['latest']['available'])
                self.assertEqual(result['pairs'][key]['latest']['lastFundingRate'],0.01)
    def test_invalid_json_number_does_not_damage_good_file(self):
        with tempfile.TemporaryDirectory() as temp:
            target=Path(temp)/'data.json';target.write_text('{"good":1}')
            with self.assertRaises(ValueError):write_json(target,{'bad':float('nan')})
            self.assertEqual(target.read_text(),'{"good":1}')
