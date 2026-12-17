import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  liquidityMetrics,
  renderLiquidity,
  validateLiquidity,
} from "../js/stock-liquidity.js";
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
  assert.match(html, /실시간 총주식 수가 아닙니다/);
});
test("each unlock ratio uses the fixed reference denominators and unlock-only market cap never increases", () => {
  const m = liquidityMetrics(data, quote);
  const next = m.events.find((x) => x.id === "2027-01-05");
  assert.equal(next.maxShares, 303000000);
  assert.equal(next.capitalPercent, (303000000 / 13366642274) * 100);
  assert.equal(next.floatPercent, (303000000 / 1390000000) * 100);
  assert.equal(next.releaseValue, 303000000 * 131.4);
  assert.equal(m.totalValue, 13366642274 * 131.4);
  assert.equal(m.unlockOnlyTotalValue, m.totalValue);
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
    assert.ok(m.events.every((x) => x.releaseValue === null));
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
