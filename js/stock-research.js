import {liquidityMetrics,formatLiquidityUsd,formatLiquidityShares,renderLiquiditySummary} from './stock-liquidity.js?v=5';
import {loadOwnership, renderOwnership} from './stock-ownership.js?v=6';
import {parseUsdMarketCap,formatMarketCapKrw,loadMarketCapFx} from './market-cap-krw.js?v=1';
import {mountStockFlow} from './flow-panel.js?v=7';
import { loadShareholderReturns, renderShareholderReturns, dividendStats } from './shareholder-returns.js?v=1';
import { comparisonRecords } from './earnings-data.js?v=8';
import { renderEarnings } from './stock-earnings.js?v=12';
import { safeUrl } from './research-data.js?v=1';
export const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeText,n=v=>v==null?'미제공':new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2}).format(v);
const link=(url,label)=>safeUrl(url)?`<a href="${e(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${e(label)} ↗</a>`:e(label);
const change=v=>v==null?'미제공':`${v>0?'+':''}${n(v)}%`;
// ANT deliberately uses estimated float capitalization, never the provider's
// full-company cap as a fallback when the float snapshot cannot be loaded.
export function stockMarketCap(quote, ownership) {
 if(quote.issuer?.id!=='stock-ant')return {label:'시가총액 · 제공처 표기',value:parseUsdMarketCap(quote.marketCap),text:quote.marketCap||'미제공',basis:''};
 let m=null;
 try{if(ownership?.issuerId==='stock-ant')m=liquidityMetrics(ownership.liquidity,quote);}catch{}
 return {label:'유통 시가총액 · 추정',value:m?.floatValue??null,text:m?formatLiquidityUsd(m.floatValue):'미제공',basis:m?`${formatLiquidityShares(ownership.liquidity.floatEstimate)} × 현재가 · ${ownership.liquidity.floatObservedAt} 유통량 확인`:''};
}
export class StockResearch {
 constructor(db,host,onIssuer=()=>{}){host.dataset.boardGroup="stock-sections";this.db=db;this.host=host;this.onIssuer=onIssuer;this.version=0;}
 stopLiquidityClock(){clearInterval(this.liquidityTimer);this.liquidityTimer=null;}
 cancel(){this.stopLiquidityClock();this.flowPanel?.destroy();this.flowPanel=null;this.version++;this.host.hidden=true;}
 async show(issuer,via=''){
  this.stopLiquidityClock();
  this.flowPanel?.destroy();this.flowPanel=null;const version=++this.version;this.host.hidden=false;this.host.innerHTML='<section class="card" role="status">기업 자료 불러오는 중…</section>';
  let ownership=null;
  const ownershipRequest=loadOwnership(issuer).then(value=>{ownership=value;return value;});
  try{
   const [returns,{data,error},archive,comparisonCache,fundamentals,annualCache]=await Promise.all([issuer.shareholderReturnsAvailable===false?Promise.resolve(null):loadShareholderReturns(issuer.id),this.db.functions.invoke('asset-research',{body:{kind:'stock',id:issuer.code}}),issuer.archiveAvailable?fetch(`./data/stock-research/${encodeURIComponent(issuer.id)}.json`).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null),['stock-005380','stock-263750','stock-005930','stock-000660','stock-googl','stock-amzn','stock-nke','stock-novo-nordisk'].includes(issuer.id)?fetch(`./data/earnings-comparison/${issuer.id}.json`,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null),['stock-googl','stock-amzn','stock-nke','stock-novo-nordisk','stock-otly','stock-005930','stock-000660'].includes(issuer.id)?fetch(`./data/earnings-comparison/${issuer.id}-fundamentals.json`,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null),['stock-005380','stock-263750','stock-005930','stock-000660','stock-googl','stock-amzn','stock-nke','stock-novo-nordisk','stock-otly'].includes(issuer.id)?fetch(`./data/earnings-comparison/${issuer.id}-annual.json`,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null),ownershipRequest]);
   if(version!==this.version)return;if(error||data?.error)throw error||Error(data.error);
   if(data.excluded){this.host.innerHTML=`<section class="card">${e(data.message)}</section>`;return;}
   if(!data.comparison?.rows?.length&&comparisonCache?.rows?.length){data.comparison={...comparisonCache,cached:true};data.partial=(data.partial||[]).filter(x=>x!=='consensus');}
   data.earningsRecords=comparisonRecords(data.comparison,comparisonCache,fundamentals);
   data.earningsNote=fundamentals?.kind==='reported-supplement'?fundamentals.note:'';
   if(data.earningsRecords.some(r=>r.metrics.some(m=>m.estimate!=null)))data.partial=(data.partial||[]).filter(x=>x!=='consensus');
   data.annualRecords=comparisonRecords(annualCache,null,fundamentals?.annual);
   data.annualQuarters=annualCache?.quarters||[];data.annualUnit=annualCache?.financialUnit||data.financialUnit;data.annualAsOf=annualCache?.asOf;data.fiscalYearEnd=annualCache?.fiscalYearEnd;
   data.shareholderReturns=returns;this.ownership=ownership;
   data.marketCapFx=stockMarketCap(data,ownership).value!==null?await loadMarketCapFx():null;
   if(version!==this.version)return;
   this.data=data;this.archive=archive;this.onIssuer(data.issuer);this.render(via);document.title=`${data.issuer.name} · 투자 셋업`;
  }catch{await ownershipRequest;if(version!==this.version)return;this.host.innerHTML='<section class="card"><p data-board-text="copy-stock-research-1">기업 자료를 불러오지 못했어요. 기존 투자 메모는 위에서 별도로 확인할 수 있어요.</p><button class="chip" type="button">다시 시도</button></section>';this.host.insertAdjacentHTML('beforeend',renderOwnership(ownership));this.host.querySelector('button').onclick=()=>this.show(issuer,via);}
 }
 render(via){
  this.stopLiquidityClock();
  this.flowPanel?.destroy();this.flowPanel=null;
  const d=this.data,s=d.issuer,changes=d.changes||{},stamp=d.asOf||'기준일 미제공',cap=stockMarketCap(d,this.ownership),usdCap=cap.value,krwCap=formatMarketCapKrw(usdCap,d.marketCapFx?.rate);
  const fxNote=d.marketCapFx?`${d.marketCapFx.label} USD/KRW ${n(d.marketCapFx.rate)} · ${new Date(d.marketCapFx.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST · ${s.id==='stock-ant'?'유통 시가총액':'제공처 USD 표기액'} 기준 환산`:'';
  this.host.innerHTML=`<header class="card stock-hero" data-board-block="stock-hero" data-board-label="주식 요약"><div class="eyebrow">EQUITY RESEARCH</div><div class="stock-company-heading">${safeUrl(s.logo)?`<img class="stock-company-logo" src="${e(safeUrl(s.logo))}" alt="${e(s.name)} 로고">`:""}<h2>${e(s.name)} <small>${e(s.symbol)}</small></h2></div>${via?`<p class="stock-notice">${e(via)} → ${e(s.name)} 기초종목 분석입니다. 레버리지·ETF 수익률과 다릅니다.</p>`:''}${s.quoteNote?`<p class="stock-notice">${e(s.quoteNote)}</p>`:''}<nav class="stock-links">${link(d.source,'시세 원문')} ${link(s.ir||s.website,'기업 IR')} ${link(s.website,'기업 홈페이지')}</nav><div class="stock-stats${s.id==='stock-ant'?' stock-stats-ant':''}"><div><small>현재가 · ${e(s.currency)}</small><strong>${n(d.price)} <em class="market-change ${changes.d1>0?'positive':changes.d1<0?'negative':'neutral'}">${changes.d1==null?'':`(${change(changes.d1)} · 전일)`}</em></strong></div><div><small${s.id==='stock-ant'?'':' data-board-text="copy-stock-research-2"'}>${e(cap.label)}</small><strong>${e(cap.text)}${usdCap!==null?` <span class="market-cap-krw" title="${e(fxNote)}">(${krwCap?'약 '+e(krwCap):'원화 환산 미제공'})</span>`:''}</strong>${cap.basis?`<small class="market-cap-basis">${e(cap.basis)}</small>`:''}${krwCap?`<small class="market-cap-fx" title="${e(fxNote)}">USD/KRW ${n(d.marketCapFx.rate)}<br>${e(d.marketCapFx.label)} · ${new Date(d.marketCapFx.at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit'})}</small>`:''}</div>${s.id==='stock-ant'?`<div class="stock-supply-stats">${renderLiquiditySummary(this.ownership?.issuerId===s.id?this.ownership.liquidity:null)}</div>`:`<div><small data-board-text="copy-stock-research-3">외국인 지분율</small><strong>${d.foreign?n(d.foreign.value)+'%':'미제공'}</strong><small>${e(d.foreign?.asOf||d.foreignNote)}</small></div>`}</div><div class="stock-returns">${[['1D',changes.d1],['7D',changes.d7?.value],['30D',changes.d30?.value],['1Y',changes.y1?.value]].map(([label,value])=>`<div><small>${label}</small><strong class="${value>0?'positive':value<0?'negative':''}">${change(value)}</strong></div>`).join('')}</div><p class="data-note">시세 기준 ${e(stamp)} · 7D/30D/1Y: 7/30/365일 전 또는 직전 거래일 종가 대비. 배당 재투자 수익률 아님. 제공처 가격조정 기준에 따릅니다.</p>${d.partial?.length?`<p class="stock-notice">일부 자료 조회 실패: ${e(d.partial.join(', '))}. 미제공을 0으로 처리하지 않습니다.</p>`:''}</header>

  ${renderOwnership(this.ownership, d)}
  <section class="card" id="stockEarnings" data-board-block="stock-earnings" data-board-label="예상 대비 실적"></section>
  <section class="card" data-board-block="stock-section-1" data-board-label="분기 실적 상세 · 확정 재무제표"><h3 data-board-text="stock-title-1">분기 실적 상세 · 확정 재무제표</h3><p class="data-note">컨센서스·예상치는 제외. 기간은 회계 분기말이며 발표일과 다릅니다. ${e(d.financialUnit)}</p><label>최근 제공 분기 <select id="stockQuarterSelect">${(d.quarters||[]).map((q,i)=>`<option value="${i}">${e(q.period)}${i===0?' · 최신 실적':''}</option>`).join('')}</select></label><div id="stockQuarterValues"></div>${d.irSchedule?`<p class="data-note">예정: ${e(d.irSchedule.title)} · ${e(d.irSchedule.irScheduleDate)} (미발표)</p>`:''}</section>
  <section class="card" data-board-block="stock-section-0" data-board-label="기업소개"><h3 data-board-text="stock-title-0">기업소개</h3><p class="stock-overview">${e(d.overview||'기업소개 미제공 · 공식 IR에서 확인해 주세요.')}</p><p class="data-note">${e(d.overviewNote)}</p><div class="stock-stat-details">${dividendStats(d.stats||[]).map(r=>`<div><span>${e(r.label)}</span><strong>${e(r.value)}</strong><small>${e(r.asOf)}</small></div>`).join('')}</div></section>
  ${renderShareholderReturns(d.shareholderReturns,s,d.price)}
  <section class="card" data-board-block="stock-section-2" data-board-label="과거 분기 발표 · 공시 찾아보기"><h3 data-board-text="stock-title-2">과거 분기 발표 · 공시 찾아보기</h3><p class="data-note" data-board-text="copy-stock-research-4">약 5년 전부터 원문을 확인합니다. IR 발표자료와 SEC 재무 공시는 구분되며, 숫자가 없는 분기는 원문에서 확인할 수 있어요.</p><label>연도 <select id="stockArchiveYear"></select></label><div id="stockArchiveList"></div><p class="data-note">${this.archive?'자료 확인: '+e(this.archive.updatedAt?.slice(0,10))+' · '+link(this.archive.source,'아카이브 출처'):'이 종목의 과거 공시 목록은 아직 연결되지 않았습니다. '+link(s.ir||d.source,'원문 확인')}</p></section>
  <section class="card" data-board-block="stock-section-3" data-board-label="주요 뉴스"><h3 data-board-text="stock-title-3">주요 뉴스</h3><p class="data-note" data-board-text="copy-stock-research-5">종목 관련 제공처 최신 기사 · 연관 기사에는 시장 전반 뉴스가 포함될 수 있어요.</p><div class="stock-news">${d.news?.length?d.news.map(x=>`<article>${link(x.url,x.title)}<small>${e(x.source)} · ${e(String(x.date||'').replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2}).*$/,'$1-$2-$3 $4:$5'))}</small></article>`).join(''):'뉴스 미제공'}</div></section>`;
  if(s.id==='stock-ant'){
   const summary=this.host.querySelector('.stock-supply-stats');
   this.liquidityTimer=setInterval(()=>{
    if(this.host.hidden||!summary.isConnected){this.stopLiquidityClock();return;}
    const html=renderLiquiditySummary(this.ownership?.issuerId===s.id?this.ownership.liquidity:null);
    if(summary.innerHTML!==html)summary.innerHTML=html;
   },60000);
  }
  if(['005930','000660'].includes(s.code)){const root=document.createElement('div');root.className='issuer-flow';root.dataset.boardBlock='issuer-flow';root.dataset.boardLabel='종목 수급';this.host.querySelector('#stockEarnings').after(root);mountStockFlow(root,s.code,localStorage.getItem('fundingDashboardLanguage')==='en'?'en':'ko').then(panel=>{if(root.isConnected&&!this.host.hidden)this.flowPanel=panel;else panel?.destroy();});}
  const logo=this.host.querySelector('.stock-company-logo');if(logo)logo.onerror=()=>{logo.hidden=true;};
  renderEarnings(this.host.querySelector('#stockEarnings'),d);
  const select=this.host.querySelector('#stockQuarterSelect');select.onchange=()=>this.quarter(Number(select.value));this.quarter(0);
  const years=[...new Set((this.archive?.reports||[]).map(r=>r.year))].sort((a,b)=>b-a),year=this.host.querySelector('#stockArchiveYear');year.innerHTML=years.map(y=>`<option>${y}</option>`).join('');year.disabled=!years.length;year.onchange=()=>this.archiveYear(Number(year.value));this.archiveYear(years[0]);
 }
 quarter(index){const q=this.data.quarters?.[index];this.host.querySelector('#stockQuarterValues').innerHTML=q?`<div class="stock-stat-details">${q.metrics.map(m=>`<div><span>${e(m.label)}</span><strong>${n(m.value)}</strong></div>`).join('')}</div>`:'발표 실적 조회 불가';}
 archiveYear(year){const rows=(this.archive?.reports||[]).filter(r=>r.year===year);this.host.querySelector('#stockArchiveList').innerHTML=rows.map(r=>`<details class="stock-report"><summary>${e(r.period)} · ${e(r.title)}</summary><p>${link(r.url,'발표·공시 원문 열기')}</p><p class="data-note">${r.filed?'공시 제출일 '+e(r.filed):'발표일 미제공 · 위 기간은 실적 대상 분기'}</p>${r.metrics?.length?`<div class="stock-stat-details">${r.metrics.map(m=>`<div><span>${e(m.label)}</span><strong>${n(m.value)} ${e(m.unit)}</strong><small>수치 공시일 ${e(m.filed)}</small></div>`).join('')}</div>`:'<p class="data-note">세부 수치는 원문 자료에서 확인하세요.</p>'}</details>`).join('')||'<p class="data-note" data-board-text="copy-stock-research-7">확인된 과거 보고서가 없습니다.</p>';}
}
