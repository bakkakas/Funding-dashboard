import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  liquidityMetrics,
  nextUnlock,
  renderLiquiditySummary,
  formatCumulativeUsd,
  formatLiquidityShares,
  renderLiquidity,
  validateLiquidity,
} from "../js/stock-liquidity.js";
import { stockMarketCap } from "../js/stock-research.js";
import { renderOwnership } from "../js/stock-ownership.js";
const ownership = JSON.parse(
  await readFile(new URL("../data/ownership/stock-ant.json", import.meta.url)),
);
const data = ownership.liquidity;
const quote = {
  issuer: { id: "stock-ant", currency: "USD" },
  price: 131.4,
  asOf: "2026-12-16T16:00:00-05:00",
};

test("economic denominator includes actual additional IPO issuance, not zero-right shares or a second private placement", () => {
  validateLiquidity(data);
  assert.equal(data.economicShares, 7583103996 + 147000000 + 5636538278);
  assert.equal(data.ipoShares, 980000000 + data.additionalIpoShares);
  assert.equal(data.concurrentRestrictedShares, 313253007);
  assert.equal(data.nonEconomicShares, 2);
  assert.equal(data.floatEstimate, 1390000000);
  assert.equal(data.floatHoldingsAsOf, null);
  assert.notEqual(data.floatProviderTotal, data.economicShares);
  const html = renderLiquidity(data, quote);
  assert.match(html, /보유 기준일은 미공개/);
  assert.match(html, /전체 주식 수 · 기준/);
});
test("unlock ratios keep fixed denominators; cumulative float starts after the observed baseline", () => {
  const m = liquidityMetrics(data, quote);
  const next = m.events.find((x) => x.id === "2027-01-05");
  assert.equal(next.maxShares, 303000000);
  assert.equal(next.capitalPercent, (303000000 / 13366642274) * 100);
  assert.equal(next.floatPercent, (303000000 / 1390000000) * 100);
  assert.equal(next.releaseValue, 303000000 * 131.4);
  assert.equal(m.totalValue, 13366642274 * 131.4);
  assert.equal(m.events[0].projectedFloat, null);
  assert.equal(m.events[0].projectedFloatPercent, null);
  assert.equal(m.events[1].projectedFloatValue, null);
  assert.equal(next.projectedFloat, 1693000000);
  assert.equal(next.projectedFloatValue, 1693000000 * 131.4);
  assert.equal(m.events.find(x => x.id === '2027-01-19').projectedFloat, 2046000000);
  assert.equal(m.events.find(x => x.id === '2027-02-02').projectedFloat, 2399000000);
  assert.equal(m.events.find(x => x.id === 'fy26').projectedFloat, 4099000000);
  let cumulative = data.floatEstimate;
  for(const row of m.events.slice(2)) {
    cumulative += row.maxShares;
    assert.equal(row.projectedFloat, cumulative);
    assert.equal(row.projectedFloatPercent, cumulative / data.economicShares * 100);
    assert.equal(row.projectedFloatValue, cumulative * quote.price);
  }
  // Maximum-release scenario includes unissued securities; never silently cap it
  // at the historical issued-share denominator or represent it as actual float.
  assert.ok(cumulative > data.economicShares);
  assert.equal(liquidityMetrics(data, {...quote,price:262.8}).events.at(-1).projectedFloatValue,
    m.events.at(-1).projectedFloatValue * 2);
  assert.equal(m.floatValue, 1390000000 * 131.4); // never re-add already elapsed releases
  assert.ok(m.events.find((x) => x.id === "q1-or-180").floatPercent > 100);
  assert.ok(
    m.events.reduce((n, x) => n + x.maxShares, 0) > data.economicShares,
  );
  assert.equal(
    liquidityMetrics(data, { ...quote, price: 262.8 }).totalValue,
    m.totalValue * 2,
  );
});
test("full schedule preserves disclosed rounded totals and conditional earnings dates", () => {
  assert.equal(data.events.length, 23);
  assert.equal(data.events.filter((x) => x.date !== null).length, 5);
  assert.equal(
    data.events.find((x) => x.id === "2027-01-19").maxShares,
    353000000,
  ); // not rounded A+N sum of 354m
  assert.equal(data.events.find((x) => x.id === "fy26").maxShares, 1700000000); // not inferred 1.769b
  for (const id of ["fy26", "fy26-13", "q1-or-180", "q2", "q3-or-365"])
    assert.equal(data.events.find((x) => x.id === id).date, null);
  const base = new Date("2026-11-18T00:00:00Z");
  const plus = (n) => new Date(+base + n * 86400000).toISOString().slice(0, 10);
  assert.match(
    data.events.find((x) => x.id === "q1-or-180").timing,
    new RegExp(plus(180)),
  );
  assert.match(
    data.events.find((x) => x.id === "q3-or-365").timing,
    new RegExp(plus(365)),
  );
});
test("missing, invalid, wrong-currency and wrong-issuer prices never produce stored or zero-valued market caps", () => {
  for (const q of [
    null,
    { ...quote, price: 0 },
    { ...quote, price: NaN },
    { ...quote, price: Infinity },
    { ...quote, asOf: null },
    { ...quote, issuer: { id: "stock-amzn", currency: "USD" } },
    { ...quote, issuer: { id: "stock-ant", currency: "KRW" } },
  ]) {
    const m = liquidityMetrics(data, q);
    assert.equal(m.totalValue, null);
    assert.equal(m.floatValue, null);
    assert.ok(m.events.every((x) => x.releaseValue === null && x.projectedFloatValue === null));
    assert.equal(m.events[2].projectedFloat, 1693000000);
    assert.match(renderLiquidity(data, q), /시세 미제공/);
    assert.equal(m.events[0].maxShares, 315000000);
  }
});
test("corrupt liquidity fails separately from valid ownership; sources and rendered text are safe", () => {
  const broken = structuredClone(data);
  broken.economicShares++;
  assert.throws(() => validateLiquidity(broken));
  const html = renderOwnership({ ...ownership, liquidity: broken }, quote);
  assert.match(html, /유통·언락 자료를 확인할 수 없습니다/);
  assert.match(html, /Amazon/);
  const invalid = structuredClone(data);
  invalid.events[0].maxShares = -1;
  assert.throws(() => validateLiquidity(invalid));
  invalid.events[0].maxShares = 100;
  invalid.sources[0].url = "javascript:alert(1)";
  assert.throws(() => validateLiquidity(invalid));
  const injected = structuredClone(data);
  injected.events[0].timing = "<img src=x onerror=alert(1)>";
  assert.ok(!renderLiquidity(injected, quote).includes("<img src=x"));
});

test("ANT hero uses float value and KRW conversion input; other issuers keep provider capitalization", () => {
 const q={...quote,marketCap:'1조 7,000억 USD'};
 const cap=stockMarketCap(q,ownership);
 assert.equal(cap.value,1390000000*131.4);
 assert.equal(cap.label,'유통 시가총액 · 추정');
 assert.match(cap.text,/1,826.46억/);
 for(const missing of [null,{unavailable:true},{...ownership,liquidity:null},{...ownership,issuerId:'stock-amzn'}]) {
   const value=stockMarketCap(q,missing);
   assert.equal(value.value,null);
   assert.equal(value.text,'미제공'); // never use the provider total as float
 }
 const other=stockMarketCap({...q,issuer:{id:'stock-amzn',currency:'USD'}},ownership);
 assert.equal(other.value,1700000000000);
 assert.equal(other.text,q.marketCap);
 assert.equal(other.label,'시가총액 · 제공처 표기');
});
test("refreshing the float baseline excludes releases on or before that snapshot from the projection", () => {
 const updated={...data,floatObservedAt:'2027-01-05',floatEstimate:1600000000};
 const m=liquidityMetrics(updated,quote);
 assert.equal(m.events[2].projectedFloat,null);
 assert.equal(m.events[3].projectedFloat,1953000000);
 assert.equal(m.floatValue,1600000000*quote.price);
});
test("concise table shows cumulative values with scenario basis, not repetitive sale-status caveats", () => {
 const html=renderLiquidity(data,quote);
 assert.match(html,/누적 유통 시총/);
 assert.match(html,/16.93억주/);
 assert.match(html,/\$222.460 B/);
 assert.match(html,/기준 가격 <strong>\$131.4<\/strong>/);
 assert.match(html,/이후 최대 해제량/);
 for(const removed of ['확인일 기준 예정일 경과','실제 매도','공시상 예정일','약 ', '가정'])
  assert.ok(!html.includes(removed),removed);
});

test("cumulative market-cap display uses three decimal places in USD B/T without altering raw calculations", () => {
 assert.equal(formatCumulativeUsd(4908000000000),'$4.908 T');
 assert.equal(formatCumulativeUsd(262533510000),'$262.534 B');
 assert.equal(formatCumulativeUsd(999999000000),'$999.999 B');
 assert.equal(formatCumulativeUsd(1000000000000),'$1.000 T');
 assert.equal(formatCumulativeUsd(1000000000001),'$1.000 T');
 assert.equal(formatCumulativeUsd(0),'$0.000 B');
 assert.equal(formatCumulativeUsd(-0),'$0.000 B');
 for(const invalid of [null,undefined,NaN,Infinity,-1])assert.equal(formatCumulativeUsd(invalid),'시세 미제공');
 const raw=liquidityMetrics(data,quote).events[2].projectedFloatValue;
 assert.equal(raw,1693000000*131.4);
 assert.match(renderLiquidity(data,null),/기준 가격 <strong>미제공/);
});


test("next unlock uses the actual NY calendar date, not the quote or float observation date", () => {
 const first=nextUnlock(data,'2026-12-21T23:48:36+09:00');
 assert.equal(first.id,'2027-01-05');
 assert.equal(first.days,15);
 assert.equal(first.capitalPercent,303000000 / data.economicShares * 100);
 assert.equal(nextUnlock(data,'2026-12-22T00:30:00+09:00').days,15);
 assert.equal(nextUnlock(data,'2026-12-22T05:00:00Z').days,14);
 const summary=renderLiquiditySummary(data,'2026-12-21T23:48:36+09:00');
 assert.match(summary,/10.4%/);
 assert.match(summary,/D-15/);
 assert.match(summary,/2.27%/);
 assert.match(summary,/3.03억주/);
 assert.match(summary,/전체 주식 대비/);
 assert.ok(!summary.includes('외국인'));
});
test("exact 06:00 ET boundary advances to the next dated release and handles D-day", () => {
 assert.equal(nextUnlock(data,'2027-01-05T10:59:59Z').id,'2027-01-05');
 assert.equal(nextUnlock(data,'2027-01-05T10:59:59Z').days,0);
 assert.match(renderLiquiditySummary(data,'2027-01-05T10:59:59Z'),/D-DAY/);
 const next=nextUnlock(data,'2027-01-05T11:00:00Z');
 assert.equal(next.id,'2027-01-19');
 assert.equal(next.days,14);
 assert.equal(next.capitalPercent,353000000 / data.economicShares * 100);
 assert.equal(nextUnlock(data,'2026-12-15T11:00:00Z').id,'2027-01-05');
});
test("conditional earnings dates never become an invented countdown after dated releases end", () => {
 assert.equal(nextUnlock(data,'2027-02-02T11:00:00Z'),null);
 const html=renderLiquiditySummary(data,'2027-02-03T00:00:00Z');
 assert.match(html,/일정 미정/);
 assert.match(html,/실적 발표 연동/);
 assert.ok(!html.includes('D-'));
 assert.ok(!html.includes('1,700,000,000'));
});
test("NY calendar-day countdown ignores DST hours and sorts dated releases without changing table order", () => {
 const fixture=structuredClone(data);
 fixture.events=[{id:'late',date:'2027-03-15',releaseAt:'2027-03-15T06:00:00-04:00',timing:'later',maxShares:100},
 {id:'early',date:'2027-03-14',releaseAt:'2027-03-14T06:00:00-04:00',timing:'earlier',maxShares:100}];
 assert.equal(nextUnlock(fixture,'2027-03-13T23:30:00-05:00').id,'early');
 assert.equal(nextUnlock(fixture,'2027-03-13T23:30:00-05:00').days,1);
 assert.deepEqual(fixture.events.map(x=>x.id),['late','early']);
});
test("unavailable liquidity is not a zero float or a countdown, and malformed timestamps are rejected", () => {
 for(const missing of [null,{}, {...data,economicShares:1}]){
  const html=renderLiquiditySummary(missing);
  assert.match(html,/미제공/);
  assert.ok(!html.includes('0%')&&!html.includes('D-'));
 }
 for(const releaseAt of ['2027-01-05T06:00:00','bad','2027-01-06T06:00:00-05:00']){
  const invalid=structuredClone(data);invalid.events[2].releaseAt=releaseAt;
  assert.throws(()=>validateLiquidity(invalid));
 }
 assert.throws(()=>nextUnlock(data,'bad'));
});


test("compact share units round only their display, never the quantities used by ratios or valuations", () => {
 assert.equal(formatLiquidityShares(300000000),'3억주');
 assert.equal(formatLiquidityShares(303000000),'3.03억주');
 assert.equal(formatLiquidityShares(1693000000),'16.93억주');
 assert.equal(formatLiquidityShares(13366642274),'133.67억주');
 assert.equal(formatLiquidityShares(100000000),'1억주');
 assert.equal(formatLiquidityShares(99990000),'9,999만주');
 assert.equal(formatLiquidityShares(10000),'1만주');
 assert.equal(formatLiquidityShares(9999),'9,999주');
 assert.equal(formatLiquidityShares(-0),'0주');
 for(const invalid of [null,undefined,NaN,Infinity,-1])assert.equal(formatLiquidityShares(invalid),'미제공');
 const raw=liquidityMetrics(data,quote).events[2];
 assert.equal(raw.projectedFloat,1693000000);
 assert.equal(raw.projectedFloatPercent,1693000000 / data.economicShares * 100);
 assert.equal(raw.projectedFloatValue,1693000000 * quote.price);
});
