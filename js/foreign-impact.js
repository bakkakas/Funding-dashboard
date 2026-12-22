import {renderResilience} from './flow-resilience.js?v=1';
// Same-market, same-date KRW flows. Never sum both sides of market turnover.
export function turnoverRatio(amount, turnover, {signed=false}={}) {
  if (!Number.isFinite(amount) || !Number.isFinite(turnover) || turnover <= 0 || (!signed && amount < 0)) return null;
  // The source rounds investor amounts to KRW million; allow only that rounding tolerance.
  if (Math.abs(amount) > turnover + 12e6) return null;
  return amount / turnover * 100;
}
export function foreignImpactRows(rows) {
  return rows.map(row => ({...row,
    buyPct: turnoverRatio(row.foreignBuyKRW, row.tradingValueKRW),
    sellPct: turnoverRatio(row.foreignSellKRW, row.tradingValueKRW),
    netPct: turnoverRatio(row.foreignNetKRW, row.tradingValueKRW, {signed:true}),
    // Use the source's previous-session close, not the previous visible/available row.
    indexPct: Number.isFinite(row.close) && row.close > 0 && Number.isFinite(row.previousClose) && row.previousClose > 0
      ? (row.close / row.previousClose - 1) * 100 : null,
  }));
}
export function impactSummary(rows) {
  const paired = rows.filter(r => Number.isFinite(r.netPct) && Number.isFinite(r.indexPct));
  const group = sign => {
    const days = paired.filter(r => Math.sign(r.netPct) === sign);
    return {count:days.length, average:days.length ? days.reduce((sum,r)=>sum+r.indexPct,0)/days.length : null,
      upPct:days.length ? days.filter(r=>r.indexPct>0).length/days.length*100 : null};
  };
  const n=paired.length;
  const mx=n?paired.reduce((s,r)=>s+r.netPct,0)/n:0, my=n?paired.reduce((s,r)=>s+r.indexPct,0)/n:0;
  let xx=0,yy=0,xy=0;
  for(const r of paired){const x=r.netPct-mx,y=r.indexPct-my;xx+=x*x;yy+=y*y;xy+=x*y;}
  return {count:n,missing:rows.length-n,buy:group(1),sell:group(-1),neutral:group(0),
    correlation:n>=2&&xx>0&&yy>0?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null};
}
export function percent(value, signed=true) {
  if(!Number.isFinite(value))return '—';
  const n=Number(value.toFixed(2));
  return `${signed&&n>0?'+':''}${(Object.is(n,-0)?0:n).toFixed(2)}%`;
}
export function renderForeignImpact(root,{rows,allRows=rows,name,en=false,view='comparison',onView,comparison={},onComparison}) {
  if(view==='comparison')return renderResilience(root,{rows:allRows,name,en,...comparison,onChange:onComparison,onAdvanced:()=>onView('timeline'),formatPercent:percent});
  const s=impactSummary(rows), tone=n=>n>0?'good':n<0?'bad':'';
  const group=(label,g)=>`<div class="impact-stat"><span>${label} · ${g.count}${en?' days':'일'}</span><strong class="${tone(g.average)}">${percent(g.average)}</strong><small>${en?'Average index return · up days':'평균 지수 등락률 · 상승일'} ${percent(g.upPct,false)}</small></div>`;
  root.innerHTML=`<button type="button" class="chip" data-return-comparison>${en?'← Compare past / recent reactions':'← 과거·최근 반응 비교로 돌아가기'}</button><div class="impact-stats">${group(en?'Net-buying days':'외국인 순매수일',s.buy)}${group(en?'Net-selling days':'외국인 순매도일',s.sell)}<div class="impact-stat"><span>${en?'Correlation':'순매수 비율 ↔ 지수 상관계수'}</span><strong>${s.correlation===null?'—':s.correlation.toFixed(2)}</strong><small>${en?'Matched days':'비교 가능'} ${s.count}${en?' days':'일'}${s.missing?` · ${en?'Unavailable':'자료 미제공'} ${s.missing}${en?' days':'일'}`:''}</small></div></div><div class="period-tabs impact-views"><button class="chip ${view==='timeline'?'active':''}" data-impact-view="timeline">${en?'By date':'날짜별 비교'}</button><button class="chip ${view==='scatter'?'active':''}" data-impact-view="scatter">${en?'Relationship':'관계 보기'}</button></div><div class="impact-chart"><canvas aria-label="${en?'Foreign net buying ratio and index return':'외국인 순매수 비율과 지수 등락률 비교'}" role="img"></canvas></div><p class="note">${en?'Net ratio = (foreign buys − sells) ÷ total KRX trading value × 100. Positive: net buying; negative: net selling. Index return: previous close to today’s close. Same-day association, not causation.':'순매수 비율 = (외국인 매수 − 매도) ÷ KRX 전체 거래대금 × 100. 양수는 순매수, 음수는 순매도. 지수 등락률은 전일 종가 대비이며, 같은 날의 관계를 비교한 값입니다(인과관계 아님).'} ${en?'Period statistics use matched days only; zero-net days are excluded from buy/sell groups.':'기간 통계는 두 값이 모두 있는 날만 사용하고 순매수 0인 날은 매수·매도일 평균에서 제외합니다.'}</p>`;
  root.querySelector('[data-return-comparison]').onclick=()=>onView('comparison');
  root.querySelectorAll('[data-impact-view]').forEach(button=>button.onclick=()=>onView(button.dataset.impactView));
  const netLabel=en?'Foreign net / turnover (%)':'외국인 순매수 / 거래대금 (%)',indexLabel=`${name} ${en?'daily return (%)':'당일 등락률 (%)'}`;
  const grid={color:'rgba(130,149,139,.2)'}, ticks={color:'#82958b'};
  const options={animation:false,responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:'#dce8df'}}},scales:{x:{ticks,grid:{display:false}},y:{ticks,grid,beginAtZero:true,title:{display:true,text:'%',color:'#82958b'}}}};
  let data,type;
  if(view==='scatter') {
    type='scatter';
    data={datasets:[{label:netLabel,data:rows.filter(r=>Number.isFinite(r.netPct)&&Number.isFinite(r.indexPct)).map(r=>({x:r.netPct,y:r.indexPct,date:r.date})),backgroundColor:'#8ea2ff',pointRadius:4,pointHoverRadius:6}]};
    options.scales.x={type:'linear',ticks,grid,beginAtZero:true,title:{display:true,text:netLabel,color:'#82958b'}};
    options.scales.y.title.text=indexLabel;
    options.plugins.legend.display=false;
    options.plugins.tooltip={callbacks:{title:items=>items[0]?.raw.date||'',label:c=>[`${netLabel}: ${percent(c.raw.x)}`,`${indexLabel}: ${percent(c.raw.y)}`]}};
  } else {
    type='bar';
    data={labels:rows.map(r=>r.date),datasets:[{type:'bar',label:netLabel,data:rows.map(r=>r.netPct),backgroundColor:rows.map(r=>r.netPct<0?'rgba(240,100,100,.65)':'rgba(35,231,165,.65)'),order:1},{type:'line',label:indexLabel,data:rows.map(r=>r.indexPct),borderColor:'#f5c451',pointRadius:rows.length<100?2:0,borderWidth:2,spanGaps:false,order:0}]};
    options.interaction={mode:'index',intersect:false};options.scales.x.ticks={...ticks,maxTicksLimit:6,maxRotation:0};
    options.plugins.tooltip={callbacks:{label:c=>`${c.dataset.label}: ${percent(c.raw)}`}};
  }
  return new Chart(root.querySelector('canvas'),{type,data,options});
}
