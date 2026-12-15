export const percent = (price, basis) =>
  Number.isFinite(price) && Number.isFinite(basis) && basis > 0
    ? (price / basis - 1) * 100
    : null;
export function addDays(day, count) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function ipoMetrics(stock, through) {
  const rows = [...(stock.prices || [])]
    .filter((r) => r.date >= stock.listingDate && r.date <= through)
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = rows.find((r) => r.date === stock.listingDate),
    latest = rows.at(-1),
    target = addDays(stock.listingDate, 30);
  // Calendar D+30 uses the next observed trading day; never a pre-target close.
  const d30 = rows.find((r) => r.date >= target),
    t30 = rows[0]?.date === stock.listingDate ? rows[30] : null;
  return {
    first,
    latest,
    target,
    d30,
    t30,
    d30Status: target > through ? "pending" : d30 ? "ok" : "missing",
    openReturn: percent(first?.open, stock.offerPrice),
    closeReturn: percent(first?.close, stock.offerPrice),
    d30Return: percent(d30?.close, stock.offerPrice),
    t30Return: percent(t30?.close, stock.offerPrice),
    latestReturn: percent(latest?.close, stock.offerPrice),
  };
}
export function summarizeIpos(stocks, through) {
  const metrics = stocks
    .filter((s) => s.priceStatus === "ok")
    .map((s) => ipoMetrics(s, through));
  const values = metrics
    .map((m) => m.d30Return)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  return {
    count: stocks.length,
    mature: values.length,
    mean: values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null,
    median: values.length
      ? (values[Math.floor((values.length - 1) / 2)] +
          values[Math.floor(values.length / 2)]) /
        2
      : null,
    winRate: values.length
      ? (100 * values.filter((v) => v > 0).length) / values.length
      : null,
  };
}
// Auth changes invalidate in-flight responses even when the account changes twice.
export function createPrivateLoader(read, onChange) {
  let generation = 0,
    userId = null;
  return {
    async load(nextUserId) {
      const ticket = ++generation;
      userId = nextUserId;
      onChange({ userId, loading: !!userId, data: null });
      if (!userId) return;
      try {
        const data = await read(userId);
        if (ticket === generation) onChange({ userId, data, loading: false });
      } catch {
        if (ticket === generation)
          onChange({ userId, data: null, loading: false, error: true });
      }
    },
  };
}
