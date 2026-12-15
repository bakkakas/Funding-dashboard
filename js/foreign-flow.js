import {sessionTime} from './market-session.js?v=1';
import {investorKeys,visibleInvestorTotal,intradayPoints} from './intraday-flow.js?v=3';
import {initCreditCharts,renderCreditCharts,setCreditIndexHistory} from './credit-balance.js?v=5';
import {setupForeignHeader} from './foreign-header.js?v=6';
import {FlowPanel} from './flow-panel.js?v=7';
let lang=localStorage.getItem('fundingDashboardLanguage')==='en'?'en':'ko';
let market='KOSPI',daily,live,chart,panel;
const hiddenIntradayKeys=new Set();
const nf=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
const $=id=>document.getElementById(id);
function render(){
 const en=lang==='en';
 document.documentElement.lang=lang;document.title=en?'Market Flow | Funding Dashboard':'수급 | Funding Dashboard';
 for(const [key,ko,eng]of [['navForeign','수급','Market Flow'],['navAssets','내 자산','My Assets'],['navSetup','투자 셋업','Investment Setup']])document.querySelector(`[data-page-i18n="${key}"]`).textContent=en?eng:ko;
 document.querySelector('[data-page-i18n="heading"]').textContent=en?'Market Flow':'수급';
 document.querySelector('[data-page-i18n="subtitle"]').textContent=en?'KOSPI · KOSDAQ market-wide':'코스피 · 코스닥 시장 전체';
 $('marketTabs').replaceChildren(...['KOSPI','KOSDAQ'].map(key=>{const b=document.createElement('button');b.className=`chip ${key===market?'active':''}`;b.textContent=en?key:key==='KOSPI'?'코스피':'코스닥';b.onclick=()=>{market=key;render();};return b;}));
 renderIntraday();
 panel?.destroy();const records=daily?.markets?.[market]?.records;
 if(records?.length)panel=new FlowPanel($('marketFlowPanel'),{rows:records,name:market,market:true,language:lang});
 else $('marketFlowPanel').textContent=en?'Daily market history unavailable.':'시장 일별 자료를 불러오지 못했습니다.';
 $('foreignUpdatedAt').textContent=`${en?'Daily history through':'일별 자료 기준'}: ${records?.at(-1)?.date||'—'}`;
 $('marketSource').textContent=(en?'Source: Naver Finance · Completed daily history is checked in the morning and evening, with intraday catch-up. Today’s provisional values appear only in intraday charts.':'출처: 네이버 금융 · 완료된 거래일 자료를 아침·저녁에 확인하고, 장중에도 전일 누락을 보충합니다. 당일 잠정치는 장중 그래프에서만 표시합니다.')+(daily?.collectionWarnings?.length?(en?' · Refresh delayed; showing last good data.':' · 갱신 지연: 마지막 정상 자료 표시 중.'):'');
}
function renderIntraday(){
 const en=lang==='en';
 $('intradayTitle').textContent=`${market} · ${en?'Intraday investor net buying':'장중 투자자별 수급'} · KRX`;
 const all=live?.marketIntraday?.[market]||[],date=all.reduce((a,r)=>r.date>a?r.date:a,''),rows=all.filter(r=>r.date===date),latest=rows.at(-1);
 const names=en?['Foreign','Individuals','Institutions','Other corporations','Visible-group total']:['외국인','개인','기관','기타법인','표시 주체 합산'];
 const visibleKeys=investorKeys.filter(key=>!hiddenIntradayKeys.has(key));
 const amount=value=>Number.isFinite(value)?`${nf.format(Math.abs(value)<0.005?0:value)} ${en?'KRW 100M':'억원'}`:'—';
 $('intradaySummary').textContent=latest?`${date} ${latest.sourceTime||latest.time} · `+(visibleKeys.length?visibleKeys.map(k=>`${names[investorKeys.indexOf(k)]} ${amount(latest[k])}`).join(' · '):(en?'No groups selected':'표시한 주체 없음')):(en?'No intraday data available':'장중 자료 미제공');
 $('intradayTotal').textContent=`${names[4]} ${amount(visibleInvestorTotal(latest,visibleKeys))}`;
 $('intradayNote').textContent=en?'Cumulative net buying since open · KRW 100M · Collected about every 15 minutes; page refreshes every minute. Total includes only the investor groups currently shown. Click a legend item to exclude/include it; hiding the total line does not change its calculation. Foreign includes other foreigners. Missing observations stay blank.':'장 시작부터 누적 순매수 · 단위: 억원 · 약 15분 간격 수집 · 화면 1분마다 갱신. 범례에서 현재 표시한 주체만 합산합니다. 주체를 클릭하면 합산에서도 제외·포함되며, 합산 선 자체를 숨겨도 계산 대상은 바뀌지 않습니다. 외국인은 기타외국인 포함. 미수집 구간은 빈칸입니다.';
 $('corporateBuyersTitle').textContent=en?'Who buys under other corporations?':'기타법인 중 누가 매수했나요?';
 $('corporateBuyersNote').textContent=en?'Public investor-flow statistics disclose category totals, not buyer names. Other corporations include ordinary companies trading their own or other companies’ shares. Treasury-share applications/executions and ownership disclosures can identify only a subset; they are not a complete list of today’s corporate buyers.':'공개 투자자별 수급은 기타법인 전체 합계만 제공하며, 매수 법인명은 공개하지 않습니다. 일반 기업의 자사주 매입·매도와 다른 회사 주식 투자 등이 포함됩니다. 자사주 신청·체결 내역이나 지분 공시로 일부만 확인할 수 있으며, 오늘의 전체 매수 법인 명단은 아닙니다.';
 $('corporateBuyersScope').textContent=en?'An application is not an executed purchase. A shareholding disclosure may report an earlier trade and must not be equated with today’s intraday flow.':'매수 신청은 체결이 아니며, 지분 공시의 실제 거래일도 공시일과 다를 수 있습니다. 확인되지 않은 법인명을 추정해 표시하지 않습니다.';
 $('corporateTreasuryLink').textContent=en?'KRX treasury-share applications / executions ↗':'KRX 자사주 신청·체결 내역 ↗';
 $('corporateDisclosureLink').textContent=en?'DART shareholding / treasury-share disclosures ↗':'DART 지분·자사주 공시 ↗';
 const config={type:'line',data:{datasets:[...investorKeys,'total'].map((k,i)=>({label:names[i],hidden:hiddenIntradayKeys.has(k),data:intradayPoints(rows,k,visibleKeys),borderColor:['#23e7a5','#8ea2ff','#f5c451','#61d8ef','#f3a4d5'][i],pointRadius:2,borderWidth:k==='total'?3:2,borderDash:k==='total'?[7,4]:[],spanGaps:false}))},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{labels:{color:'#dce8df'},onClick:(_event,item)=>{const key=[...investorKeys,'total'][item.datasetIndex];if(!key)return;if(hiddenIntradayKeys.has(key))hiddenIntradayKeys.delete(key);else hiddenIntradayKeys.add(key);renderIntraday();}},tooltip:{callbacks:{title:items=>items.length?sessionTime(items[0].parsed.x):'',label:item=>`${item.dataset.label}: ${amount(item.parsed.y)}`}}},scales:{x:{type:'linear',min:540,max:930,ticks:{color:'#82958b',stepSize:30,autoSkip:false,maxRotation:0,callback:value=>value===930||(value%60===0&&value<900)?sessionTime(value):''}},y:{grid:{display:true,color:'rgba(130,149,139,.3)',lineWidth:1},ticks:{color:'#82958b'},title:{display:true,text:en?'KRW 100M':'억원',color:'#82958b'}}}}};if(chart){chart.data=config.data;chart.options=config.options;[...investorKeys,'total'].forEach((key,i)=>chart.setDatasetVisibility(i,!hiddenIntradayKeys.has(key)));chart.update('none');}else chart=new Chart($('intradayChart'),config);
}
async function read(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json();}
initCreditCharts(lang);
setupForeignHeader({onLanguageChange:next=>{lang=next;renderCreditCharts(lang);render();}});
Promise.allSettled([read('./market_flow_data.json'),read('./foreign_flow_data.json')]).then(([a,b])=>{daily=a.status==='fulfilled'?a.value:null;live=b.status==='fulfilled'?b.value:null;setCreditIndexHistory(daily);render();});

setInterval(async()=>{
 if(document.hidden)return;
 const [a,b]=await Promise.allSettled([read('./market_flow_data.json'),read('./foreign_flow_data.json')]);
 if(b.status==='fulfilled')live=b.value;
 if(a.status==='fulfilled'&&a.value.updatedAt!==daily?.updatedAt){
  daily=a.value;setCreditIndexHistory(daily);render();
 }else renderIntraday();
},60000);
