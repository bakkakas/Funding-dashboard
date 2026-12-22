// Compare fixed, non-overlapping market-session windows BEFORE filtering flow days.
export const STRENGTH_BANDS=[{id:'small',min:0,max:2},{id:'medium',min:2,max:5},{id:'large',min:5,max:10},{id:'extreme',min:10,max:Infinity}];
export function strengthBand(netPct,direction='sell') {
  if(!Number.isFinite(netPct)||netPct===0||(direction==='sell'?netPct>=0:netPct<=0))return null;
  const magnitude=Math.abs(netPct);
  return STRENGTH_BANDS.find(b=>magnitude>=b.min&&magnitude<b.max)?.id??null;
}
export function responseStats(rows) {
  const valid=rows.filter(r=>Number.isFinite(r.netPct)&&Number.isFinite(r.indexPct));
  const values=valid.map(r=>r.indexPct).sort((a,b)=>a-b),n=values.length;
  const up=values.filter(v=>v>0).length,down=values.filter(v=>v<0).length;
  return {count:n,average:n?values.reduce((a,b)=>a+b,0)/n:null,median:n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null,
    up,down,upPct:n?up/n*100:null,downPct:n?down/n*100:null,strength:n?valid.reduce((s,r)=>s+Math.abs(r.netPct),0)/n:null};
}
export function responseWindows(rows,{size=60,direction='sell',count=6}={}) {
  if(![20,60,120].includes(size))throw new RangeError('Unsupported session window');
  // Recorded trading dates, not calendar days or selected sell/buy events.
  const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
  const windows=[];
  for(let end=ordered.length;end>0&&windows.length<count;end-=size) {
    const group=ordered.slice(Math.max(0,end-size),end);
    const bands=Object.fromEntries(STRENGTH_BANDS.map(b=>[b.id,responseStats(group.filter(r=>strengthBand(r.netPct,direction)===b.id))]));
    windows.unshift({start:group[0].date,end:group.at(-1).date,sessions:group.length,complete:group.length===size,
      missing:group.filter(r=>!Number.isFinite(r.netPct)||!Number.isFinite(r.indexPct)).length,bands});
  }
  return windows;
}
export function responseChange(previous,current,{complete=true}={}) {
  const delta=Number.isFinite(previous?.average)&&Number.isFinite(current?.average)?current.average-previous.average:null;
  if(!complete||!previous||!current||previous.count<5||current.count<5)return {kind:'limited',delta};
  if(Math.abs(delta)<.005)return {kind:'similar',delta};
  if(previous.average<0&&current.average>=0)return {kind:'turnedUp',delta};
  if(previous.average>=0&&current.average<0)return {kind:'turnedDown',delta};
  if(current.average<0)return {kind:delta>0?'lessDown':'moreDown',delta};
  return {kind:delta>0?'moreUp':'lessUp',delta};
}
const labels={
 ko:{limited:'비교 표본 부족',similar:'평균 차이 0.01%p 미만',turnedUp:'하락에서 상승으로',turnedDown:'상승에서 하락으로',lessDown:'하락폭 완화',moreDown:'하락폭 확대',moreUp:'상승폭 확대',lessUp:'상승폭 축소'},
 en:{limited:'Limited comparison',similar:'Mean difference <0.01 pp',turnedUp:'Losses → gains',turnedDown:'Gains → losses',lessDown:'Smaller declines',moreDown:'Larger declines',moreUp:'Larger gains',lessUp:'Smaller gains'}
};
const bandLabel=(b,en)=>b.min===0?(en?'Under 2%':'2% 미만'):b.max===Infinity?(en?'10% or more':'10% 이상'):(en?`${b.min}–<${b.max}%`:`${b.min}~${b.max}% 미만`);
const periodLabel=w=>w?`${w.start.slice(2)} ~ ${w.end.slice(2)}`:'—';
export function renderResilience(root,{rows,name,en=false,size=60,direction='sell',band='medium',onChange,onAdvanced,formatPercent:fmt}) {
 const windows=responseWindows(rows,{size,direction}),previous=windows.at(-2),current=windows.at(-1);
 const chosen=STRENGTH_BANDS.find(b=>b.id===band)||STRENGTH_BANDS[1],empty=responseStats([]);
 const prev=previous?.bands[chosen.id]||empty,now=current?.bands[chosen.id]||empty;
 const change=responseChange(prev,now,{complete:previous?.complete&&current?.complete});
 const title=labels[en?'en':'ko'][change.kind],side=en?(direction==='sell'?'net selling':'net buying'):(direction==='sell'?'순매도':'순매수');
 const tone=n=>n>0?'good':n<0?'bad':'';
 const pp=n=>Number.isFinite(n)?`${n>0?'+':''}${(Math.abs(n)<.005?0:n).toFixed(2)}%p`:'—';
 const periodDates=w=>w?`<span>${w.start.slice(2)}</span><span>~ ${w.end.slice(2)}</span>`:'—';
 const card=(w,stats,recent)=>`<article class="response-period ${recent?'recent':''}"><h4>${en?(recent?'Recent':'Previous'):(recent?'최근':'직전')} ${size}${en?' sessions':'거래일'}</h4><div class="mini response-dates">${periodDates(w)}${w&&!w.complete?` · ${w.sessions}/${size}${en?' sessions':'일'}`:''}</div><strong class="response-average ${tone(stats.average)}">${fmt(stats.average)}</strong><span class="mini">${en?'Average index return':'평균 지수 등락률'} · ${stats.count}${en?' matching days':'일 해당'}</span><p>${en?'Up days':'상승한 날'} <b>${stats.up}/${stats.count}${en?'':'일'} (${fmt(stats.upPct,false)})</b><br>${en?'Down days':'하락한 날'} ${stats.down}/${stats.count}${en?'':'일'} (${fmt(stats.downPct,false)})</p><div class="mini">${en?'Median return':'중앙값'} ${fmt(stats.median)}<br>${en?'Average net trading share':'평균 '+side+' 비율'} ${fmt(stats.strength,false)}${w?.missing?` · ${en?'Missing data':'자료 미제공'} ${w.missing}${en?' days':'일'}`:''}</div></article>`;
 root.innerHTML=`<div class="response-controls"><div class="period-tabs">${['sell','buy'].map(v=>`<button type="button" class="chip ${direction===v?'active':''}" data-response-direction="${v}">${en?(v==='sell'?'Foreign net selling':'Foreign net buying'):(v==='sell'?'외국인 순매도':'외국인 순매수')}</button>`).join('')}</div><div class="period-tabs"><span class="mini">${en?'Compare blocks of':'비교 단위'}</span>${[20,60,120].map(n=>`<button type="button" class="chip ${size===n?'active':''}" data-response-size="${n}">${n}${en?' sessions':'거래일'}</button>`).join('')}</div></div>
 <p class="response-intro">${en?'Compare index moves on days with similar foreign net trading shares. Choose a size band.':`외국인이 비슷한 규모로 ${direction==='sell'?'팔았을':'샀을'} 때, 예전보다 ${name}가 어떻게 움직였는지 비교해요.`}</p>
 <div class="response-bands">${STRENGTH_BANDS.map(b=>{const p=previous?.bands[b.id]||empty,c=current?.bands[b.id]||empty,comparison=responseChange(p,c,{complete:previous?.complete&&current?.complete});return `<button type="button" class="response-band ${chosen.id===b.id?'active':''}" data-response-band="${b.id}" aria-pressed="${chosen.id===b.id}"><b>${side} ${bandLabel(b,en)}</b><span>${fmt(p.average)} → ${fmt(c.average)}</span><small>${en?'Previous → recent':'직전 → 최근'} · ${p.count}${en?'d':'일'} → ${c.count}${en?'d':'일'}</small><small>${labels[en?'en':'ko'][comparison.kind]}</small></button>`;}).join('')}</div>
 <div class="response-insight"><h4>${side} ${bandLabel(chosen,en)} · ${title}</h4><p>${change.delta===null?(en?'No comparable observations yet.':'비교할 자료가 아직 없어.'):`${en?'Recent minus previous average return':'최근 − 직전 평균 등락률'} <strong class="${tone(change.delta)}">${pp(change.delta)}</strong>`}</p><small>${change.kind==='limited'?(en?'Interpretation withheld: at least 5 matching days and a complete window are needed in each period.':'각 기간에 해당 날짜가 5일 이상이고 구간이 완료된 경우에만 변화 방향을 요약합니다.'):(en?'The same size band, not identical transactions. Average net shares are shown below.':'같은 규모 구간의 비교이며, 두 기간의 실제 평균 순매매 비율은 아래에 표시합니다.')}</small></div>
 <div class="response-comparison">${card(previous,prev,false)}${card(current,now,true)}</div>
 <h4 class="response-trend-title">${en?'How the reaction changed over time':'같은 '+side+' 강도에서 시장 반응이 변한 흐름'}</h4><p class="mini">${en?`Each point: mean index return on matching days within ${size} market sessions. Higher means a stronger index response. Triangle: fewer than 5 matching days.`:`점 하나는 ${size}거래일 중 해당 조건에 맞는 날의 평균 등락률. 위로 갈수록 덜 하락하거나 더 상승한 거야. △는 해당 날짜 5일 미만.`}</p><div class="impact-chart"><canvas role="img" aria-label="${en?'Index reaction across comparable foreign-flow windows':'같은 외국인 순매매 강도에 대한 기간별 지수 반응'}"></canvas></div>
 <p class="note">${en?'Size = absolute foreign net buying/selling ÷ total KRX trading value. Zero-net days excluded. Windows do not overlap; only dates with both values are used. Same-day association, not proof of causation.':'규모 = 외국인 순매수·순매도 금액 ÷ KRX 전체 거래대금. 순매매 0인 날 제외. 기간은 서로 겹치지 않으며 수급·등락률이 모두 있는 날짜만 집계해. 같은 날의 반응 비교이지 인과관계를 증명하는 값은 아니야.'}</p><button type="button" class="chip subtle" data-response-advanced>${en?'Detailed daily chart / scatter':'일별 그래프·산점도 자세히 보기'}</button>`;
 root.querySelectorAll('[data-response-direction]').forEach(b=>b.onclick=()=>onChange({direction:b.dataset.responseDirection}));
 root.querySelectorAll('[data-response-size]').forEach(b=>b.onclick=()=>onChange({size:Number(b.dataset.responseSize)}));
 root.querySelectorAll('[data-response-band]').forEach(b=>b.onclick=()=>onChange({band:b.dataset.responseBand}));
 root.querySelector('[data-response-advanced]').onclick=onAdvanced;
 const data=windows.map(w=>w.bands[chosen.id].average);
 return new Chart(root.querySelector('canvas'),{type:'line',data:{labels:windows.map(w=>w.end.slice(2)),datasets:[{label:en?'Average index return (%)':'평균 지수 등락률 (%)',data,borderColor:'#f5c451',backgroundColor:'#f5c451',pointRadius:5,pointStyle:windows.map(w=>w.bands[chosen.id].count<5?'triangle':'circle'),pointBackgroundColor:data.map(v=>v>=0?'#23e7a5':'#f08a8a'),borderWidth:2,spanGaps:false}]},options:{animation:false,responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{title:items=>periodLabel(windows[items[0]?.dataIndex]),label:c=>{const w=windows[c.dataIndex],s=w.bands[chosen.id];return [`${en?'Mean':'평균'} ${fmt(s.average)} · ${s.count}${en?' matching days':'일 해당'}`,`${en?'Median':'중앙값'} ${fmt(s.median)}`,`${en?'Mean net share':'평균 '+side+' 비율'} ${fmt(s.strength,false)}`,`${w.sessions}/${size}${en?' sessions':'거래일'}${s.count<5?(en?' · Small sample':' · 표본 적음'):''}`];}}}},scales:{x:{ticks:{color:'#82958b',maxRotation:0,maxTicksLimit:en?3:6},grid:{display:false},title:{display:true,text:en?'Window end date':'구간 마지막 날짜',color:'#82958b'}},y:{beginAtZero:true,ticks:{color:'#82958b',callback:v=>`${v}%`},grid:{color:c=>c.tick.value===0?'#82958b':'rgba(130,149,139,.18)'}}}}});
}
