import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("collector", Path(__file__).parents[1] / "scripts/update_stock_research.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
BASE = "https://news.skhynix.com/en/category/ir/"

def anchor(url):
    return f'<a href="{url}">article</a>'

class StockResearchTests(unittest.TestCase):
    def test_ir_pagination_and_real_articles_only(self):
        first = ''.join(map(anchor, [BASE+'page/2/', BASE+'page/2/',
            'https://news.skhynix.com/en/q3-2026-business-results/',
            'https://news.skhynix.com/en/tag/first-quarter-2026/',
            'https://evil.example/en/q1-2026-business-results/',
            'https://news.skhynix.com/en/q2-2026-earnings-conference-call-invitation/']))
        second = ''.join(map(anchor, [
            'https://news.skhynix.com/en/2023-first-quarter-financial-results/',
            'https://news.skhynix.com/en/sk-hynix-reports-2022-and-fourth-quarter-financial-results/',
            'https://news.skhynix.com/en/sk-hynix-announces-fy25-financial-results/',
            'https://news.skhynix.com/en/sk-hynix-inc-reports-first-quarter-2021-results/',
            'https://news.skhynix.com/en/sk-hynix-inc-reports-first-quarter-2020-results/']))
        with patch.object(m, 'MIN_YEAR', 2021), patch.object(m, 'fetch', side_effect=lambda url: {BASE:first,BASE+'page/2/':second}[url]) as fetch:
            data=m.hynix()
        self.assertEqual(fetch.call_count,2)
        self.assertEqual(data['source'],BASE)
        self.assertEqual({r['period'] for r in data['reports']}, {'2026 Q3','2023 Q1','2022 Q4','2025 Q4','2021 Q1'})
        self.assertTrue(all('/tag/' not in r['url'] for r in data['reports']))

    def test_failed_page_rejects_partial_hynix_snapshot(self):
        with patch.object(m,'fetch', side_effect=[anchor(BASE+'page/2/'),RuntimeError('403 page2')]):
            with self.assertRaisesRegex(RuntimeError,'403 page2'):m.hynix()

    def test_pagination_is_bounded(self):
        first=''.join(anchor(BASE+f'page/{i}/') for i in range(2,23))
        with patch.object(m,'fetch',return_value=first) as fetch:
            with self.assertRaisesRegex(ValueError,'safety limit'):m.hynix()
            self.assertEqual(fetch.call_count,1)

    def test_fetch_error_names_source(self):
        url=BASE+'page/2/'
        with patch.object(m.urllib.request,'urlopen',side_effect=HTTPError(url,403,'Forbidden',{},None)):
            with self.assertRaisesRegex(RuntimeError,'page/2/.*403'):m.fetch(url)

    def good(self):
        return {'source':'https://example.com','reports':[{'year':2026,'period':'2026 Q3','url':'https://example.com/report'}]}

    def test_partial_success_keeps_failed_file_but_writes_other_issuers(self):
        def fail():raise RuntimeError('blocked source 403')
        with tempfile.TemporaryDirectory() as folder:
            out=Path(folder);old='{"updatedAt":"old","reports":[]}'
            (out/'bad.json').write_text(old)
            summary=out/'summary.md'
            with patch.dict(os.environ,{'GITHUB_STEP_SUMMARY':str(summary)}):
                with self.assertRaises(SystemExit) as error:m.main(out,{'first':self.good,'bad':fail,'last':self.good})
            self.assertEqual(error.exception.code,1)
            self.assertEqual((out/'bad.json').read_text(),old)
            self.assertEqual(json.loads((out/'last.json').read_text())['reports'][0]['period'],'2026 Q3')
            self.assertTrue((out/'first.json').exists())
            self.assertIn('Collected 2 issuer(s); failed 1',summary.read_text())
            self.assertIn('bad: blocked source 403',summary.read_text())
            self.assertEqual(list(out.glob('*.tmp')),[])

    def test_empty_or_unserializable_result_does_not_overwrite(self):
        for result in [{'reports':[]},{'reports':[{'year':2026,'period':'2026 Q3','value':float('nan')}]}]:
            with tempfile.TemporaryDirectory() as folder:
                p=Path(folder)/'bad.json';p.write_text('last good')
                with self.assertRaises(SystemExit):m.main(folder,{'bad':lambda:result})
                self.assertEqual(p.read_text(),'last good')

    def test_all_success_returns_normally(self):
        with tempfile.TemporaryDirectory() as folder:
            m.main(folder,{'ok':self.good})
            self.assertTrue((Path(folder)/'ok.json').exists())

if __name__ == '__main__':unittest.main()
