import { safeUrl } from "./research-data.js?v=1";

const e = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const n = (value) =>
  new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 }).format(value);
const pct = (value) => (Number.isFinite(value) ? `${n(value)}%` : "미확인");
export const formatLiquidityUsd = (value) =>
  !Number.isFinite(value)
    ? "시세 미제공"
    : value >= 1e12
      ? `$${n(value / 1e12)}조`
      : `$${n(value / 1e8)}억`;
// Display only; all share and currency calculations keep their raw values.
export const formatCumulativeUsd = (value) => {
  if (!Number.isFinite(value) || value < 0) return "시세 미제공";
  const unit = value >= 1e12 ? "T" : "B";
  return `$${(value / (unit === "T" ? 1e12 : 1e9)).toFixed(3)} ${unit}`;
};
// Compact share display only; ratios and valuation always use original counts.
export const formatLiquidityShares = (value) => {
  if (!Number.isFinite(value) || value < 0) return "미제공";
  if (value >= 1e8) return `${n(value / 1e8)}억주`;
  if (value >= 1e4) return `${n(value / 1e4)}만주`;
  return `${n(value || 0)}주`;
};
const scheduleCell = (label, value, className = "") =>
  `<td class="${className}"><span class="liquidity-cell-label" aria-hidden="true">${e(label)}</span><span class="liquidity-cell-value">${value}</span></td>`;
const scheduleTiming = (row) => row.date
  ? `${e(row.date)}<small>${row.releaseAt ? "06:00 ET" : "상장 첫 거래일"}</small>`
  : e(row.timing);

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function validateLiquidity(data) {
  if (
    data?.schemaVersion !== 1 ||
    !dayPattern.test(data.checkedAt) ||
    !dayPattern.test(data.shareBasisDate) ||
    !dayPattern.test(data.floatObservedAt)
  )
    throw Error("Invalid liquidity dates");
  for (const key of [
    "classAShares",
    "classNShares",
    "economicShares",
    "floatEstimate",
    "ipoShares",
    "additionalIpoShares",
    "concurrentRestrictedShares",
    "floatProviderTotal",
  ]) {
    if (!Number.isSafeInteger(data[key]) || data[key] <= 0)
      throw Error("Invalid liquidity shares");
  }
  if (
    data.classAShares + data.classNShares !== data.economicShares ||
    data.floatEstimate > data.economicShares ||
    data.nonEconomicShares !== 2
  )
    throw Error("Inconsistent capital basis");
  if (
    !data.sources?.length ||
    data.sources.some((s) => !s.label || !safeUrl(s.url))
  )
    throw Error("Missing liquidity sources");
  if (!Array.isArray(data.events) || !data.events.length)
    throw Error("Missing unlock events");
  const ids = new Set();
  for (const event of data.events) {
    if (
      !event.id ||
      ids.has(event.id) ||
      !event.timing ||
      !Number.isSafeInteger(event.maxShares) ||
      event.maxShares <= 0 ||
      (event.date !== null && !dayPattern.test(event.date))
    )
      throw Error("Invalid unlock event");
    if (event.releaseAt != null &&
        (!event.date || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(event.releaseAt) ||
         !Number.isFinite(Date.parse(event.releaseAt)) || event.releaseAt.slice(0, 10) !== event.date))
      throw Error("Invalid unlock time");
    ids.add(event.id);
  }
  return data;
}

// Projection only: add each future tranche in the disclosed table order.
// Past tranches are NOT added again to the observed vendor float. Conditional
// events retain their disclosed order, not an invented calendar date. Maximum
// releases include unissued awards/notes, so projectedFloat is not actual float.
export function liquidityMetrics(data, quote = null) {
  validateLiquidity(data);
  const price =
    quote?.issuer?.id === "stock-ant" &&
    quote?.issuer?.currency === "USD" &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    quote.asOf
      ? quote.price
      : null;
  const totalValue = price === null ? null : data.economicShares * price;
  let projectedFloat = data.floatEstimate;
  return {
    price,
    totalValue,
    floatValue: price === null ? null : data.floatEstimate * price,
    floatPercent: (data.floatEstimate / data.economicShares) * 100,
    events: data.events.map((event) => {
      const projected = event.date === null || event.date > data.floatObservedAt;
      if (projected) projectedFloat += event.maxShares;
      return {
        ...event,
        capitalPercent: (event.maxShares / data.economicShares) * 100,
        floatPercent: (event.maxShares / data.floatEstimate) * 100,
        releaseValue: price === null ? null : event.maxShares * price,
        projectedFloat: projected ? projectedFloat : null,
        projectedFloatPercent: projected ? (projectedFloat / data.economicShares) * 100 : null,
        projectedFloatValue: projected && price !== null ? projectedFloat * price : null,
      };
    }),
  };
}

// Count calendar days in the schedule's market timezone, independently of the
// quote/snapshot date and the viewer's timezone. Only dated releases are timed.
export function nextUnlock(data, now = new Date()) {
  validateLiquidity(data);
  const instant = new Date(now);
  if (!Number.isFinite(+instant)) throw Error("Invalid countdown time");
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(instant);
  const part = (name) => parts.find((p) => p.type === name).value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const event = data.events.filter((row) => row.date &&
    (row.releaseAt ? Date.parse(row.releaseAt) > +instant : row.date >= today))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.releaseAt || "").localeCompare(b.releaseAt || ""))[0];
  return event ? {
    ...event,
    days: Math.round((Date.parse(`${event.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000),
    capitalPercent: (event.maxShares / data.economicShares) * 100,
  } : null;
}

export function renderLiquiditySummary(data, now = new Date()) {
  let m, next;
  try { m = liquidityMetrics(data); next = nextUnlock(data, now); } catch {}
  return `<div class="stock-float-ratio"><small>현재 유통 비율 · 추정</small><strong>${m ? pct(m.floatPercent) : "미제공"}</strong><small>전체 주식 대비${m ? ` · ${e(data.floatObservedAt)} 유통량` : ""}</small></div>
    <div class="stock-next-unlock"><small>다음 언락까지 · 날짜 지정</small><strong>${m ? (next ? (next.days === 0 ? "D-DAY" : `D-${next.days}`) : "일정 미정") : "미제공"}</strong><small>${next ? e(next.timing) : (m ? "남은 일정은 실적 발표 연동" : "언락 자료 미제공")}</small></div>
    <div class="stock-next-unlock-ratio"><small>다음 언락 · 전체 주식 대비</small><strong>${next ? pct(next.capitalPercent) : "—"}</strong><small>${next ? formatLiquidityShares(next.maxShares) : ""}</small></div>`;
}

export function renderLiquidity(data, quote = null) {
  if (!data) return "";
  let m;
  try {
    m = liquidityMetrics(data, quote);
  } catch {
    return '<section class="card stock-liquidity"><h3>유통주식 · 언락 일정</h3><p role="status">유통·언락 자료를 확인할 수 없습니다. 주요 주주 자료는 별도로 표시합니다.</p></section>';
  }
  return `<section class="card stock-liquidity" data-board-block="stock-liquidity" data-board-label="유통주식 · 언락 일정">
    <div class="eyebrow">FLOAT & LOCK-UP</div><h3>유통주식 · 주요 언락 일정</h3>
    <div class="liquidity-summary">
      <article><h4>유통 시가총액 · 추정</h4><strong>${formatLiquidityUsd(m.floatValue)}</strong><p class="data-note">유통주식 수 × 조회 가격</p></article>
      <article><h4>유통주식 수 · 추정</h4><strong>${formatLiquidityShares(data.floatEstimate)}</strong><p>전체 주식의 <b>${pct(m.floatPercent)}</b></p><p class="data-note">${e(data.floatObservedAt)} 확인 · Stock Analysis</p></article>
      <article><h4>전체 주식 수 · 기준</h4><strong>${formatLiquidityShares(data.economicShares)}</strong><p>Class A + Class N</p><p class="data-note">${e(data.shareBasisDate)} IPO·추가 배정 반영</p></article>
    </div>
    <div class="liquidity-schedule-heading"><h4>일정별 해제 수량 · 누적 유통 시가총액</h4><span class="liquidity-reference-price">기준 가격 <strong>${m.price === null ? "미제공" : `$${n(m.price)}`}</strong></span></div>
    <p class="data-note liquidity-price">${m.price === null ? "시세 미제공" : `시세 기준 ${e(quote.asOf)}`}</p>
    <p class="data-note">${e(data.floatObservedAt)} 유통량 + 이후 최대 해제량 · 옵션·전환증권 포함 · 현재가 고정</p>
    <div class="liquidity-schedule" role="region" aria-label="언락 일정 표"><table class="ownership-table liquidity-table"><thead><tr><th scope="col">해제 일정<small>미국 동부시간</small></th><th scope="col">해제 수량<small>최대</small></th><th scope="col">전체 대비</th><th scope="col">유통량 대비</th><th scope="col">해제 가치</th><th scope="col">누적 유통량</th><th scope="col">누적 비율<small>전체 대비</small></th><th scope="col">누적 유통 시총</th></tr></thead><tbody>${m.events.map((row) => `<tr data-unlock-id="${e(row.id)}"><th scope="row">${scheduleTiming(row)}</th>${scheduleCell("해제 수량 · 최대", formatLiquidityShares(row.maxShares))}${scheduleCell("전체 대비", pct(row.capitalPercent))}${scheduleCell("유통량 대비", pct(row.floatPercent))}${scheduleCell("해제 가치", formatCumulativeUsd(row.releaseValue))}${scheduleCell("누적 유통량", row.projectedFloat === null ? "—" : formatLiquidityShares(row.projectedFloat))}${scheduleCell("누적 비율 · 전체 대비", row.projectedFloatPercent === null ? "—" : pct(row.projectedFloatPercent), "liquidity-cumulative-ratio")}${scheduleCell("누적 유통 시총", row.projectedFloat === null ? "—" : formatCumulativeUsd(row.projectedFloatValue), "liquidity-cumulative-value")}</tr>`).join("")}</tbody></table></div>
    <details class="stock-report liquidity-notes"><summary>계산 기준·출처</summary>
      <p>누적 유통량 = 기준 유통량 ${formatLiquidityShares(data.floatEstimate)} + 기준일 이후 해당 행까지의 최대 해제 수량. 기준일 이전 일정의 누적 값은 —로 표시합니다. 실적 연동 일정은 날짜 확정 전까지 공시 표 순서로 계산합니다.</p>
      <p>유통량은 업체의 반올림 추정치이며 보유 기준일은 미공개입니다. 전체 주식 ${formatLiquidityShares(data.economicShares)}는 IPO 완료 기준 Class A+N 합계이며, 경제적 권리 없는 F·T는 제외합니다. 업체 표기 전체 주식 ${formatLiquidityShares(data.floatProviderTotal)}와는 기준이 다릅니다.</p>
      <p>모든 비율의 분모는 위 기준 주식 수로 고정합니다. 누적 시나리오는 미발행 옵션·RSU·전환증권의 전량 유통을 반영하므로 기준 전체 주식 수를 넘을 수 있습니다. 동시 사모 ${formatLiquidityShares(data.concurrentRestrictedShares)}는 일정표에 별도 합산하지 않습니다.</p>
    </details>
    <p class="data-note ownership-sources">출처: ${data.sources.map((source) => `<a href="${e(safeUrl(source.url))}" target="_blank" rel="noopener noreferrer">${e(source.label)} ↗</a>`).join(" · ")}</p>
  </section>`;
}
