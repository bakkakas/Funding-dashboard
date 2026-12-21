import {safeUrl} from './research-data.js?v=1';
import {renderLiquidity} from './stock-liquidity.js?v=4';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => new Intl.NumberFormat('ko-KR').format(value);
const percent = value => value == null ? '미공개' : `${value.toFixed(1)}%`;

export function validateOwnership(data, issuerId) {
  if (data?.schemaVersion !== 1 || data.issuerId !== issuerId || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf) || !data.basis || !data.notice || !data.founderBasis) throw Error('Invalid ownership snapshot');
  if (!data.sources?.length || data.sources.some(source => !safeUrl(source.url))) throw Error('Missing ownership sources');
  for (const key of ['strategicHolders', 'founders', 'governance']) if (!Array.isArray(data[key])) throw Error('Invalid ownership rows');
  for (const row of [...data.strategicHolders, ...data.founders]) {
    if (!row.name) throw Error('Missing holder');
    for (const key of ['capitalPercent', 'classAPercent', 'votingPercent']) {
      if (row[key] != null && (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || row[key] < 0 || row[key] > 100)) throw Error('Invalid ownership percentage');
    }
    const shares = row.shares ?? row.beneficialShares;
    if (!Number.isSafeInteger(shares) || shares < 0) throw Error('Invalid share count');
  }
  return data;
}

export async function loadOwnership(issuer, fetchImpl = fetch) {
  if (!issuer.ownershipAvailable) return null;
  try {
    const response = await fetchImpl(`./data/ownership/${encodeURIComponent(issuer.id)}.json`, {cache:'no-cache', signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    return validateOwnership(await response.json(), issuer.id);
  } catch {
    return {unavailable:true};
  }
}

export function renderOwnership(data, quote = null) {
  if (!data) return '';
  if (data.unavailable) return '<section class="card stock-ownership" data-board-block="stock-ownership" data-board-label="지분구조"><h3>지분구조 · 주요 주주</h3><p role="status">주주 자료를 불러오지 못했어요. 페이지를 새로고침하면 다시 조회합니다.</p></section>';
  const e = escape;
  return `${renderLiquidity(data.liquidity, quote)}<section class="card stock-ownership" data-board-block="stock-ownership" data-board-label="지분구조 · 주요 주주">
    <div class="eyebrow">OWNERSHIP & GOVERNANCE</div><h3>${e(data.title)}</h3>
    <p class="data-note">공시 기준 ${e(data.asOf)} · 원문 확인 ${e(data.checkedAt)}</p>
    <p class="ownership-basis">${e(data.basis)}</p><p class="stock-notice">${e(data.notice)}</p>
    <h4>주요 전략 주주 · 전체 자본 대비</h4>
    <div class="ownership-major">${data.strategicHolders.map(row => `<article><h4>${e(row.name)}</h4><strong class="ownership-percent">${percent(row.capitalPercent)}</strong><p>Class ${e(row.shareClass)} · ${number(row.shares)}주</p><p class="data-note">${e(row.note)}</p></article>`).join('')}</div>
    <h4>공동창업자 · Class A 내 비율</h4><p class="data-note">${e(data.founderBasis)}</p>
    <p class="data-note ownership-scroll-hint">표를 좌우로 밀면 지분율과 의결권을 볼 수 있어요.</p>
    <div class="ownership-table-scroll" tabindex="0" role="region" aria-label="공동창업자 지분 표 · 가로 스크롤"><table class="ownership-table"><thead><tr><th scope="col">주주</th><th scope="col">수익적 소유 주식 수</th><th scope="col">Class A 내 비율</th><th scope="col">일반 의결권</th></tr></thead><tbody>${data.founders.map(row => `<tr><th scope="row">${e(row.name)}<small>${e(row.role)}</small></th><td>${number(row.beneficialShares)}주</td><td>${percent(row.classAPercent)}</td><td>${percent(row.votingPercent)}</td></tr>`).join('')}</tbody></table></div>
    ${data.founders.filter(row=>row.note).map(row=>`<p class="data-note">${e(row.name)}: ${e(row.note)}</p>`).join('')}
    <h4>지분율과 경영권 구분</h4><div class="ownership-governance">${data.governance.map(row=>`<article><h4>${e(row.name)}</h4><strong>${e(row.headline)}</strong><p class="data-note">${e(row.note)}</p></article>`).join('')}</div>
    ${data.otherInvestors ? `<details class="stock-report"><summary>${e(data.otherInvestors.title)}</summary><p>${data.otherInvestors.names.map(e).join(' · ')}</p><p class="data-note">${e(data.otherInvestors.note)}</p></details>` : ''}
    <p class="data-note ownership-sources">출처: ${data.sources.map(source=>`<a href="${e(safeUrl(source.url))}" target="_blank" rel="noopener noreferrer">${e(source.label)} ↗</a>`).join(' · ')} · 공시 확인 시 수동 갱신</p>
  </section>`;
}
