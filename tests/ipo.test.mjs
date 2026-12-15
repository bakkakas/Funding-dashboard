import test from "node:test";
import assert from "node:assert/strict";
import {
  ipoMetrics,
  percent,
  summarizeIpos,
  createPrivateLoader,
} from "../js/ipo-model.js";
import {
  collectionWindow,
  parseListings,
  parsePrices,
  collectIpos,
} from "../supabase/functions/_shared/ipo-collector.js";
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
