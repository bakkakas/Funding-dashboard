export const percent = (price, basis) =>
  Number.isFinite(price) && Number.isFinite(basis) && basis > 0
    ? (price / basis - 1) * 100
    : null;
export function addDays(day, count) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function shortIpoDate(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day || "") ? day.slice(2) : "—";
}
// Seven observed trading sessions INCLUDING listing day, not calendar D+7.
// Keep a fixed seven-slot axis: partial history is never stretched to a full week.
export function ipoWeekTrend(stock, through) {
  const rows = [
    ...new Map(
      (stock.prices || [])
        .filter((r) => r.date >= stock.listingDate && r.date <= through)
        .map((r) => [r.date, r]),
    ).values(),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7);
  if (rows[0]?.date !== stock.listingDate)
    return { points: [], path: "", count: 0 };
  const values = rows
    .map((r) => r.close)
    .filter((v) => Number.isFinite(v) && v > 0);
  const low = Math.min(...values),
    high = Math.max(...values);
  const points = rows.map((r, index) => ({
    date: r.date,
    close: r.close,
    x: 4 + (120 * index) / 6,
    y:
      Number.isFinite(r.close) && r.close > 0
        ? high === low
          ? 22
          : 4 + (36 * (high - r.close)) / (high - low)
        : null,
  }));
  let connected = false;
  const path = points
    .map((p) => {
      if (p.y === null) {
        connected = false;
        return "";
      }
      const command = connected ? "L" : "M";
      connected = true;
      return `${command}${p.x},${p.y}`;
    })
    .join(" ");
  return { points, path, count: values.length };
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
  const average = (key) => {
    const eligible = metrics.map((m) => m[key]).filter(Number.isFinite);
    return {
      count: eligible.length,
      mean: eligible.length
        ? eligible.reduce((a, b) => a + b, 0) / eligible.length
        : null,
    };
  };
  return {
    count: stocks.length,
    firstOpen: average("openReturn"),
    firstClose: average("closeReturn"),
    day30: average("d30Return"),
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
export function filterListingPeriod(stocks, from, to) {
  if (!from || !to || from > to) return [];
  return stocks.filter((s) => s.listingDate >= from && s.listingDate <= to);
}
export function listingPeriod(preset, windowFrom, windowTo) {
  if (preset === "all") return { from: windowFrom, to: windowTo };
  const months = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 }[preset];
  if (!months) return null;
  const target = new Date(windowTo + "T00:00:00Z"),
    day = target.getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return {
    from: [windowFrom, target.toISOString().slice(0, 10)].sort().at(-1),
    to: windowTo,
  };
}
export function formatIpoCapital(value, language = "ko") {
  if (!Number.isFinite(value) || value <= 0) return "—";
  const en = language === "en",
    unit = en ? (value >= 1e12 ? 1e12 : 1e9) : value >= 1e12 ? 1e12 : 1e8;
  const suffix = en
    ? unit === 1e12
      ? "T KRW"
      : "B KRW"
    : unit === 1e12
      ? "조원"
      : "억원";
  return (
    new Intl.NumberFormat(en ? "en-US" : "ko-KR", {
      maximumFractionDigits: 2,
    }).format(value / unit) +
    (en ? " " : "") +
    suffix
  );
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
