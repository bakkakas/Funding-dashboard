// Server-only collector. Never commit its output: it contains a private data snapshot.
export const KIND_URL = "https://kind.krx.co.kr/listinvstg/listingcompany.do";
const text = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const number = (value) => {
  const n = Number(String(value ?? "").replaceAll(",", ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
export const isoDay = (value) => new Date(value).toISOString().slice(0, 10);
export function collectionWindow(now = new Date()) {
  const local = new Date(now.getTime() + 9 * 3600000);
  const to = isoDay(local);
  const from = new Date(to + "T00:00:00Z");
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return {
    from: isoDay(from),
    to,
    completedThrough:
      local.getUTCHours() >= 18 ? to : isoDay(local.getTime() - 86400000),
  };
}
export function parseListings(html, market, from, to) {
  const total = html.match(
    /전체\s*(?:<[^>]*>\s*)*([\d,]+)\s*(?:<[^>]*>\s*)*건/,
  );
  const rows = [],
    excluded = [];
  let parsed = 0;
  for (const match of html.matchAll(
    /<tr\b[^>]*onclick=["']fnDetailView\('([A-Z0-9]{5})','[^']*'\)["'][^>]*>([\s\S]*?)<\/tr>/gi,
  )) {
    const cells = [...match[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (m) => text(m[1]),
    );
    if (cells.length < 8 || !/^\d{4}-\d{2}-\d{2}$/.test(cells[1]))
      throw Error("KIND listing schema changed");
    parsed++;
    const [name, listingDate, listingType, , industry, , underwriter, offer] =
      cells;
    if (listingDate < from || listingDate > to)
      throw Error("KIND date filter mismatch");
    const offerPrice = number(offer),
      code = match[1] + "0";
    if (!offerPrice || !["신규상장", "이전상장"].includes(listingType)) {
      excluded.push({
        code,
        reason: !offerPrice ? "no_offer_price" : "not_ipo",
      });
      continue;
    }
    rows.push({
      code,
      issuerCode: match[1],
      name,
      market,
      listingDate,
      listingType,
      industry,
      underwriter,
      offerPrice,
      kind: /스팩|기업인수목적/.test(name)
        ? "spac"
        : /리츠|위탁관리부동산|부동산투자/.test(name)
          ? "reit"
          : "company",
    });
  }
  if (!total || parsed !== Number(total[1].replaceAll(",", "")))
    throw Error("KIND incomplete listing response");
  return { rows, excluded, candidates: parsed };
}
export function parsePrices(data, listingDate, through) {
  if (!Array.isArray(data)) throw Error("Invalid daily price response");
  return data
    .map((row) => {
      const date = row.localTradedAt,
        close = number(row.closePrice),
        open = number(row.openPrice);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !close)
        throw Error("Invalid daily price row");
      return { date, open, close };
    })
    .filter((row) => row.date >= listingDate && row.date <= through);
}
async function get(url, fetcher) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetcher(url, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "application/json,text/html",
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error("Provider HTTP " + res.status);
      return res;
    } catch (error) {
      if (attempt) throw error;
    }
  }
}
export async function collectIpos({
  now = new Date(),
  previous = null,
  fetcher = fetch,
} = {}) {
  const window = collectionWindow(now),
    listings = [],
    excluded = [];
  let candidates = 0;
  for (const market of ["KOSPI", "KOSDAQ"]) {
    const params = new URLSearchParams({
      method: "searchListingTypeSub",
      forward: "listingtype_sub",
      currentPageSize: "300",
      pageIndex: "1",
      fromDate: window.from,
      toDate: window.to,
      choicTypeArrStr: "02|",
      listTypeArrStr: "01|02|",
      secuGrpArrStr: "ST|FS|MF|SC|RT|IF|DR|",
      marketType: market === "KOSPI" ? "1" : "2",
    });
    const parsed = parseListings(
      await (await get(KIND_URL + "?" + params, fetcher)).text(),
      market,
      window.from,
      window.to,
    );
    listings.push(...parsed.rows);
    excluded.push(...parsed.excluded);
    candidates += parsed.candidates;
  }
  // KIND uses foreign issuer IDs (e.g. USAxx), not their Korean depositary ticker.
  for (const stock of listings.filter((s) => /^[A-Z]/.test(s.code))) {
    const result = await (
      await get(
        "https://ac.stock.naver.com/ac?" +
          new URLSearchParams({ q: stock.name, target: "stock" }),
        fetcher,
      )
    ).json();
    const clean = (name) => name.replace(/\([^)]*\)/g, "").replace(/\s/g, "");
    const matches = (result.items || []).filter(
      (r) =>
        r.typeCode === stock.market &&
        clean(r.name) === clean(stock.name) &&
        /^\d{6}$/.test(r.code),
    );
    if (matches.length !== 1) throw Error("Ambiguous foreign-issuer ticker");
    stock.code = matches[0].code;
  }
  if (
    !listings.length ||
    new Set(listings.map((s) => s.code)).size !== listings.length
  )
    throw Error("Empty or duplicate IPO universe");
  // A truncated provider result must not silently erase the existing universe.
  const expected = (previous?.stocks || []).filter(
    (s) => s.listingDate >= window.from,
  );
  if (
    expected.some(
      (s) =>
        !listings.some(
          (n) =>
            n.code === s.code ||
            (n.name === s.name && n.listingDate === s.listingDate),
        ),
    )
  )
    throw Error("IPO universe shrank unexpectedly; retain last snapshot");
  const old = new Map((previous?.stocks || []).map((s) => [s.code, s]));
  let cursor = 0;
  const stocks = new Array(listings.length),
    errors = [];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (cursor < listings.length) {
        const index = cursor++,
          stock = listings[index],
          prior =
            old.get(stock.code) ||
            (previous?.stocks || []).find(
              (s) =>
                s.name === stock.name && s.listingDate === stock.listingDate,
            );
        try {
          const byDate = new Map(
            (prior?.prices || [])
              .filter(
                (p) =>
                  p.date >= stock.listingDate &&
                  p.date <= window.completedThrough,
              )
              .map((p) => [p.date, p]),
          );
          const latestOld = prior?.prices?.at(-1)?.date;
          let exhausted = false;
          for (let page = 1; page <= 7; page++) {
            const data = await (
              await get(
                `https://m.stock.naver.com/api/stock/${stock.code}/price?priceType=day&pageSize=60&page=${page}`,
                fetcher,
              )
            ).json();
            if (
              page === 1 &&
              !data.length &&
              stock.listingDate <= window.completedThrough
            )
              throw Error("Empty current price response");
            const fresh = parsePrices(
              data,
              stock.listingDate,
              window.completedThrough,
            );
            fresh.forEach((p) => byDate.set(p.date, p));
            const oldest = data.at(-1)?.localTradedAt;
            if (
              data.length < 60 ||
              oldest <= (latestOld || stock.listingDate)
            ) {
              exhausted = true;
              break;
            }
          }
          if (!exhausted) throw Error("History pagination incomplete");
          const prices = [...byDate.values()].sort((a, b) =>
            a.date.localeCompare(b.date),
          );
          if (!prices.length && stock.listingDate <= window.completedThrough)
            throw Error("Daily history unavailable");
          stocks[index] = {
            ...stock,
            prices,
            priceStatus: prices.length ? "ok" : "pending",
            checkedAt: now.toISOString(),
          };
        } catch {
          errors.push(stock.code);
          stocks[index] = {
            ...stock,
            prices: prior?.prices || [],
            priceStatus: prior?.prices?.length ? "stale" : "unavailable",
            checkedAt: prior?.checkedAt || null,
          };
        }
      }
    }),
  );
  return {
    schemaVersion: 1,
    updatedAt: now.toISOString(),
    ...window,
    candidates,
    excludedCount: excluded.length,
    errors,
    sources: { offers: "KRX KIND", prices: "Naver Finance daily OHLC" },
    stocks: stocks.sort(
      (a, b) =>
        b.listingDate.localeCompare(a.listingDate) ||
        a.code.localeCompare(b.code),
    ),
  };
}
