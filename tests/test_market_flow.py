import unittest,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('market_flow',Path(__file__).resolve().parents[1]/'scripts/update_market_flow.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class MarketFlowTest(unittest.TestCase):
 def row(self):return {'bizdate':'20261109','netAmounts':[{'investorGubun':code,'diffValue':'1000000','buyPrice':'1000000','sellPrice':'0'} for code in ('1000','2000','3000','3100','4000','5000','6000','7000')]+[{'investorGubun':'9000','diffValue':'-100000000','buyPrice':'200000000','sellPrice':'300000000'},{'investorGubun':'8000','diffValue':'50000000','buyPrice':'50000000','sellPrice':'0'},{'investorGubun':'9001','diffValue':'90000000'}]}
 def test_amounts_not_share_counts_or_other_foreign(self):
  r=m.parse_row(self.row());self.assertEqual(r['foreignNetKRW'],-100000000);self.assertEqual(r['individualNetKRW'],50000000);self.assertEqual(r['date'],'2026-11-09');self.assertEqual(r['institutionNetKRW'],8000000)
 def test_gross_foreign_amounts_retained_and_nonnegative(self):
  parsed=m.parse_row(self.row())
  self.assertEqual(parsed['foreignBuyKRW'],200000000)
  self.assertEqual(parsed['foreignSellKRW'],300000000)
  r=self.row();r['netAmounts'][8].update(buyPrice='-100000000',sellPrice='0')
  with self.assertRaises(ValueError):m.parse_row(r)
 def test_legacy_snapshot_without_gross_fields_triggers_backfill(self):
  from unittest.mock import patch
  old=self.snapshot(self.row());del old['markets']['KOSPI']['records'][0]['foreignBuyKRW']
  with patch.object(m,'get',return_value={'content':[self.row()]}):self.assertTrue(m.needs_refresh(old))
 def test_reconciliation(self):
  r=self.row();r['netAmounts'][8]['buyPrice']='1'
  with self.assertRaises(ValueError):m.parse_row(r)
 def test_missing_foreign_rejected(self):
  r=self.row();r['netAmounts']=[x for x in r['netAmounts'] if x['investorGubun']!='9000']
  with self.assertRaises(KeyError):m.parse_row(r)
 def test_bool_not_numeric(self):
  with self.assertRaises(ValueError):m.amount(True)
 def test_other_corporations_use_published_code_not_balancing_residual(self):
  r=self.row();r['netAmounts'].append({'investorGubun':'7100','diffValue':'-7000000','buyPrice':'3000000','sellPrice':'10000000'})
  parsed=m.parse_row(r)
  self.assertEqual(parsed['otherCorporationNetKRW'],-7000000)
  self.assertEqual(parsed['foreignNetKRW'],-100000000)
  self.assertEqual(parsed['otherForeignNetKRW'],90000000)
  r['netAmounts'][-1]['diffValue']='0'
  with self.assertRaises(ValueError):m.parse_row(r)
 def test_missing_corporation_is_not_zero(self):
  r=self.row();self.assertIsNone(m.parse_row(r)['otherCorporationNetKRW'])
  r['netAmounts'].append({'investorGubun':'7100','diffValue':'0','buyPrice':'1000000','sellPrice':'1000000'})
  self.assertEqual(m.parse_row(r)['otherCorporationNetKRW'],0)
 def test_existing_history_without_corporations_is_backfilled_past_recent_window(self):
  from unittest.mock import patch
  from urllib.parse import urlparse,parse_qs
  old=[{'date':'2016-01-04','institutionNetKRW':1,'tradingValueKRW':1,'close':123},
       {'date':'2026-11-09','institutionNetKRW':1,'tradingValueKRW':1,'close':456}]
  pages=[]
  def get(url):
   if '/trend/daily?' not in url:return []
   page=int(parse_qs(urlparse(url).query)['startIdx'][0]);pages.append(page)
   row=self.row();row['bizdate']=['20261109','20260901','20160104'][page]
   row['netAmounts'].append({'investorGubun':'7100','diffValue':'1000000','buyPrice':'1000000','sellPrice':'0'})
   return {'content':[row],'last':page==2}
  with patch.object(m,'get',side_effect=get),patch.object(m,'collect_volume',return_value={}):rows=m.collect('KOSPI',old)
  self.assertEqual(pages,[0,1,2]);self.assertEqual(rows[0]['otherCorporationNetKRW'],1000000);self.assertEqual(rows[0]['foreignBuyKRW'],200000000)
  self.assertEqual(rows[0]['close'],123);self.assertEqual(rows[-1]['close'],456)
 def test_collection_excludes_today_and_joins_prices_by_date(self):
  from unittest.mock import patch
  today=m.datetime.now(m.KST).date()
  yesterday=today-m.timedelta(days=1)
  live=self.row();live['bizdate']=today.strftime('%Y%m%d')
  closed=self.row();closed['bizdate']=yesterday.strftime('%Y%m%d')
  def get(url):
   if '/trend/daily?' in url:return {'content':[live,closed],'last':True}
   return [{'localTradedAt':yesterday.isoformat(),'closePrice':'1,234.56','compareToPreviousClosePrice':'-10.25'},{'localTradedAt':'2015-12-31','closePrice':'1,200'}]
  with patch.object(m,'get',side_effect=get),patch.object(m,'collect_volume',return_value={}):rows=m.collect('KOSPI',[])
  self.assertEqual(len(rows),1);self.assertEqual(rows[0]['date'],yesterday.isoformat());self.assertEqual(rows[0]['close'],1234.56);self.assertAlmostEqual(rows[0]['previousClose'],1244.81)
 def test_price_failure_does_not_discard_market_amounts(self):
  from unittest.mock import patch
  def get(url):
   if '/trend/daily?' in url:return {'content':[self.row()],'last':True}
   raise OSError('price unavailable')
  with patch.object(m,'get',side_effect=get),patch.object(m,'collect_volume',return_value={}):rows=m.collect('KOSPI',[])
  self.assertEqual(rows[0]['foreignNetKRW'],-100000000);self.assertIsNone(rows[0]['close'])
 def test_trading_value_is_one_side_and_requires_complete_investors(self):
  items={code:{'buyPrice':'1000000000000','sellPrice':'1000000000000'} for code in m.TRADING_CODES}
  self.assertEqual(m.trading_value(items),12000000000000)
  items.pop('7100');self.assertIsNone(m.trading_value(items))
 def test_trading_value_reconciles_and_never_confuses_missing_with_zero(self):
  items={code:{'buyPrice':'0','sellPrice':'0'} for code in m.TRADING_CODES}
  self.assertEqual(m.trading_value(items),0)
  items['9000']['sellPrice']='1000000';self.assertEqual(m.trading_value(items),0)
  items['9000']['sellPrice']='100000000';self.assertIsNone(m.trading_value(items))
  items['9000']['sellPrice']=None;self.assertIsNone(m.trading_value(items))
  items['9000']['sellPrice']='-1';self.assertIsNone(m.trading_value(items))
 def test_volume_native_units_and_invalid_records(self):
  self.assertEqual(m.parse_volume_xml('<protocol><item data="20261109|1|2|1|2|248140"/><item data="20261106|1|2|1|2|0"/></protocol>'),{'2026-11-09':248140,'2026-11-06':0})
  for value in ['-1','bad']:
   with self.assertRaises(ValueError):m.parse_volume_xml(f'<protocol><item data="20261109|1|2|1|2|{value}"/></protocol>')
 def test_volume_failure_preserves_previous_value(self):
  from unittest.mock import patch
  old={'date':'2026-11-09','close':123,'volumeThousandShares':248140,'tradingValueKRW':1}
  def get(url):
   if '/trend/daily?' in url:return {'content':[self.row()],'last':True}
   return []
  with patch.object(m,'get',side_effect=get),patch.object(m,'collect_volume',side_effect=OSError('unavailable')):rows=m.collect('KOSPI',[old])
  self.assertEqual(rows[0]['volumeThousandShares'],248140)
  self.assertEqual(rows[0]['foreignNetKRW'],-100000000)
 def snapshot(self,row):
  return {'markets':{market:{'records':[{**m.parse_row(row),'previousClose':123}]} for market in ('KOSPI','KOSDAQ')}}
 def test_catchup_detects_previous_day_missing_and_excludes_today(self):
  from unittest.mock import patch
  prior=self.row();prior['bizdate']='20261211'
  yesterday=self.row();yesterday['bizdate']='20261214'
  today=self.row();today['bizdate']='20261215'
  now=m.datetime(2026,12,15,10,tzinfo=m.KST)
  with patch.object(m,'get',return_value={'content':[today,yesterday]}):
   self.assertTrue(m.needs_refresh(self.snapshot(prior),now))
   self.assertFalse(m.needs_refresh(self.snapshot(yesterday),now))
 def test_catchup_uses_source_on_weekends_holidays_and_preserves_newer_data(self):
  from unittest.mock import patch
  friday=self.row();friday['bizdate']='20261211'
  with patch.object(m,'get',return_value={'content':[friday]}):
   for day in (12,13,14):
    self.assertFalse(m.needs_refresh(self.snapshot(friday),m.datetime(2026,12,day,10,tzinfo=m.KST)))
   newer=self.row();newer['bizdate']='20261214'
   self.assertFalse(m.needs_refresh(self.snapshot(newer),m.datetime(2026,12,15,10,tzinfo=m.KST)))
 def test_catchup_detects_revised_amounts_and_missing_second_market(self):
  from unittest.mock import patch
  old=self.snapshot(self.row());old['markets']['KOSDAQ']['records'][0]['foreignNetKRW']=1
  with patch.object(m,'get',return_value={'content':[self.row()]}):
   self.assertTrue(m.needs_refresh(old))
   old['markets']['KOSDAQ']['records']=[]
   self.assertTrue(m.needs_refresh(old))
 def test_catchup_source_failure_is_not_silently_current(self):
  from unittest.mock import patch
  with patch.object(m,'get',side_effect=OSError('upstream')):
   with self.assertRaises(OSError):m.needs_refresh(self.snapshot(self.row()))
  with patch.object(m,'get',return_value={'content':[]}):
   with self.assertRaises(ValueError):m.needs_refresh(self.snapshot(self.row()))
 def test_current_snapshot_is_byte_unchanged(self):
  from unittest.mock import patch
  from tempfile import TemporaryDirectory
  import json
  with TemporaryDirectory() as tmp:
   p=Path(tmp)/'snapshot.json';p.write_text(json.dumps(self.snapshot(self.row())))
   before=p.read_bytes()
   with patch.object(m,'OUTPUT',p),patch.object(m,'get',return_value={'content':[self.row()]}),patch.object(m,'collect') as collect:
    self.assertEqual(m.main(True),0);collect.assert_not_called()
   self.assertEqual(p.read_bytes(),before)
 def test_failed_market_preserves_rows_but_returns_failure(self):
  from unittest.mock import patch
  from tempfile import TemporaryDirectory
  import json
  with TemporaryDirectory() as tmp:
   p=Path(tmp)/'snapshot.json';old=self.snapshot(self.row());p.write_text(json.dumps(old))
   with patch.object(m,'OUTPUT',p),patch.object(m,'collect',side_effect=OSError('upstream')):
    self.assertEqual(m.main(),1)
   after=json.loads(p.read_text())
   self.assertEqual(len(after['collectionWarnings']),2)
   for market in old['markets']:self.assertEqual(after['markets'][market]['records'],old['markets'][market]['records'])
