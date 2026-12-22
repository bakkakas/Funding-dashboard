import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import update_data as collector

class StockContractHistory(unittest.TestCase):
    def test_conversion_boundary_excludes_old_unit_history_and_preserves_boundary(self):
        start=1795132800000
        rows=[{'fundingTime':start-1,'fundingRate':.01}, {'fundingTime':start,'fundingRate':-.001}]
        pair={'exchange':'Bybit','symbol':'ANTUSDT','historyStartTime':start}
        with patch.object(collector.time,'time',return_value=(start+32.5*86400000)/1000),patch.object(collector,'_fetch_history',return_value=rows) as fetch:
            result=collector.fetch_history(pair,90,rows)
        self.assertEqual(result,[rows[1]])
        self.assertIsInstance(fetch.call_args.args[1],int)
        self.assertEqual(fetch.call_args.args[1],34)
        self.assertEqual(len(rows),2)
        with patch.object(collector,'_fetch_history',return_value=rows):
            self.assertEqual(collector.fetch_history({'exchange':'Bybit','symbol':'BTCUSDT'},90),rows)

    def test_targeted_refresh_keeps_unrelated_failed_pairs_and_errors(self):
        pair={'exchange':'Bybit','symbol':'ANTUSDT','assetId':'ANT','assetName':'Anthropic','fundingIntervalHours':8,'historyStartTime':1795132800000}
        other={'key':'Bybit:BTCUSDT','symbol':'BTCUSDT','assetId':'BTC','exchange':'Bybit','available':False,'latest':{'available':False},'rows':[],'windows':{}}
        previous={'pairs':{'Bybit:BTCUSDT':other},'meta':{'lastSuccessAt':123,'errors':[{'key':'Bybit:BTCUSDT','error':'old outage'},{'key':'Bybit:ANTUSDT','error':'old ANT outage'}]}}
        with tempfile.TemporaryDirectory() as temp:
            data=Path(temp)/'funding_data.json';data.write_text(json.dumps(previous))
            with patch.object(collector,'DATA_PATH',data),patch.object(collector,'ALERTS_PATH',Path(temp)/'alerts.json'),patch.object(collector,'PAIRS',[pair]),patch.object(collector,'fetch_history',return_value=[]),patch.object(collector,'fetch_latest',return_value={'available':True,'lastFundingRate':.001,'markPrice':145,'indexPrice':145}):
                with self.assertRaises(SystemExit):collector.main('ANT')
                result=json.loads(data.read_text())
                self.assertEqual(result['pairs']['Bybit:BTCUSDT'],other)
                self.assertTrue(result['pairs']['Bybit:ANTUSDT']['available'])
                self.assertEqual(result['pairs']['Bybit:ANTUSDT']['historyStartTime'],pair['historyStartTime'])
                self.assertEqual(result['meta']['errors'],[previous['meta']['errors'][0]])
                self.assertEqual(result['meta']['status'],'partial')
                self.assertEqual(result['meta']['lastSuccessAt'],123)
                unchanged=data.read_bytes()
                with self.assertRaisesRegex(ValueError,'Unknown funding asset'):collector.main('DOES-NOT-EXIST')
                self.assertEqual(data.read_bytes(),unchanged)
