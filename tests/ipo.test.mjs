import test from "node:test";
import assert from "node:assert/strict";
import {
  ipoMetrics,
  percent,
  summarizeIpos,
  createPrivateLoader,
  filterListingPeriod,
  listingPeriod,
  formatIpoCapital,
  ipoWeekTrend,
} from "../js/ipo-model.js";
import {
  collectionWindow,
  parseListings,
  parsePrices,
  collectIpos,
  parseOffering,
  offeringUrl,
} from "../supabase/functions/_shared/ipo-collector.js";
test("seven-session trend includes listing, skips calendar gaps, caps history and deduplicates dates", () => {
  const dates = [
    "2026-12-03",
    "2026-12-04",
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-14",
  ];
  const prices = dates.map((date, i) => ({ date, close: 100 + i }));
  const trend = ipoWeekTrend(
    {
      listingDate: dates[0],
      prices: [
        prices[2],
        ...prices.toReversed(),
        { date: "2026-12-02", close: 999 },
      ],
    },
    "2026-12-14",
  );
  assert.equal(trend.count, 7);
  assert.deepEqual(
    trend.points.map((p) => p.date),
    dates.slice(0, 7),
  );
  assert.equal(trend.points[0].x, 4);
  assert.equal(trend.points.at(-1).x, 124);
  assert.equal(trend.points[0].y, 40);
  assert.equal(trend.points.at(-1).y, 4);
});
test("partial trend excludes future quotes and keeps its fixed seven-session axis; missing listing is not relabeled", () => {
  const stock = {
    listingDate: "2026-12-14",
    prices: [
      { date: "2026-12-14", close: 120 },
      { date: "2026-12-15", close: 100 },
      { date: "2026-12-16", close: 150 },
    ],
  };
  const trend = ipoWeekTrend(stock, "2026-12-15");
  assert.equal(trend.count, 2);
  assert.equal(trend.points.at(-1).x, 24);
  assert.equal(trend.points[0].y, 4);
  assert.equal(trend.points[1].y, 40);
  assert.deepEqual(
    ipoWeekTrend({ ...stock, prices: stock.prices.slice(1) }, "2026-12-16"),
    { points: [], path: "", count: 0 },
  );
});
test("flat and single-point trends stay finite; invalid closes break the line instead of becoming zero or sliding later days forward", () => {
  const stock = {
    listingDate: "2026-12-14",
    prices: [
      { date: "2026-12-14", close: 100 },
      { date: "2026-12-15", close: null },
      { date: "2026-12-16", close: 100 },
    ],
  };
  for (const invalid of [null, undefined, NaN, Infinity, 0, -10]) {
    stock.prices[1].close = invalid;
    const trend = ipoWeekTrend(stock, "2026-12-16");
    assert.equal(trend.count, 2);
    assert.equal(trend.path, "M4,22  M44,22");
  }
  const single = ipoWeekTrend(stock, "2026-12-14");
  assert.equal(single.count, 1);
  assert.equal(single.path, "M4,22");
});
const listing = (code = "12345", offer = "10,000", day = "2026-10-01") =>
  `<tr onclick="fnDetailView('${code}','x')"><td>Example</td><td>${day}</td><td>신규상장</td><td>주권</td><td>IT</td><td>대한민국</td><td>Broker</td><td>${offer}</td></tr>`;
const page = (rows, n = 1) => rows + `전체 <em>${n}</em>건`;
test("KIND preserves alphanumeric codes and rejects incomplete or out-of-window listings", () => {
  assert.equal(
    parseListings(page(listing("0001A")), "KOSDAQ", "2025-12-15", "2026-12-15")
      .rows[0].code,
    "0001A0",
  );
  assert.equal(
    parseListings(
      page(listing("12345", "-")),
      "KOSPI",
      "2025-12-15",
      "2026-12-15",
    ).excluded.length,
    1,
  );
  assert.throws(
    () =>
      parseListings(page(listing(), 2), "KOSPI", "2025-12-15", "2026-12-15"),
    /incomplete/,
  );
  assert.throws(
    () => parseListings(page(listing()), "KOSPI", "2026-11-01", "2026-12-15"),
    /filter/,
  );
});
test("collection dates follow Korean close cutoff, not UTC midnight", () => {
  assert.equal(
    collectionWindow(new Date("2026-12-15T08:59:00Z")).completedThrough,
    "2026-12-14",
  );
  assert.equal(
    collectionWindow(new Date("2026-12-15T09:00:00Z")).completedThrough,
    "2026-12-15",
  );
});
test("price normalization excludes prelisting and intraday rows without treating zero as a quote", () => {
  const raw = ["2026-09-30", "2026-10-01", "2026-10-02"].map(
    (localTradedAt) => ({
      localTradedAt,
      openPrice: "10,000",
      closePrice: "12,000",
    }),
  );
  assert.deepEqual(parsePrices(raw, "2026-10-01", "2026-10-01"), [
    { date: "2026-10-01", open: 10000, close: 12000 },
  ]);
  assert.throws(() =>
    parsePrices(
      [{ localTradedAt: "2026-10-01", closePrice: "-" }],
      "2026-10-01",
      "2026-12-15",
    ),
  );
});
test("D+30 next session, immutable offer basis, and first day are distinct", () => {
  const s = {
    listingDate: "2026-10-01",
    offerPrice: 100,
    prices: [
      { date: "2026-10-01", open: 150, close: 130 },
      { date: "2026-10-30", close: 200 },
      { date: "2026-11-02", close: 80 },
    ],
  };
  const m = ipoMetrics(s, "2026-12-14");
  assert.equal(m.target, "2026-10-31");
  assert.equal(m.d30.date, "2026-11-02");
  assert.ok(Math.abs(m.d30Return + 20) < 1e-10);
  assert.equal(m.openReturn, 50);
  assert.equal(m.t30, undefined);
  assert.equal(ipoMetrics(s, "2026-10-30").d30Status, "pending");
  assert.equal(
    ipoMetrics({ ...s, prices: s.prices.slice(0, 2) }, "2026-11-10").d30Status,
    "missing",
  );
  assert.equal(
    ipoMetrics({ ...s, prices: s.prices.slice(1) }, "2026-12-14").first,
    undefined,
  );
  assert.equal(percent(null, 100), null);
  assert.equal(percent(100, 100), 0);
});
test("summary excludes immature, failed and missing observations, not zero returns", () => {
  const s = {
    listingDate: "2026-10-01",
    offerPrice: 100,
    priceStatus: "ok",
    prices: [{ date: "2026-11-02", close: 100 }],
  };
  const r = summarizeIpos(
    [
      s,
      { ...s, priceStatus: "stale" },
      { ...s, prices: [] },
      { ...s, listingDate: "2026-12-10" },
    ],
    "2026-12-14",
  );
  assert.equal(r.count, 4);
  assert.equal(r.mature, 1);
  assert.equal(r.mean, 0);
  assert.equal(r.winRate, 0);
});
test("logout and account changes discard delayed private responses", async () => {
  const pending = [],
    states = [],
    loader = createPrivateLoader(
      (id) => new Promise((resolve) => pending.push({ id, resolve })),
      (s) => states.push(s),
    );
  const a = loader.load("a"),
    b = loader.load("b");
  pending[0].resolve({ private: "a" });
  await a;
  assert.equal(states.at(-1).userId, "b");
  await loader.load(null);
  pending[1].resolve({ private: "b" });
  await b;
  assert.equal(states.at(-1).data, null);
  assert.equal(states.at(-1).userId, null);
});
test("collector keeps last good prices and exposes failures; refuses universe rollback", async () => {
  const old = {
    stocks: [
      {
        code: "123450",
        listingDate: "2026-10-01",
        prices: [{ date: "2026-10-01", open: 10000, close: 10000 }],
        checkedAt: "old",
      },
    ],
  };
  const fetcher = async (url) => {
    if (url.includes("kind.krx"))
      return new Response(
        url.includes("marketType=1") ? page(listing()) : page("", 0),
      );
    throw Error("offline");
  };
  const r = await collectIpos({
    previous: old,
    now: new Date("2026-12-15T01:00:00Z"),
    fetcher,
  });
  assert.deepEqual(r.errors, ["123450"]);
  assert.equal(r.stocks[0].priceStatus, "stale");
  assert.deepEqual(r.stocks[0].prices, old.stocks[0].prices);
  await assert.rejects(
    collectIpos({
      previous: {
        stocks: [...old.stocks, { code: "999990", listingDate: "2026-10-01" }],
      },
      now: new Date("2026-12-15T01:00:00Z"),
      fetcher,
    }),
    /shrank/,
  );
});

test("foreign issuer IDs resolve only by exact name and market; empty price results stay stale", async () => {
  const fetcher = async (url) => {
    if (url.includes("kind.krx"))
      return new Response(
        url.includes("marketType=2") ? page(listing("USA28")) : page("", 0),
      );
    if (url.includes("ac.stock"))
      return Response.json({
        items: [{ name: "Example", typeCode: "KOSDAQ", code: "950260" }],
      });
    return Response.json([
      {
        localTradedAt: "2026-10-01",
        openPrice: "12,000",
        closePrice: "11,000",
      },
    ]);
  };
  const options = { now: new Date("2026-12-15T01:00:00Z"), fetcher };
  const good = await collectIpos(options);
  assert.equal(good.stocks[0].code, "950260");
  assert.equal(good.stocks[0].issuerCode, "USA28");
  assert.equal(good.stocks[0].priceStatus, "ok");
  const empty = await collectIpos({
    ...options,
    previous: good,
    fetcher: (url) =>
      url.includes("/price?")
        ? Promise.resolve(Response.json([]))
        : fetcher(url),
  });
  assert.equal(empty.stocks[0].priceStatus, "stale");
  assert.deepEqual(empty.stocks[0].prices, good.stocks[0].prices);
  await assert.rejects(
    collectIpos({
      ...options,
      fetcher: (url) =>
        url.includes("ac.stock")
          ? Promise.resolve(
              Response.json({
                items: [
                  { name: "Another", typeCode: "KOSDAQ", code: "950260" },
                ],
              }),
            )
          : fetcher(url),
    }),
    /Ambiguous/,
  );
});

const offeringHtml = (day = "2026-10-01", amount = "20,000") => `<table>
<tr><th>상장일</th><td>${day}</td><th>공모가격</th><td>10,000 원</td></tr>
<tr><th>공모청약일정</th><td>2026-09-20 ~ 2026-09-21</td></tr></table>
<table><tr><th>발행주식수</th><th>공모전</th><th>공모후</th></tr><tr><td>8,000,000</td><td>10,000,000</td></tr></table>
<table><tr><th>공모금액</th><th>주식수(주)</th><th>공모금액(백만원)</th></tr>
<tr><th>모집</th><td>1,500,000</td><td>15,000</td></tr><tr><th>매출</th><td>500,000</td><td>5,000</td></tr>
<tr><th>합계</th><td>2,000,000</td><td>${amount}</td></tr></table>
<table><tr><th>그룹별배정</th><th>공모금액(백만원)</th></tr><tr><th>합계</th><td>999</td><td>999</td></tr></table>`;
const offerStock = {
  issuerCode: "12345",
  processId: "x",
  listingDate: "2026-10-01",
  offerPrice: 10000,
};
test("offering amounts use million KRW total including secondary shares, not allocation table or pre-offer shares", () => {
  const r = parseOffering(offeringHtml(), offerStock);
  assert.equal(r.offeringAmount, 20000000000);
  assert.equal(r.offerMarketCap, 100000000000);
  assert.equal(r.postOfferShares, 10000000);
  assert.equal(r.offeredShares, 2000000);
  assert.equal(r.subscriptionStart, "2026-09-20");
  assert.equal(r.subscriptionEnd, "2026-09-21");
  assert.equal(r.listingDateDiffers, false);
  assert.equal(
    new URL(offeringUrl(offerStock)).searchParams.get("bzProcsNo"),
    "x",
  );
  assert.equal(
    parseListings(page(listing()), "KOSDAQ", "2025-12-15", "2026-12-15").rows[0]
      .processId,
    "x",
  );
  assert.equal(
    parseOffering(offeringHtml("2026-09-30"), offerStock).listingDateDiffers,
    true,
  );
  assert.throws(
    () => parseOffering(offeringHtml("2026-06-01"), offerStock),
    /mismatch/,
  );
  assert.throws(
    () => parseOffering(offeringHtml(), { ...offerStock, offerPrice: 2000 }),
    /mismatch/,
  );
  assert.throws(
    () => parseOffering(offeringHtml("2026-10-01", "2,000"), offerStock),
    /disagrees/,
  );
  const missing = parseOffering(
    "<table><th>상장일</th><td>2026-10-01</td><th>공모가격</th><td>10,000</td></table>",
    offerStock,
  );
  for (const k of [
    "subscriptionStart",
    "subscriptionEnd",
    "offerMarketCap",
    "offeringAmount",
  ])
    assert.equal(missing[k], null);
});
test("cohort summaries have independent denominators and do not cut D30 at selected listing period end", () => {
  const a = {
    listingDate: "2026-10-01",
    offerPrice: 100,
    priceStatus: "ok",
    prices: [
      { date: "2026-10-01", open: 200, close: 50 },
      { date: "2026-11-02", close: 120 },
    ],
  };
  const b = {
    ...a,
    listingDate: "2026-12-10",
    prices: [{ date: "2026-12-10", open: 100, close: 150 }],
  };
  const missingOpen = { ...a, prices: [{ date: "2026-10-01", close: 100 }] };
  const r = summarizeIpos(
    [a, b, missingOpen, { ...a, priceStatus: "stale" }],
    "2026-12-14",
  );
  assert.equal(r.count, 4);
  assert.deepEqual(r.firstOpen, { count: 2, mean: 50 });
  assert.deepEqual(r.firstClose, { count: 3, mean: 0 });
  assert.equal(r.day30.count, 1);
  assert.ok(Math.abs(r.day30.mean - 20) < 1e-10);
  const cohort = filterListingPeriod([a, b], "2026-10-01", "2026-10-01");
  assert.equal(cohort.length, 1);
  assert.equal(summarizeIpos(cohort, "2026-12-14").day30.count, 1);
  assert.deepEqual(summarizeIpos([], "2026-12-14").day30, {
    count: 0,
    mean: null,
  });
  assert.equal(
    filterListingPeriod([a, b], "2026-12-10", "2026-10-01").length,
    0,
  );
  assert.equal(filterListingPeriod([a, b], "", "2026-12-15").length, 0);
});
test("calendar period presets clamp month ends and collection window; capital units stay explicit", () => {
  assert.deepEqual(listingPeriod("1m", "2025-03-31", "2026-03-31"), {
    from: "2026-02-28",
    to: "2026-03-31",
  });
  assert.deepEqual(listingPeriod("1m", "2023-03-31", "2024-03-31"), {
    from: "2024-02-29",
    to: "2024-03-31",
  });
  assert.deepEqual(listingPeriod("1y", "2026-01-01", "2026-12-15"), {
    from: "2026-01-01",
    to: "2026-12-15",
  });
  assert.deepEqual(listingPeriod("all", "2025-12-15", "2026-12-15"), {
    from: "2025-12-15",
    to: "2026-12-15",
  });
  assert.equal(listingPeriod("custom", "2025-12-15", "2026-12-15"), null);
  assert.equal(formatIpoCapital(23400000000), "234억원");
  assert.equal(formatIpoCapital(1000000000000), "1조원");
  assert.equal(formatIpoCapital(23400000000, "en"), "23.4 B KRW");
  for (const v of [null, undefined, NaN, 0, -1])
    assert.equal(formatIpoCapital(v), "—");
});
test("offering refresh caches complete data, preserves compatible last good on incomplete responses, and never reuses changed offer basis", async () => {
  let detailCalls = 0,
    detail = offeringHtml();
  const fetcher = async (url) => {
    if (url.includes("listcomdetail")) {
      detailCalls++;
      return new Response(detail);
    }
    if (url.includes("kind.krx"))
      return new Response(
        url.includes("marketType=1") ? page(listing()) : page("", 0),
      );
    return Response.json([
      { localTradedAt: "2026-10-01", openPrice: 10000, closePrice: 12000 },
    ]);
  };
  const now = new Date("2026-12-15T01:00:00Z");
  const good = await collectIpos({ now, fetcher });
  assert.equal(detailCalls, 1);
  assert.deepEqual(good.detailErrors, []);
  await collectIpos({ now, fetcher, previous: good });
  assert.equal(detailCalls, 1);
  detail =
    "<table><th>상장일</th><td>2026-10-01</td><th>공모가격</th><td>10,000</td></table>";
  good.stocks[0].offering.checkedAt = "2026-12-01T01:00:00Z";
  const stale = await collectIpos({ now, fetcher, previous: good });
  assert.deepEqual(stale.detailErrors, ["123450"]);
  assert.equal(stale.stocks[0].offering.status, "stale");
  assert.equal(stale.stocks[0].offering.offeringAmount, 20000000000);
  good.stocks[0].offerPrice = 1000;
  const changed = await collectIpos({ now, fetcher, previous: good });
  assert.equal(changed.stocks[0].offering.offeringAmount, null);
  assert.equal(changed.stocks[0].offering.status, "incomplete");
});
