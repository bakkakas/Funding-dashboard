// Provider I/O is isolated from UI and never writes holdings or snapshots.
export function createPortfolioMarket(
  db,
  { fetcher = fetch, now = () => Date.now() } = {},
) {
  async function json(url) {
    const r = await fetcher(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw Error(`시세 조회 실패 (${r.status})`);
    return r.json();
  }
  const result = (price, source, observedAt = null) => {
    price = Number(price);
    if (!Number.isFinite(price) || price < 0)
      throw Error("유효한 시세가 없습니다.");
    return { price, source, observedAt, fetchedAt: now() };
  };
  async function quote(a) {
    if (String(a.symbol).toUpperCase() === "USDT" || a.asset_class === "cash")
      return result(1, "fixed");
    if (a.manual_price != null) return result(a.manual_price, "manual");
    if (a.quote_symbol?.startsWith("CG:")) {
      const id = a.quote_symbol.slice(3),
        data = await json(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd&include_last_updated_at=true`,
        );
      if (!(data[id]?.usd > 0)) throw Error("시세 누락");
      return result(
        data[id].usd,
        "coingecko",
        data[id].last_updated_at ? data[id].last_updated_at * 1000 : null,
      );
    }
    if (a.quote_symbol?.startsWith("BINANCE:")) {
      const data = await json(
        `https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(a.quote_symbol.slice(8))}`,
      );
      if (!(data.price > 0)) throw Error("시세 누락");
      return result(data.price, "binance");
    }
    if (a.quote_symbol?.startsWith("NAVER:")) {
      const { data, error } = await db.functions.invoke("portfolio-market", {
        body: {
          action: "quote",
          quote_symbol: a.quote_symbol,
          currency: a.currency,
        },
      });
      if (error || !(data?.price > 0)) throw error || Error("시세 누락");
      return result(data.price, "naver", data.as_of || null);
    }
    throw Error("지원하지 않는 시세 경로");
  }
  async function load({ assets = [], cryptoEntries = [] }, previous = {}) {
    let fx = previous.fx,
      fxValid = false;
    try {
      const data = await json("https://open.er-api.com/v6/latest/USD"),
        rate = Number(data.rates?.KRW);
      if (
        data.result === "success" &&
        rate > 0 &&
        Number.isFinite(rate) &&
        data.time_last_update_unix &&
        now() / 1000 - data.time_last_update_unix < 3 * 86400
      ) {
        fx = rate;
        fxValid = true;
      }
    } catch {}
    const prices = {},
      cryptoPrices = {},
      priceErrors = new Set(),
      cryptoPriceErrors = new Set(),
      observations = {},
      tasks = new Map();
    const coins = [
      ...new Set(
        [...assets, ...cryptoEntries]
          .filter(
            (a) =>
              a.quote_symbol?.startsWith("CG:") &&
              a.manual_price == null &&
              String(a.symbol).toUpperCase() !== "USDT",
          )
          .map((a) => a.quote_symbol.slice(3)),
      ),
    ];
    // One batched request per 100 coins, shared by duplicate holdings and both lists.
    for (let start = 0; start < coins.length; start += 100) {
      const ids = coins.slice(start, start + 100),
        batch = json(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd&include_last_updated_at=true`,
        );
      for (const id of ids)
        tasks.set(`CG:${id}`, () =>
          batch.then((data) => {
            if (!(data[id]?.usd > 0)) throw Error("시세 누락");
            return result(
              data[id].usd,
              "coingecko",
              data[id].last_updated_at ? data[id].last_updated_at * 1000 : null,
            );
          }),
        );
    }
    const pending = new Map();
    await Promise.all(
      [
        [assets, prices, priceErrors, previous.prices],
        [cryptoEntries, cryptoPrices, cryptoPriceErrors, previous.cryptoPrices],
      ].flatMap(([items, target, errors, old]) =>
        items.map(async (a) => {
          const key = `${a.asset_class}:${a.quote_symbol}:${a.currency}:${a.manual_price}`;
          if (!pending.has(key))
            pending.set(
              key,
              a.manual_price == null && tasks.has(a.quote_symbol)
                ? tasks.get(a.quote_symbol)()
                : quote(a),
            );
          try {
            const q = await pending.get(key);
            if (
              q.source === "coingecko" &&
              q.observedAt &&
              now() - q.observedAt > 24 * 3600e3
            )
              throw Error("오래된 시세");
            target[a.id] = q.price;
            observations[a.id] = q;
          } catch {
            errors.add(a.id);
            const prior = [
              ...(previous.assets || []),
              ...(previous.cryptoEntries || []),
            ].find((x) => x.id === a.id);
            if (
              prior?.quote_symbol === a.quote_symbol &&
              prior?.currency === a.currency &&
              Number.isFinite(old?.[a.id])
            )
              target[a.id] = old[a.id];
          }
        }),
      ),
    );
    return {
      fx,
      fxValid,
      prices,
      cryptoPrices,
      priceErrors,
      cryptoPriceErrors,
      observations,
    };
  }
  return { quote, load };
}
