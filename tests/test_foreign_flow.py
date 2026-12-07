import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from copy import deepcopy

from update_foreign_flow import parse_index_snapshot, parse_stock_trend_row, collect, collect_intraday, INVESTOR_CODES


class ForeignFlowTests(unittest.TestCase):
    def raw(self, day='2026-10-27'):
        return {'localTradedAt':day,'foreignHoldingRatio':'48.61','foreignHoldingStockQuantity':'355123730',
                'krx':{'foreignNetVolume':'-51049','organizationNetVolume':'113396','individualNetVolume':'-67933','tradingVolume':'3136495','closingPrice':'1374000'},
                'nxt':{'foreignNetVolume':'-2500','organizationNetVolume':'36537','individualNetVolume':'-51714','tradingVolume':'1665032','closingPrice':'1374000'}}

    def test_consolidated_hynix_matches_screenshot_without_double_counting_ownership(self):
        parsed=parse_stock_trend_row(self.raw())
        self.assertEqual(parsed['foreignNetShares'],-53549)
        self.assertEqual(parsed['institutionNetShares'],149933)
        self.assertEqual(parsed['individualNetShares'],-119647)
        self.assertEqual(parsed['volume'],4801527)
        self.assertEqual(parsed['foreignOwnershipPct'],48.61)
        self.assertEqual(parsed['foreignHeldShares'],355123730)
        self.assertNotIn('individualNetSharesEstimated',parsed)
        self.assertEqual(parsed['flowBasis'],'KRX+NXT')

    def test_krx_buy_can_be_consolidated_sell(self):
        row=self.raw('2026-10-22')
        row['krx']['foreignNetVolume']='25304';row['nxt']['foreignNetVolume']='-168045'
        self.assertEqual(parse_stock_trend_row(row)['foreignNetShares'],-142741)

    def test_pre_nxt_and_explicit_zero_volume_placeholder(self):
        row=self.raw('2025-03-21');row['nxt']=None
        self.assertEqual(parse_stock_trend_row(row)['foreignNetShares'],-51049)
        row['nxt']={'tradingVolume':'0','foreignNetVolume':None,'organizationNetVolume':None,'individualNetVolume':None}
        self.assertEqual(parse_stock_trend_row(row)['foreignNetShares'],-51049)
        row['nxt']['tradingVolume']='10'
        with self.assertRaisesRegex(ValueError,'Incomplete'):parse_stock_trend_row(row)

    def test_migration_fetches_full_history_and_replaces_legacy_not_mixes_it(self):
        legacy=[{'date':'2016-01-04','foreignNetShares':999},{'date':'2026-10-27','foreignNetShares':-51049}]
        pages=[{'items':[self.raw()],'hasNext':True,'cursor':'older'},
               {'items':[self.raw('2016-01-04'),self.raw('2015-12-30')],'hasNext':False}]
        with patch('update_foreign_flow.fetch_stock_page',side_effect=pages) as fetch:
            result=collect('000660',legacy)
        self.assertEqual(fetch.call_count,2)
        self.assertEqual([r['date'] for r in result],['2016-01-04','2026-10-27'])
        self.assertTrue(all(r['flowBasis']=='KRX+NXT' for r in result))
        self.assertEqual(legacy[0]['foreignNetShares'],999)

    def test_migration_rejects_lost_dates_and_broken_cursor(self):
        legacy=[{'date':'2016-01-04'}]
        with patch('update_foreign_flow.fetch_stock_page',return_value={'items':[self.raw()],'hasNext':False}):
            with self.assertRaisesRegex(ValueError,'migration'):collect('000660',legacy)
        with patch('update_foreign_flow.fetch_stock_page',return_value={'items':[self.raw()],'hasNext':True,'cursor':'repeat'}):
            with self.assertRaisesRegex(ValueError,'cursor'):collect('000660')

    def test_incremental_refresh_keeps_verified_archive_and_is_atomic_on_failure(self):
        existing=[parse_stock_trend_row(self.raw('2016-01-04')),parse_stock_trend_row(self.raw())]
        before=deepcopy(existing)
        with patch('update_foreign_flow.fetch_stock_page',return_value={'items':[self.raw(),self.raw('2026-06-01')],'hasNext':True,'cursor':'unused'}) as fetch:
            result=collect('000660',existing)
        self.assertEqual(fetch.call_count,1)
        self.assertEqual(result[0],existing[0])
        with patch('update_foreign_flow.fetch_stock_page',side_effect=ValueError('Unavailable')):
            with self.assertRaises(ValueError):collect('000660',existing)
        self.assertEqual(existing,before)

    def detailed(self, residual=0):
        values={'8000':37_88000000,'9000':-6415_49000000,'9001':22_25000000,
                '1000':458_96000000,'7100':5896_40000000+residual}
        return {'bizdate':'20261207','netAmounts':[
            {'investorGubun':code,'diffValue':str(values.get(code,0)),
             'buyPrice':str(max(values.get(code,0),0)),
             'sellPrice':str(max(-values.get(code,0),0))}
            for code in sorted(INVESTOR_CODES)]}

    def snapshot(self, row=None, basic=None):
        now=datetime(2026,12,7,13,7,tzinfo=timezone(timedelta(hours=9)))
        return parse_index_snapshot(row or self.detailed(),basic or {},now)

    def test_detailed_snapshot_reconciles_and_combines_foreigners(self):
        snapshot=self.snapshot(basic={'localTradedAt':'2026-12-07T13:06:00+09:00'})
        self.assertEqual(snapshot['sourceTime'],'13:06')
        self.assertEqual(snapshot['date'],'2026-12-07')
        self.assertEqual(snapshot['foreign'],-6393.24)
        self.assertEqual(snapshot['institution'],458.96)
        self.assertEqual(snapshot['individual'],37.88)
        self.assertEqual(snapshot['otherCorporation'],5896.4)
        self.assertAlmostEqual(sum(snapshot[k] for k in ('foreign','individual','institution','otherCorporation')),0)
        self.assertEqual(snapshot['flowSource'],'naver-detailed-KRX')
        self.assertEqual(snapshot['collectedAt'],'2026-12-07T13:07:00+09:00')

    def test_rounding_residue_is_preserved_not_forced_to_zero(self):
        snapshot=self.snapshot(self.detailed(-2_000000))
        self.assertAlmostEqual(sum(snapshot[k] for k in ('foreign','individual','institution','otherCorporation')),-0.02)

    def test_collection_time_fallback_and_date_mismatch(self):
        self.assertEqual(self.snapshot()['sourceTime'],'13:07')
        with self.assertRaisesRegex(ValueError,'dates differ'):
            self.snapshot(basic={'localTradedAt':'2026-12-04T15:30:00+09:00'})

    def test_missing_duplicate_and_invalid_category_values_are_rejected(self):
        row=self.detailed();row['netAmounts'].pop()
        with self.assertRaisesRegex(ValueError,'Incomplete'):self.snapshot(row)
        row=self.detailed();row['netAmounts'][-1]=deepcopy(row['netAmounts'][0])
        with self.assertRaisesRegex(ValueError,'Incomplete'):self.snapshot(row)
        for value in (None,'','NaN','1.5'):
            row=self.detailed();row['netAmounts'][0]['diffValue']=value
            with self.assertRaisesRegex(ValueError,'Incomplete'):self.snapshot(row)
        row=self.detailed();row['netAmounts'][0]['buyPrice']='1'
        with self.assertRaisesRegex(ValueError,'reconciliation'):self.snapshot(row)
        with self.assertRaisesRegex(ValueError,'totals do not reconcile'):
            self.snapshot(self.detailed(100_000000))

    def test_explicit_zero_categories_are_not_missing(self):
        row=self.detailed()
        for item in row['netAmounts']:
            item.update(diffValue='0',buyPrice='0',sellPrice='0')
        snapshot=self.snapshot(row)
        self.assertEqual([snapshot[k] for k in ('foreign','individual','institution','otherCorporation')],[0,0,0,0])

    def test_intraday_collection_preserves_legacy_and_failed_market(self):
        now=datetime(2026,12,7,13,7,tzinfo=timezone(timedelta(hours=9)))
        legacy={'date':'2026-12-07','time':'10:00','foreign':-2,'individual':1,'institution':4}
        previous={'KOSPI':[deepcopy(legacy)],'KOSDAQ':[deepcopy(legacy)]}
        before=deepcopy(previous)
        snapshot=self.snapshot()
        with patch('update_foreign_flow.datetime') as clock, patch('update_foreign_flow.fetch_index_snapshot',side_effect=[snapshot,ValueError('offline')]):
            clock.now.return_value=now
            result,warnings=collect_intraday(previous)
        self.assertEqual(previous,before)
        self.assertEqual(result['KOSDAQ'],before['KOSDAQ'])
        self.assertNotIn('otherCorporation',result['KOSPI'][0])
        self.assertEqual(result['KOSPI'][-1]['otherCorporation'],5896.4)
        self.assertEqual(result['KOSPI'][-1]['time'],'13:00')
        self.assertEqual(warnings,['KOSDAQ: ValueError'])


if __name__=='__main__':
    unittest.main()
