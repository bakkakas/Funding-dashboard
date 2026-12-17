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
const pct = (value) => (Number.isFinite(value) ? `약 ${n(value)}%` : "미확인");
const usd = (value) =>
  !Number.isFinite(value)
    ? "시세 미제공"
    : value >= 1e12
      ? `약 $${n(value / 1e12)}조`
      : `약 $${n(value / 1e8)}억`;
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
    ids.add(event.id);
  }
  return data;
}

// This is a share-count sensitivity, not a market-price or issuance forecast.
// Never accumulate the schedule: it also covers unissued awards and convertible notes.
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
  return {
    price,
    totalValue,
    unlockOnlyTotalValue: totalValue,
    floatValue: price === null ? null : data.floatEstimate * price,
    floatPercent: (data.floatEstimate / data.economicShares) * 100,
    events: data.events.map((event) => ({
      ...event,
      capitalPercent: (event.maxShares / data.economicShares) * 100,
      floatPercent: (event.maxShares / data.floatEstimate) * 100,
      releaseValue: price === null ? null : event.maxShares * price,
    })),
  };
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
    <p class="data-note">자료 확인 ${e(data.checkedAt)} · 주식 수·유통량은 수동 확인 스냅샷, 시세만 조회 시 갱신</p>
    <div class="liquidity-summary">
      <article><h4>전체 경제적 주식 수 · 기준 분모</h4><strong>${n(data.economicShares)}주</strong><p>Class A ${n(data.classAShares)} + Class N ${n(data.classNShares)}</p><p class="data-note">${e(data.shareBasisDate)} IPO 완료·추가 배정 반영 계산 기준. 실시간 총주식 수가 아닙니다. 경제적 권리 없는 F·T 각 1주는 제외합니다.</p></article>
      <article><h4>유통주식 수 · 업체 추정</h4><strong>약 ${n(data.floatEstimate)}주</strong><p>기준 전체 주식의 <b>${pct(m.floatPercent)}</b></p><p class="data-note">Stock Analysis의 Float 1.39B 표기. ${e(data.floatObservedAt)} 확인, 업체의 보유 기준일은 미공개입니다. 실제 유통량 확정치가 아닙니다.</p></article>
      <article><h4>유통주식 추정 가치 · 조회 가격 기준</h4><strong>${usd(m.floatValue)}</strong><p class="data-note">업체 추정 유통량 × 조회 가격. 회사 전체 시가총액과 다릅니다.</p></article>
    </div>
    <div class="liquidity-scenario"><h4>언락 후 전체 시가총액 · 신주 발행 없음 가정</h4><strong>${usd(m.totalValue)} → ${usd(m.unlockOnlyTotalValue)}</strong><p>같은 주가·같은 총주식 수라면 <b>변동 0%</b>. 기존 주식의 매도 제한만 풀리는 것은 주식 수 증가가 아닙니다.</p><p class="data-note">${m.price === null ? "현재 가격을 받지 못해 금액을 계산하지 않았습니다." : `계산 가격 $${n(m.price)} · 시세 기준 ${e(quote.asOf)} · 기준 총주식 수 × 가격`}</p></div>
    <p class="stock-notice">아래는 공시의 <b>매도 가능 최대 물량</b>입니다. 실제 매도·유통 증가량이 아니며, 미발행 옵션·RSU·전환노트 대상도 포함합니다. 따라서 전 일정을 합산해 유통주식이나 미래 총주식 수로 쓰지 않습니다. 신주 발행을 동반할 경우 실제 해제 후 시가총액은 발행 수량을 추가 확인해야 합니다.</p>
    <p class="data-note">비율은 모든 행에 동일한 기준 전체 주식 ${n(data.economicShares)}주와 추정 유통량 약 ${n(data.floatEstimate)}주를 사용합니다. 행사 직전 유통량 대비 비율은 아니며, 유통량 대비 비율은 100%를 넘을 수 있습니다. 각 수량·비율은 반올림된 공시 최대치에 근거합니다.</p>
    <p class="data-note ownership-scroll-hint">표를 좌우로 밀면 해제 수량·비율·현재가 환산액을 볼 수 있어요.</p>
    <div class="ownership-table-scroll" tabindex="0" role="region" aria-label="언락 일정 표 · 가로 스크롤"><table class="ownership-table liquidity-table"><thead><tr><th scope="col">해제 일정 · 미국 동부시간</th><th scope="col">최대 해제 수량</th><th scope="col">기준 전체 주식 대비</th><th scope="col">기준 유통량 대비</th><th scope="col">해제 물량의 현재가 환산액</th></tr></thead><tbody>${m.events.map((row) => `<tr data-unlock-id="${e(row.id)}"><th scope="row">${e(row.timing)}<small>${row.date ? (row.date <= data.checkedAt ? "확인일 기준 예정일 경과 · 실제 매도 확인 아님" : "공시상 예정일") : "실적 발표일 연동 · 달력 날짜 미확정"}${row.note ? " · " + e(row.note) : ""}</small></th><td>최대 약 ${n(row.maxShares)}주</td><td>${pct(row.capitalPercent)}</td><td>${pct(row.floatPercent)}</td><td>${usd(row.releaseValue)}</td></tr>`).join("")}</tbody></table></div>
    <details class="stock-report liquidity-notes"><summary>계산 기준·별도 제한·출처 차이</summary>
      <p>IPO 공개 배정 ${n(data.ipoShares)}주는 추가 배정 ${n(data.additionalIpoShares)}주 전량 행사를 포함합니다. 공시가 상장일부터 허용한 최대 3억 1,500만 주 및 12월 15일 최대 3억 300만 주는 실제 시장 유통을 확정하는 숫자가 아니므로 업체 Float에 다시 더하지 않습니다.</p>
      <p>동시 사모 Class N ${n(data.concurrentRestrictedShares)}주는 인수단 락업 대상은 아니지만 미등록 제한증권입니다. 공시상 비계열 투자자의 Rule 144 매도는 최소 6개월 보유·회사 90일 보고 의무 등 조건이 있고, 별도 등록이나 계열사 규정이 적용될 수 있어 단일 확정 언락일로 합산하지 않습니다.</p>
      <p>Class N의 적격 양도 시 Class A로 1:1 전환되는 것 자체는 A+N 총주식 수를 늘리지 않습니다. 단계별 Class A·N 소계는 반올림 때문에 합계와 다를 수 있어 공시 합계 열을 사용했습니다. 일수는 달력일이며, 해제 시각은 별도 표기가 없으면 미국 동부시간 06:00입니다. 일반 일수 조건이 휴장일이면 다음 거래일, 180·365일째 장 마감 조건은 휴장일이면 직전 거래일 마감으로 적용합니다. 인수단의 조기 면제·실적 발표일·등록 및 내부자 거래 제한에 따라 실제 매도 가능일이 달라질 수 있습니다.</p>
      <p>Stock Analysis는 전체 주식 약 ${n(data.floatProviderTotal)}주를 표기해 Naver 및 공시 기반 분모와 차이가 있습니다. 이 표는 공시의 추가 배정 반영 A+N ${n(data.economicShares)}주를 기준 분모로 고정했고, Float는 업체 추정치임을 따로 표시했습니다. 기존 주요 주주 표는 추가 배정 미행사 가정의 과거 공시이므로 그 비율을 여기의 현재 지분율로 재사용하지 않습니다.</p>
    </details>
    <p class="data-note ownership-sources">출처: ${data.sources.map((source) => `<a href="${e(safeUrl(source.url))}" target="_blank" rel="noopener noreferrer">${e(source.label)} ↗</a>`).join(" · ")}</p>
  </section>`;
}
