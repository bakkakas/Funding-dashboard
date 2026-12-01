import { budgetQuantity } from './budget-quantity.js?v=1';
import { effectivePortfolio, validBalance, balanceMode, autoCashBreakdown, isCash } from './platform-balance.js?v=4';
import { groupPlatformAssets, platformName, platformTotals, platformUsdTotals } from './portfolio-platforms.js?v=2';
import { allocationClass, calculateAllocation } from './portfolio-allocation.js?v=1';
import { valuePortfolio, snapshotDate } from './portfolio-snapshot.js?v=6';
import { researchTarget, researchHref } from './asset-identity.js?v=7';
import { CRYPTO_RESEARCH } from './crypto-research-map.js?v=2';
import { authClient as db, signInWithGoogle } from './auth.js?v=1';
import { setupHeaderWidgets } from './header-widgets.js?v=3';
import { sortAssetsByValue } from './portfolio-sort.js?v=1';
import { applyPageTranslations } from './page-i18n.js?v=1';
import { buildMonthlyPortfolioHistory, formatPortfolioAxisKrw, formatPortfolioKrw } from './portfolio-history.js?v=3';
import { calculatePortfolioTotals } from './portfolio-totals.js?v=1';
import { cashBalances, cashValueKrw, formatCashBalances } from './cash-balances.js?v=1';
const $=id=>document.getElementById(id);
function researchName(a,label){const href=researchHref(researchTarget(a,CRYPTO_RESEARCH));return href?`<a class="asset-research-link" href="${escapeHtml(href)}" title="종목 분석 · 투자 셋업">${label} ↗</a>`:label;}

const CLASS_LABELS={ko:{stock:'주식',crypto:'크립토',commodity:'원자재',cash:'Cash'},en:{stock:'Stocks',crypto:'Crypto',commodity:'Commodities',cash:'Cash'}};
const COLORS={stock:'#23e7a5',crypto:'#b497ff',commodity:'#f5c451',cash:'#42d5e8'};
const CATALOG=[
  ['NVDA','엔비디아 (NVIDIA)','stock','NAVER:NVDA.O','USD','NASDAQ','NVDIA'],['AMD','AMD (어드밴스드 마이크로 디바이시스)','stock','NAVER:AMD.O','USD','NASDAQ','Advanced Micro Devices'],['SPCX','스페이스X (SpaceX)','stock','NAVER:SPCX.O','USD','NASDAQ','스페이스엑스'],
  ['BTC','비트코인','crypto','CG:bitcoin','USD'],['ETH','이더리움','crypto','CG:ethereum','USD'],['SOL','솔라나','crypto','CG:solana','USD'],['BNB','BNB','crypto','CG:binancecoin','USD'],['ORBS','Orbs','crypto','CG:orbs','USD'],
  ['USDT','테더 (1달러 고정)','crypto','FIXED:USD','USD'],['GOLD','금 (PAXG 현물 기준)','commodity','BINANCE:PAXGUSDT','USD'],['CASH','현금 계정','cash','CASH:MIXED','KRW','KRW + USD']
].map(([symbol,name,asset_class,quote_symbol,currency,market,aliases])=>({symbol,name,asset_class,quote_symbol,currency,market,aliases}));
let snapshotSaveError='',fxValid=false;
let session=null,assets=[],prices={},priceErrors=new Set(),fx=1380,filter='all',valueSort=null,classChart,historyChart;
let cryptoEntries=[],cryptoPrices={},cryptoPriceErrors=new Set(),cryptoTotalSource='assets',cryptoLocationFilter='all';
let platformAction=null,platformSaving=false,platformBalances={},balanceEditing=null,balanceSaving=false;
let assetSaving=false,addAssetType="";
let searchTimer=null,searchResults=[],selectedSearchAsset=null,editingAssetId=null;
let cryptoSearchTimer=null,cryptoSearchResults=[],selectedCryptoAsset=null,editingCryptoEntryId=null;
let lang=localStorage.getItem('fundingDashboardLanguage')==='en'?'en':'ko',headerWidgets=null;
const COPY={
  ko:{chooseAssetType:'자산 종류',chooseAssetPlaceholder:'자산 종류를 선택해',cash:'현금 (원화 · USD)',duplicateAssetConfirm:'이 플랫폼에 같은 자산이 이미 있어. 기존 항목은 유지하고 별도 항목으로 추가할까?',pageTitle:'내 자산',heading:'내 자산',subtitle:'주식·크립토·원자재·Cash를 한곳에서 관리해.',navForeign:'수급',navAssets:'내 자산',navSetup:'투자 셋업',addAsset:'+ 자산 추가',gateHeading:'로그인 후 포트폴리오를 관리할 수 있어',gateNote:'자산 내역은 계정별로 분리되어 안전하게 저장돼.',gateLogin:'로그인 / 회원가입',totalAssets:'총 자산',loadingPrices:'가격 불러오는 중',portfolioChange:'포트폴리오 변화',daily:'일별',weekly:'주별',monthly:'월별',monthsCount:'개월',monthlyPortfolioHistory:'월별 포트폴리오 변화',monthlyPortfolioNote:'달력상 매월 1일~말일 기준 · 금액과 증감은 저장된 첫·마지막 기록 기준이며, 기록 없는 월초·월말 금액은 추정하지 않습니다. 진행 중인 달은 최신 기록까지 표시합니다.',month:'월',monthStartAssets:'첫 기록 자산',monthEndAssets:'마지막 기록 자산',changeAmount:'증감액',changeRate:'증감률',observations:'개 기록',firstData:'최초',previousSnapshot:'이전 기록 대비',holdings:'보유 자산',refreshPrices:'가격 새로고침',all:'전체',stock:'주식',crypto:'크립토',commodity:'원자재',asset:'자산',assetClass:'자산군',quantity:'수량',currentPrice:'현재가',valuation:'평가액',weight:'비중',excludeTotal:'총액만 제외',authHeading:'로그인 / 회원가입',close:'닫기',continueGoogle:'Google로 계속하기',or:'또는',passwordPlaceholder:'비밀번호 (6자 이상)',login:'로그인',signup:'회원가입',logout:'로그아웃',authStatus:'Google 또는 이메일로 로그인해.',assetSearch:'자산 검색',assetSearchPlaceholder:'BTC, 삼성전자, Gold…',platform:'플랫폼 / 계좌',platformMoveHelp:'기존 박스를 선택하거나 새 박스를 만들어 옮길 수 있어. 저장하면 이 자산만 이동해.',assetNickname:'자산 닉네임',assetNicknamePlaceholder:'장기 보유, 단기 매매 등',nickname:'플랫폼 / 계좌',optional:'선택',nicknamePlaceholder:'미래에셋, 키움, 업비트, 개인지갑…',unitPrice:'단가',save:'저장',selectSearchResult:'검색 결과에서 자산을 선택해.',processing:'처리 중…',confirmEmail:'확인 메일을 보냈어. 메일 인증 후 로그인해.',signedIn:'로그인 완료',googlePending:'Google 로그인으로 이동 중…',refreshing:'현재 가격 갱신 중…',loadFailed:'포트폴리오를 불러오지 못했어',asOf:'기준',excludedCount:'개 총액만 제외',priceFailures:'개 가격 조회 실패',loading:'조회 중',failed:'조회 실패',excluded:'총액만 제외',excludeTitle:'체크하면 총자산에서만 제외하고 자산군 분류에는 포함',stableCurrency:'Stable 입력 통화',stableAmount:'Stable 금액',full:'전액',edit:'수정',delete:'삭제',emptyAssets:'등록된 자산이 없어. 자산 추가 버튼으로 시작해.',sortAsc:'평가액 오름차순으로 정렬',sortDesc:'평가액 내림차순으로 정렬',saved:'저장 완료',searching:'주식·크립토 검색 중…',noResults:'검색 결과가 없어.',selected:'선택됨',addAssetTitle:'자산 추가',editAssetTitle:'자산 수정',saveEdit:'수정 저장',editHelp:'Search to change the asset. Its platform stays the same.',invalidAsset:'자산과 0보다 큰 수량을 입력해.',invalidCashBalance:'원화·USD 잔액은 0 이상으로 입력해.',cashAccount:'현금 계정',cashBalanceHelp:'한 계정에 원화와 USD를 함께 넣을 수 있어.',krwBalance:'원화 잔액',usdBalance:'USD 잔액',mixedCash:'원화 + USD',duplicateNickname:'이 플랫폼에 같은 자산이 이미 있어. 해당 항목의 수정 버튼을 이용해.',deleteConfirm:'이 자산을 삭제할까?',historyEmpty:'스냅샷이 쌓이면 변화가 표시돼.',cryptoPortfolio:'코인 포트폴리오',cryptoPortfolioNote:'거래소·지갑별 보유 코인을 따로 기록해.',addCryptoEntry:'+ 코인 추가',cryptoTotalSource:'총자산 반영 기준',cryptoTotalSourceNote:'두 방식 중 하나만 반영해 중복 합산을 막아.',existingCryptoTotal:'기존 코인 총액',detailCryptoTotal:'세부 포트폴리오 합계',location:'거래소 / 지갑',locationPlaceholder:'Bybit, Upbit, 개인지갑…',coinSearch:'코인 검색',coinSearchPlaceholder:'BTC, ETH, SOL…',selectCoinResult:'검색 결과에서 코인을 선택해.',addCryptoTitle:'코인 추가',editCryptoTitle:'코인 수정',cryptoEditHelp:'거래소·지갑과 수량을 수정할 수 있어.',invalidCryptoEntry:'거래소·지갑, 코인, 0보다 큰 수량을 입력해.',duplicateCryptoEntry:'같은 거래소·지갑에 이미 등록된 코인이야.',deleteCryptoConfirm:'이 코인 항목을 삭제할까?',emptyCrypto:'등록된 세부 코인 포트폴리오가 없어.',detailSourceEmpty:'코인을 먼저 하나 이상 추가해.',detailSourceActive:'세부 포트폴리오 합계를 총자산에 반영 중',assetSourceActive:'기존 보유 자산의 코인 총액을 반영 중',cryptoEntriesCount:'개 항목',currentSource:'현재 기준',sourceExcluded:'세부 합산 사용 중'},
  en:{chooseAssetType:'Which asset would you like to add?',chooseAssetPlaceholder:'Select asset type',cash:'Cash (KRW · USD)',duplicateAssetConfirm:'This platform already contains this asset. Keep the existing entry and add a separate holding?',pageTitle:'My Assets',heading:'My Assets',subtitle:'Manage stocks, crypto, commodities, and cash in one place.',navForeign:'Market Flow',navAssets:'My Assets',navSetup:'Investment Setup',addAsset:'+ Add asset',gateHeading:'Log in to manage your portfolio',gateNote:'Your holdings are stored securely and separately for each account.',gateLogin:'Log in / Sign up',totalAssets:'Total assets',loadingPrices:'Loading prices',portfolioChange:'Portfolio change',daily:'Daily',weekly:'Weekly',monthly:'Monthly',monthsCount:' months',monthlyPortfolioHistory:'Monthly portfolio history',monthlyPortfolioNote:'Calendar months run from the 1st through the last day. Amounts and changes use first/last saved records, not estimated boundary values. The current month uses its latest record.',month:'Month',monthStartAssets:'First recorded assets',monthEndAssets:'Last recorded assets',changeAmount:'Change',changeRate:'Change %',observations:' records',firstData:'First',previousSnapshot:'vs previous record',holdings:'Holdings',refreshPrices:'Refresh prices',all:'All',stock:'Stocks',crypto:'Crypto',commodity:'Commodities',asset:'Asset',assetClass:'Asset class',quantity:'Quantity',currentPrice:'Current price',valuation:'Value',weight:'Weight',excludeTotal:'Exclude from total only',authHeading:'Log in / Sign up',close:'Close',continueGoogle:'Continue with Google',or:'or',passwordPlaceholder:'Password (6+ characters)',login:'Log in',signup:'Sign up',logout:'Log out',authStatus:'Log in with Google or email.',assetSearch:'Search asset',assetSearchPlaceholder:'BTC, Samsung, Gold…',platform:'Platform / account',platformMoveHelp:'Choose an existing box or create a new one. Saving moves only this holding.',assetNickname:'Asset nickname',assetNicknamePlaceholder:'Long-term, trading, etc.',nickname:'Platform / account',optional:'optional',nicknamePlaceholder:'Mirae Asset, brokerage, Upbit, wallet…',unitPrice:'Unit price',save:'Save',selectSearchResult:'Select an asset from the search results.',processing:'Processing…',confirmEmail:'Check your email and confirm it before logging in.',signedIn:'Signed in.',googlePending:'Opening Google sign-in…',refreshing:'Refreshing current prices…',loadFailed:'Could not load the portfolio',asOf:'as of',excludedCount:' excluded from total',priceFailures:' price lookups failed',loading:'Loading',failed:'Unavailable',excluded:'Excluded from total only',excludeTitle:'Exclude from total assets while keeping the asset in allocation categories',stableCurrency:'Stable input currency',stableAmount:'Stable amount',full:'Full',edit:'Edit',delete:'Delete',emptyAssets:'No assets yet. Use Add asset to get started.',sortAsc:'Sort value ascending',sortDesc:'Sort value descending',saved:'Saved',searching:'Searching stocks and crypto…',noResults:'No results found.',selected:'selected',addAssetTitle:'Add asset',editAssetTitle:'Edit asset',saveEdit:'Save changes',editHelp:'Edit the asset nickname, platform, asset class and quantity. Classification does not change pricing or total valuation.',invalidAsset:'Select an asset and enter a quantity greater than zero.',invalidCashBalance:'Enter non-negative KRW and USD balances.',cashAccount:'Cash account',cashBalanceHelp:'Keep KRW and USD in one account.',krwBalance:'KRW balance',usdBalance:'USD balance',mixedCash:'KRW + USD',duplicateNickname:'This asset already exists on that platform. Edit the existing holding.',deleteConfirm:'Delete this asset?',historyEmpty:'Portfolio changes will appear after snapshots accumulate.',cryptoPortfolio:'Crypto portfolio',cryptoPortfolioNote:'Track coins separately by exchange or wallet.',addCryptoEntry:'+ Add coin',cryptoTotalSource:'Total asset source',cryptoTotalSourceNote:'Only one method is counted to prevent duplicates.',existingCryptoTotal:'Existing crypto total',detailCryptoTotal:'Detailed portfolio total',location:'Exchange / Wallet',locationPlaceholder:'Bybit, Upbit, personal wallet…',coinSearch:'Search coin',coinSearchPlaceholder:'BTC, ETH, SOL…',selectCoinResult:'Select a coin from the search results.',addCryptoTitle:'Add coin',editCryptoTitle:'Edit coin',cryptoEditHelp:'You can edit the exchange, wallet, and quantity.',invalidCryptoEntry:'Enter a location, select a coin, and use a quantity greater than zero.',duplicateCryptoEntry:'That coin already exists at the same exchange or wallet.',deleteCryptoConfirm:'Delete this coin entry?',emptyCrypto:'No detailed crypto portfolio entries yet.',detailSourceEmpty:'Add at least one coin first.',detailSourceActive:'Detailed portfolio total is included in total assets',assetSourceActive:'Existing crypto holdings are included in total assets',cryptoEntriesCount:' entries',currentSource:'Current source',sourceExcluded:'Using detailed total'}
};
Object.assign(COPY.ko,{platformHelp:'플랫폼 / 계좌 이름이 같은 자산을 묶어 보여줘. 매매 후 수량과 현금 잔액은 직접 수정해.',unassigned:'미지정',platformValue:'보유 평가액',platformIncluded:'총자산 반영',platformCash:'현금 관리',platformAddCash:'+ 현금 추가',platformCashList:'현금 항목 보기',platformScope:'평가액은 필터와 무관한 플랫폼 전체 기준',zeroQuantity:'전량 매도했다면 수량을 0으로 저장하거나 삭제할 수 있어.'});
Object.assign(COPY.en,{platformHelp:'Holdings with the same platform / account name are grouped. Update quantities and cash balances manually after trades.',unassigned:'Unassigned',platformValue:'Holdings value',platformIncluded:'Included in total',platformCash:'Manage cash',platformAddCash:'+ Add cash',platformCashList:'View cash entries',platformScope:'Values include all holdings on the platform regardless of filter',zeroQuantity:'After selling the entire holding, save a quantity of 0 or delete it.'});
Object.assign(COPY.ko,{renamePlatform:'이름 수정',deletePlatform:'박스 삭제',platformNewName:'새 플랫폼 / 계좌 이름',platformRenameHelp:'이 박스의 모든 보유 자산에 새 이름을 적용해. 금액과 수량은 바뀌지 않아.',platformDeleteHelp:'박스와 안의 보유 자산을 함께 삭제해. 필터로 숨긴 자산도 포함돼. 과거 스냅샷과 별도 코인 포트폴리오는 삭제하지 않아.',platformDeleteConfirm:'박스와 보유 자산 삭제',platformNameInvalid:'이름을 1~40자로 입력해.',platformNameExists:'이미 있는 플랫폼 이름이야. 다른 이름을 입력해.',platformChanged:'계정 또는 대상 자산이 변경됐어. 창을 닫고 다시 확인해.',platformPartial:'일부 항목의 처리 결과를 확인하지 못했어. 새로고침 후 보유 내역을 확인해.',cancel:'취소'});
Object.assign(COPY.en,{renamePlatform:'Rename',deletePlatform:'Delete platform',platformNewName:'New platform / account name',platformRenameHelp:'Rename every holding in this platform. Values and quantities stay unchanged.',platformDeleteHelp:'Delete this platform and all its holdings, including holdings hidden by filters. Past snapshots and the separate crypto portfolio remain unchanged.',platformDeleteConfirm:'Delete platform and holdings',platformNameInvalid:'Enter a name of 1–40 characters.',platformNameExists:'That platform already exists. Choose another name.',platformChanged:'The account or holdings changed. Close this dialog and check again.',platformPartial:'Could not verify every result. Refresh and check your holdings.',cancel:'Cancel'});
const c=key=>COPY[lang][key] || COPY.ko[key] || key;
const classLabel=key=>CLASS_LABELS[lang][key] || CLASS_LABELS.ko[key] || key;
const won=new Intl.NumberFormat('ko-KR',{style:'currency',currency:'KRW',maximumFractionDigits:0});
const usdDisplay=v=>Math.trunc(Number(v)).toLocaleString('en-US');
const detailSort=new Map();
const inputNumber=v=>Number(String(v??'').replaceAll(',',''));
function formatNumberInputs(root=document){root.querySelectorAll('input[type=number],input[data-number]').forEach(el=>{el.dataset.number='true';el.type='text';el.inputMode='decimal';const [whole,...decimal]=el.value.replaceAll(',','').split('.');el.value=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(decimal.length?'.'+decimal.join(''):'');});}
document.addEventListener('input',e=>{const el=e.target;if(!el.matches('input[data-number]'))return;const pos=el.selectionStart,tail=el.value.slice(pos).replaceAll(',','').length;const raw=el.value.replaceAll(',','');const [whole,...decimal]=raw.split('.');el.value=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(decimal.length?'.'+decimal.join(''):'');let caret=el.value.length,n=tail;while(caret>0&&n>0){caret--;if(el.value[caret]!==',')n--;}el.setSelectionRange(caret,caret);});
const num=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:4});
const modal=(id,on)=>{if(on)formatNumberInputs($(id));$(id).classList.toggle('open',on)};
const status=(id,msg,error=false)=>{const el=$(id);el.textContent=msg;el.style.color=error?'var(--bad)':''};

async function init(){
  bind();
  headerWidgets=setupHeaderWidgets({onLanguageChange:next=>{lang=next;applyPageTranslations(COPY,lang);renderSession();if(session){render();renderHistory(document.querySelector('#historyTabs .active')?.dataset.period||'day');renderMonthlyHistory()}}});
  ({data:{session}}=await db.auth.getSession());
  db.auth.onAuthStateChange((_event,next)=>{session=next;renderSession();if(session)loadPortfolio()});
  renderSession(); if(session) await loadPortfolio();
}
function bind(){
  $('loginButton').onclick=()=>modal('portfolioAuthModal',true); $('signupButton').onclick=()=>session?logout():modal('portfolioAuthModal',true); $('gateLogin').onclick=()=>modal('portfolioAuthModal',true);
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>modal(b.dataset.close,false));
  $('portfolioAuthForm').onsubmit=e=>{e.preventDefault();authenticate(false)}; $('portfolioSignupSubmit').onclick=()=>authenticate(true); $('portfolioGoogleAuth').onclick=authenticateWithGoogle;
  $('addAsset').onclick=()=>openAssetModal();
  $('addAssetFromHoldings').onclick=()=>openAssetModal();
  $('addCryptoEntry').onclick=()=>openCryptoEntryModal();
  $('assetType').onchange=chooseAssetType;
  $('assetBudgetAmount').oninput=renderBudgetEstimate;
  $('assetBudgetRefresh').onclick=loadBudgetQuote;
  $('assetBudgetApply').onclick=()=>{const quantity=currentBudgetQuantity();if(quantity==null){renderBudgetEstimate();return;}$('assetQuantity').value=String(quantity);formatNumberInputs($('assetModal'));$('assetQuantity').focus();};
  $('assetQuery').oninput=()=>{selectedSearchAsset=null;resetBudgetQuote();clearTimeout(searchTimer);searchTimer=setTimeout(renderSearch,250)};
  $('cryptoAssetQuery').oninput=()=>{clearTimeout(cryptoSearchTimer);cryptoSearchTimer=setTimeout(renderCryptoSearch,250)};
  $('confirmPlatformAction').onclick=savePlatformAction;
  $('savePlatformBalance').onclick=savePlatformBalance;
  $('balanceMode').onchange=updateBalanceMode;
  $('saveAsset').onclick=saveAsset; $('refreshPortfolio').onclick=refresh;
  $('saveCryptoEntry').onclick=saveCryptoEntry;
  for(const [ids,buttonId,save] of [
    [['assetQuantity','assetCashKrw','assetCashUsd'],'saveAsset',saveAsset],
    [['balanceAmount'],'savePlatformBalance',savePlatformBalance],
    [['cryptoQuantity'],'saveCryptoEntry',saveCryptoEntry],
  ]){
    let enterSaving=false;
    ids.forEach(id=>$(id).addEventListener('keydown',async event=>{
      if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
      event.preventDefault();
      const button=$(buttonId);
      if(event.repeat||enterSaving||button.disabled||!event.target.closest('.modal-backdrop.open'))return;
      enterSaving=true;button.disabled=true;
      try{await save()}finally{enterSaving=false;button.disabled=false}
    }));
  }

  $('cryptoTotalSource').onclick=e=>{const b=e.target.closest('[data-crypto-source]');if(b)setCryptoTotalSource(b.dataset.cryptoSource)};
  $('cryptoLocationFilter').onclick=e=>{const b=e.target.closest('[data-location-filter]');if(!b)return;cryptoLocationFilter=b.dataset.locationFilter;renderCryptoPortfolio()};
  $('classFilter').onclick=e=>{const b=e.target.closest('[data-class]');if(!b)return;filter=b.dataset.class;document.querySelectorAll('#classFilter .chip').forEach(x=>x.classList.toggle('active',x===b));renderAssets()};
  $('assetValueSort').onclick=()=>{valueSort=valueSort==='desc'?'asc':'desc';renderAssets()};
  $('historyTabs').onclick=e=>{const b=e.target.closest('[data-period]');if(!b)return;document.querySelectorAll('#historyTabs .chip').forEach(x=>x.classList.toggle('active',x===b));renderHistory(b.dataset.period)};
}
async function authenticate(signup){
  const email=$('portfolioEmail').value.trim(),password=$('portfolioPassword').value;
  status('portfolioAuthStatus',c('processing'));
  const {error}=signup?await db.auth.signUp({email,password}):await db.auth.signInWithPassword({email,password});
  if(error)return status('portfolioAuthStatus',error.message,true);
  status('portfolioAuthStatus',signup?c('confirmEmail'):c('signedIn')); if(!signup)modal('portfolioAuthModal',false);
}
async function authenticateWithGoogle(){
  status('portfolioAuthStatus',c('googlePending'));
  const {error}=await signInWithGoogle('/Funding-dashboard/my-assets.html');
  if(error)status('portfolioAuthStatus',error.message,true);
}
async function logout(){await db.auth.signOut();assets=[];platformBalances={};prices={};cryptoEntries=[];cryptoPrices={};cryptoTotalSource='assets';renderSession()}
function renderSession(){
  const logged=Boolean(session);$('portfolioGate').hidden=logged;$('portfolioApp').hidden=!logged;$('addAsset').disabled=!logged;
  $('loginButton').textContent=logged?session.user.email:c('login');
  $('signupButton').textContent=logged?c('logout'):c('signup');
}
async function loadPortfolio(){
  const [assetResult,cryptoResult,settingsResult]=await Promise.all([
    db.from('portfolio_assets').select('*').order('created_at'),
    db.from('crypto_portfolio_entries').select('*').order('created_at'),
    db.from('portfolio_settings').select('crypto_total_source,platform_balances').maybeSingle(),
  ]);
  if(assetResult.error||cryptoResult.error||settingsResult.error){const error=assetResult.error||cryptoResult.error||settingsResult.error;$('totalMeta').textContent=`${c('loadFailed')}: ${error.message}`;return}
  platformBalances=settingsResult.data?.platform_balances||{};
  assets=assetResult.data||[];cryptoEntries=cryptoResult.data||[];cryptoTotalSource=settingsResult.data?.crypto_total_source==='details'?'details':'assets';
  if(cryptoTotalSource==='details'&&!cryptoEntries.length)cryptoTotalSource='assets';
  await refresh();
}
async function refresh(){
  $('totalMeta').textContent=c('refreshing');
  fxValid=false;
  try{const f=await fetch('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(12000)}).then(r=>r.json());const next=Number(f.rates?.KRW);if(f.result==='success'&&Number.isFinite(next)&&next>0&&f.time_last_update_unix&&Date.now()/1000-f.time_last_update_unix<3*86400){fx=next;fxValid=true}}catch{}
  priceErrors=new Set();cryptoPriceErrors=new Set();
  const quoteTasks=new Map();
  const loadPrice=async(item,targetPrices,targetErrors)=>{const key=`${item.asset_class||'crypto'}:${item.quote_symbol}:${item.currency}:${item.manual_price??''}`;if(!quoteTasks.has(key))quoteTasks.set(key,quote(item));try{targetPrices[item.id]=await quoteTasks.get(key)}catch{targetErrors.add(item.id);targetPrices[item.id]=Number(item.manual_price)||0}};
  await Promise.all([...assets.map(a=>loadPrice(a,prices,priceErrors)),...cryptoEntries.map(entry=>loadPrice(entry,cryptoPrices,cryptoPriceErrors))]);
  render();await saveSnapshot();await loadSnapshots();
}
async function quote(a){
  if(String(a.symbol).toUpperCase()==='USDT')return 1;
  if(a.asset_class==='cash')return a.currency==='USD'?1:1;
  if(a.manual_price!=null)return Number(a.manual_price);
  if(a.quote_symbol.startsWith('CG:')){
    const id=a.quote_symbol.slice(3);const data=await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd`).then(r=>{if(!r.ok)throw Error(`CoinGecko ${r.status}`);return r.json()});
    const price=Number(data[id]?.usd);if(!price)throw Error('price unavailable');return price;
  }
  if(a.quote_symbol.startsWith('BINANCE:')){
    const symbol=a.quote_symbol.slice(8);const data=await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(symbol)}`).then(r=>{if(!r.ok)throw Error(`Binance ${r.status}`);return r.json()});
    const price=Number(data.price);if(!price)throw Error('price unavailable');return price;
  }
  if(a.quote_symbol.startsWith('NAVER:')){
    const {data,error}=await db.functions.invoke('portfolio-market',{body:{action:'quote',quote_symbol:a.quote_symbol,currency:a.currency}});
    if(error||!Number(data?.price))throw error||Error('price unavailable');return Number(data.price);
  }
  throw Error('unsupported quote source');
}
function valueKrw(a){if(a.asset_class==='cash')return cashValueKrw(a,fx);const p=prices[a.id]??(Number(a.manual_price)||0);return Number(a.quantity)*p*(a.currency==='USD'?fx:1)}
function cryptoValueKrw(entry){const p=cryptoPrices[entry.id]??0;return Number(entry.quantity)*p*(entry.currency==='USD'?fx:1)}
function cashBalanceCell(asset){const balances=formatCashBalances(asset,lang==='en'?'en-US':'ko-KR');balances.usd='$'+usdDisplay(cashBalances(asset).usd);return `<div class="cash-balance-stack"><strong>${escapeHtml(balances.krw)}</strong><span>${escapeHtml(balances.usd)}</span></div>`}
function assetQuantityCell(asset){return asset.asset_class==='cash'?cashBalanceCell(asset):num.format(asset.quantity)}
function assetPriceCell(asset,price,failed){if(asset.asset_class==='cash')return `<span class="cash-rate">USD/KRW ${num.format(fx)}</span>`;return price==null?c('loading'):failed?c('failed'):asset.currency==='USD'?'$'+usdDisplay(price):'₩'+num.format(price)}
function includedAssets(){return assets.filter(asset=>!asset.excluded_from_total)}
function balanceInputs(){return {assets,cryptoEntries,cryptoTotalSource,fx:fxValid?fx:NaN,assetValue:a=>priceErrors.has(a.id)?NaN:valueKrw(a),cryptoValue:a=>cryptoPriceErrors.has(a.id)?NaN:cryptoValueKrw(a)}}
function effectiveHoldings(){return effectivePortfolio({...balanceInputs(),platformBalances})}
function safePortfolioTotal(){try{return portfolioTotals().total}catch{return 0}}
function autoBalanceInfo(name,b){try{return autoCashBreakdown(balanceInputs(),name,b)}catch(error){return {error:error.message}}}
function portfolioTotals(){return calculatePortfolioTotals({...effectiveHoldings(),cryptoTotalSource,assetValue:valueKrw,cryptoValue:cryptoValueKrw})}
function render(){renderAssets();renderCryptoPortfolio();renderSummary()}
function renderSummary(){try{renderSummaryValues()}catch(error){$('totalValue').textContent='—';$('totalMeta').textContent=error.message;$('classBreakdown').textContent='총잔액과 세부 내역을 확인하면 비율 계산이 재개돼.';$('stableSummary').textContent='';classChart?.destroy();classChart=null}}
function renderSummaryValues(){
  const allocationLabel=key=>key==='cash'?'Cash + Stable':classLabel(key);
  const effectiveAssets=effectiveHoldings().assets,countedAssets=effectiveAssets.filter(a=>!a.excluded_from_total),totals=portfolioTotals(),total=totals.total,excludedCount=effectiveAssets.length-countedAssets.length,timeLocale=lang==='en'?'en-US':'ko-KR',failureCount=priceErrors.size+cryptoPriceErrors.size;$('totalValue').textContent=won.format(total);$('totalMeta').textContent=`USD/KRW ${num.format(fx)} · ${new Date().toLocaleTimeString(timeLocale,{hour:'2-digit',minute:'2-digit'})} ${c('asOf')} · ${c('currentSource')}: ${cryptoTotalSource==='details'?c('detailCryptoTotal'):c('existingCryptoTotal')}${excludedCount?` · ${excludedCount}${c('excludedCount')}`:''}${failureCount?` · ${failureCount}${c('priceFailures')}`:''}`;
  headerWidgets?.setUpdatedAt(new Date());
  const allocation=calculateAllocation({...effectiveHoldings(),cryptoTotalSource,assetValue:valueKrw,cryptoValue:cryptoValueKrw,fx});
  const allGroups=Object.entries(allocation.groups).map(([key,value])=>({key,value})),classificationTotal=allGroups.reduce((sum,group)=>sum+group.value,0);
  $('classBreakdown').innerHTML=allGroups.map(group=>`<div class="asset-class-item"><span class="asset-class-dot" style="background:${COLORS[group.key]}"></span><span class="asset-class-name">${allocationLabel(group.key)}</span><span class="asset-class-values"><span class="asset-class-value">${won.format(group.value)}</span><span class="asset-class-ratio">${classificationTotal?(group.value/classificationTotal*100).toFixed(1):'0.0'}%</span></span></div>`).join('');
  const stableTotal=allocation.stable;
  $('stableSummary').innerHTML=`<div class="asset-class-item"><span class="asset-class-dot" style="background:${COLORS.cash}"></span><span class="asset-class-name">Stable (Cash)</span><span class="asset-class-values"><span class="asset-class-value">${won.format(stableTotal)}</span><span class="asset-class-ratio">${classificationTotal?(stableTotal/classificationTotal*100).toFixed(1):'0.0'}%</span></span></div>`;
  const groups=allGroups.filter(x=>x.value>0);
  const percentLabels={id:'percentLabels',afterDatasetsDraw(chart){
    const data=chart.data.datasets[0].data.map(Number),sum=data.reduce((a,b)=>a+b,0),meta=chart.getDatasetMeta(0),ctx=chart.ctx;if(!sum)return;
    ctx.save();ctx.fillStyle='#f4fff9';ctx.strokeStyle='rgba(4,15,10,.82)';ctx.lineWidth=3;ctx.lineJoin='round';ctx.textAlign='center';ctx.textBaseline='middle';
    meta.data.forEach((arc,index)=>{
      const ratio=data[index]/sum;if(ratio<.035)return;
      const point=arc.tooltipPosition(),name=chart.data.labels[index],percent=`${(ratio*100).toFixed(1)}%`;
      ctx.font='700 11px Inter, Pretendard, sans-serif';ctx.strokeText(name,point.x,point.y-7);ctx.fillText(name,point.x,point.y-7);
      ctx.font='800 12px Inter, Pretendard, sans-serif';ctx.strokeText(percent,point.x,point.y+7);ctx.fillText(percent,point.x,point.y+7);
    });
    ctx.restore();
  }};
  classChart?.destroy();classChart=new Chart($('classChart'),{type:'doughnut',data:{labels:groups.map(x=>allocationLabel(x.key)),datasets:[{data:groups.map(x=>x.value),backgroundColor:groups.map(x=>COLORS[x.key]),borderWidth:0}]},plugins:[percentLabels],options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:'#dce8df',font:{size:12,weight:'700'},generateLabels(chart){const data=chart.data.datasets[0].data.map(Number),sum=data.reduce((a,b)=>a+b,0),meta=chart.getDatasetMeta(0);return chart.data.labels.map((text,index)=>{const style=meta.controller.getStyle(index);return{text:`${text} ${sum?(data[index]/sum*100).toFixed(1):'0.0'}%`,fillStyle:style.backgroundColor,strokeStyle:style.borderColor,lineWidth:style.borderWidth,fontColor:'#dce8df',color:'#dce8df',hidden:!chart.getDataVisibility(index),index}})}}}},cutout:'67%'}});
}
function renderCryptoPortfolio(){
  const total=cryptoEntries.reduce((sum,e)=>sum+cryptoValueKrw(e),0),locations=[...new Set(cryptoEntries.map(entry=>entry.location))].sort((a,b)=>a.localeCompare(b,lang==='en'?'en':'ko'));
  if(cryptoLocationFilter!=='all'&&!locations.includes(cryptoLocationFilter))cryptoLocationFilter='all';
  const sourceButtons=[...document.querySelectorAll('[data-crypto-source]')];sourceButtons.forEach(button=>{button.classList.toggle('active',button.dataset.cryptoSource===cryptoTotalSource);button.disabled=button.dataset.cryptoSource==='details'&&!cryptoEntries.length});
  $('cryptoPortfolioMeta').textContent=`${cryptoEntries.length}${c('cryptoEntriesCount')} · ${won.format(total)} · ${cryptoTotalSource==='details'?c('detailSourceActive'):c('assetSourceActive')}`;
  const locationGroups=locations.map(location=>({location,value:cryptoEntries.filter(entry=>entry.location===location).reduce((sum,entry)=>sum+cryptoValueKrw(entry),0)}));
  $('cryptoLocationSummary').innerHTML=locationGroups.map(group=>`<div class="crypto-location-card"><span class="location-tag">${escapeHtml(group.location)}</span><strong>${won.format(group.value)}</strong><span>${total?(group.value/total*100).toFixed(1):'0.0'}%</span></div>`).join('');
  $('cryptoLocationFilter').innerHTML=cryptoEntries.length?[`<button class="chip ${cryptoLocationFilter==='all'?'active':''}" type="button" data-location-filter="all">${c('all')}</button>`,...locations.map(location=>`<button class="chip ${cryptoLocationFilter===location?'active':''}" type="button" data-location-filter="${escapeHtml(location)}">${escapeHtml(location)}</button>`)].join(''):'';
  const entries=cryptoLocationFilter==='all'?cryptoEntries:cryptoEntries.filter(entry=>entry.location===cryptoLocationFilter);
  $('cryptoEntryRows').innerHTML=entries.length?sortAssetsByValue(entries,'desc',cryptoValueKrw).map(entry=>{const p=cryptoPrices[entry.id],failed=cryptoPriceErrors.has(entry.id),value=cryptoValueKrw(entry);return `<tr><td><span class="location-tag">${escapeHtml(entry.location)}</span></td><td><div class="asset-main">${researchName(entry,escapeHtml(entry.name))}</div><div class="asset-sub">${escapeHtml(entry.symbol)}</div></td><td>${num.format(entry.quantity)}</td><td class="${p==null?'price-loading':failed?'price-error':''}">${p==null?c('loading'):failed?c('failed'):entry.currency==='USD'?'$'+usdDisplay(p):'₩'+num.format(p)}</td><td class="asset-value">${won.format(value)}</td><td>${(()=>{const name=String(entry.location||'').trim(),b=platformBalances[name];if(b?.enabled&&balanceMode(b)==='auto_cash'){const info=autoBalanceInfo(name,b);return info.error||!info.parts.some(p=>p.id===entry.id)?'—':`${(info.total?value/info.total*100:0).toFixed(2)}%`;}return b?.enabled?'참고용':(total?value/total*100:0).toFixed(2)+'%';})()}</td><td><div class="asset-actions"><button class="asset-edit" data-crypto-edit="${entry.id}">${c('edit')}</button><button class="asset-delete" data-crypto-delete="${entry.id}">${c('delete')}</button></div></td></tr>`}).join(''):`<tr><td colspan="7" class="empty-assets">${c('emptyCrypto')}</td></tr>`;
  document.querySelectorAll('[data-crypto-edit]').forEach(button=>button.onclick=()=>openCryptoEntryModal(cryptoEntries.find(entry=>String(entry.id)===button.dataset.cryptoEdit)));
  document.querySelectorAll('[data-crypto-delete]').forEach(button=>button.onclick=()=>deleteCryptoEntry(button.dataset.cryptoDelete));
}
async function setCryptoTotalSource(source){
  const next=source==='details'?'details':'assets';if(next===cryptoTotalSource)return;
  if(next==='details'&&!cryptoEntries.length){$('cryptoPortfolioMeta').textContent=c('detailSourceEmpty');return}
  const buttons=[...document.querySelectorAll('[data-crypto-source]')];buttons.forEach(button=>button.disabled=true);
  const {error}=await db.from('portfolio_settings').upsert({user_id:session.user.id,crypto_total_source:next});
  buttons.forEach(button=>button.disabled=false);if(error){$('cryptoPortfolioMeta').textContent=error.message;return}
  cryptoTotalSource=next;render();await saveSnapshot();await loadSnapshots();
}
function renderAssets(){
  const platformWeights=new Map();
  try {
    const effective=effectiveHoldings(),valueInputs={cryptoTotalSource,assetValue:valueKrw,cryptoValue:cryptoValueKrw};
    const total=calculatePortfolioTotals({...effective,...valueInputs}).total;
    for(const name of new Set(assets.map(platformName))){
      const value=calculatePortfolioTotals({...valueInputs,assets:effective.assets.filter(a=>platformName(a)===name),cryptoEntries:effective.cryptoEntries.filter(e=>String(e.location||'').trim()===name)}).total;
      platformWeights.set(name,`${(total>0?value/total*100:0).toFixed(0)}%`);
    }
  } catch { /* Unknown portfolio value must not be presented as a zero weight. */ }

  const filtered=filter==='all'?assets:assets.filter(a=>(platformBalances[platformName(a)]?.enabled&&balanceMode(platformBalances[platformName(a)])==='auto_cash'?(filter==='cash'||allocationClass(a)===filter):(platformBalances[platformName(a)]?.enabled?platformBalances[platformName(a)].asset_class:allocationClass(a))===filter)),list=sortAssetsByValue(filtered,valueSort,valueKrw),classificationTotal=safePortfolioTotal();
  const sortButton=$('assetValueSort'),sortIcon=sortButton.querySelector('.table-sort-icon');
  sortIcon.textContent=valueSort==='asc'?'↑':valueSort==='desc'?'↓':'↕';
  sortButton.setAttribute('aria-label',valueSort==='desc'?c('sortAsc'):c('sortDesc'));
  sortButton.classList.toggle('active',Boolean(valueSort));
  const row=(a,auto=false,breakdown=null)=>{const p=prices[a.id],failed=priceErrors.has(a.id),v=valueKrw(a),nickname=String(a.asset_label||'').trim(),excluded=Boolean(a.excluded_from_total),sourceExcluded=cryptoTotalSource==='details'&&a.asset_class==='crypto',rowClasses=[`asset-row-${allocationClass(a)}`,excluded?'asset-row-excluded':'',sourceExcluded?'asset-row-source-excluded':''].filter(Boolean).join(' '),safeName=escapeHtml(a.asset_class==='cash'?c('cashAccount'):a.name),weight=platformBalances[platformName(a)]?.enabled?(balanceMode(platformBalances[platformName(a)])==='auto_cash'?(breakdown?.error||!breakdown?.parts.some(p=>p.id===a.id)?'—':`${(breakdown.total?v/breakdown.total*100:0).toFixed(2)}%`):'참고용'):sourceExcluded?'—':`${(classificationTotal?v/classificationTotal*100:0).toFixed(2)}%`,priceClass=a.asset_class==='cash'?'':p==null?'price-loading':failed?'price-error':'';return `<tr class="${rowClasses}"><td><div class="asset-main">${researchName(a,safeName)}${nickname?`<span class="asset-nickname">${escapeHtml(nickname)}</span>`:''}</div><div class="asset-sub">${a.asset_class==='cash'?escapeHtml(c('mixedCash')):escapeHtml(a.symbol)}</div></td><td><span class="pill asset-class-pill">${classLabel(auto&&isCash(a)?'cash':allocationClass(a))}</span></td><td>${assetQuantityCell(a)}</td><td class="${priceClass}">${assetPriceCell(a,p,failed)}</td><td class="asset-value">${won.format(v)}</td><td>${weight}${excluded?`<div class="excluded-label">${c('excluded')}</div>`:''}${sourceExcluded?`<div class="excluded-label">${c('sourceExcluded')}</div>`:''}</td><td><label class="exclude-toggle" title="${c('excludeTitle')}"><input class="exclude-checkbox" data-excluded="${a.id}" type="checkbox" aria-label="${safeName} ${c('excludeTotal')}" ${excluded?'checked':''}></label></td><td><div class="asset-actions"><button class="asset-edit" data-edit="${a.id}">${c('edit')}</button><button class="asset-delete" data-delete="${a.id}">${c('delete')}</button></div></td></tr>`};
  const groupValue=g=>{const b=platformBalances[g.name];return b?.enabled?b.amount*(b.currency==='USD'?fx:1):platformTotals(assets.filter(a=>platformName(a)===g.name),valueKrw,cryptoTotalSource).value;};
  const groups=groupPlatformAssets(list);if(valueSort)groups.sort((a,b)=>(valueSort==='asc'?1:-1)*(groupValue(a)-groupValue(b)));
  $('assetRows').innerHTML=groups.length?groups.map((group,index)=>{
    const all=assets.filter(a=>platformName(a)===group.name),detailTotals=platformTotals(all,valueKrw,cryptoTotalSource),b=platformBalances[group.name],manual=b?.enabled===true;
    const auto=manual&&balanceMode(b)==='auto_cash',autoInfo=auto?autoBalanceInfo(group.name,b):null;
    const manualValue=manual?b.amount*(b.currency==='USD'?fx:1):0;
    const totals=manual?{value:manualValue,included:b.excluded_from_total?0:manualValue}:detailTotals;
    const usdTotals=manual?(b.currency==='USD'?{value:b.amount,included:b.excluded_from_total?0:b.amount}:null):platformUsdTotals(all,a=>prices[a.id]??(Number(a.manual_price)||0),cryptoTotalSource);
    const usdText=value=>` (USD ${usdDisplay(value)})`;
    const order=detailSort.get(group.name),metric=a=>order?.key==='quantity'?(a.asset_class==='cash'?null:Number(a.quantity)):order?.key==='currentPrice'?(a.asset_class==='cash'||priceErrors.has(a.id)?null:(prices[a.id]??null)*(a.currency==='USD'?fx:1)):priceErrors.has(a.id)?null:valueKrw(a);
    const sortedDetails=[...group.assets];if(order)sortedDetails.sort((a,b)=>{const x=metric(a),y=metric(b);return x==null?y==null?0:1:y==null?-1:(order.dir==='asc'?1:-1)*(x-y);});
    const heads=['asset','assetClass','quantity','currentPrice','valuation','weight','excludeTotal'];
    return `<section class="platform-card" data-platform-index="${index}"><header class="platform-head"><div><h4>${escapeHtml(group.name||c('unassigned'))} <span class="platform-weight">${platformWeights.get(group.name)??'—'}</span></h4><div class="platform-values"><label class="platform-currency">Currency <select aria-label="플랫폼 통화" data-platform-currency="${index}">${['USD','KRW'].map(cur=>`<option value="${cur}" ${cur===(b?.currency||(platformUsdTotals(all,a=>prices[a.id]??0)?'USD':'KRW'))?'selected':''}>${cur}</option>`).join('')}</select></label><span>${auto?'보유 평가액 (총잔액)':manual?(lang==='en'?'Manual balance':'수동 잔액'):c('platformValue')} <strong>${won.format(totals.value)}${usdTotals?usdText(usdTotals.value):''}</strong></span>${auto?`<span class="platform-cash-balance">잔액 · Cash(Stable) <strong>${autoInfo.error?'계산 보류':b.currency==='USD'?`USD ${usdDisplay(autoInfo.cash/fx)}`:`KRW ${Math.round(autoInfo.cash).toLocaleString('en-US')}`}</strong></span>`:''}${totals.included!==totals.value?`<span>${c('platformIncluded')} <strong>${won.format(totals.included)}${usdTotals?usdText(usdTotals.included):''}</strong></span>`:''}</div>${auto?(autoInfo.error?`<p class="platform-help">${escapeHtml(autoInfo.error)}</p>`:''):manual?`<p class="platform-help">${classLabel(b.asset_class)} · ${lang==='en'?'Detail sum (reference)':'하위 자산 합계 (참고용)'} ${won.format(detailTotals.value)}<br>${lang==='en'?'Manual balance replaces detail values, Stable amounts and exclusions. Matching coin-wallet details are not added again.':'아래 내역의 평가액·Stable·총액 제외 대신 수동 설정을 반영해. 같은 이름의 코인 포트폴리오도 중복 합산하지 않아.'}</p>`:''}<label class="platform-balance-toggle"><input type="checkbox" data-balance-toggle="${index}" ${manual?'checked':''}> ${lang==='en'?'Use manual balance':'수동 잔액 사용'}</label></div><div class="section-actions platform-actions"><button class="chip" data-balance-edit="${index}">${lang==='en'?'Edit balance':'잔액 수정'}</button><button class="chip" data-platform-rename="${index}">${c('renamePlatform')}</button><button class="chip platform-danger" data-platform-delete="${index}">${c('deletePlatform')}</button><button class="chip" data-platform-add="${index}">${c('addAsset')}</button></div></header><div class="table-wrap"><table><thead><tr>${heads.map(key=>`<th>${['valuation','currentPrice','quantity'].includes(key)?`<button class="table-sort" data-detail-sort="${index}" data-sort-key="${key}">${c(key)} ${order?.key===key?(order.dir==='asc'?'↑':'↓'):'↕'}</button>`:key==='weight'&&auto?'플랫폼 내 비중':c(key)}</th>`).join('')}<th></th></tr></thead><tbody>${auto?`<tr class="asset-row-cash auto-cash-row"><td><strong>Cash (Stable)</strong></td><td><span class="pill">Cash</span></td><td>—</td><td>—</td><td class="asset-value">${autoInfo.error?'계산 보류':won.format(autoInfo.cash)+(b.currency==='USD'?usdText(autoInfo.cash/fx):'')}</td><td class="asset-weight">${autoInfo.error?'—':`${(autoInfo.total?autoInfo.cash/autoInfo.total*100:0).toFixed(2)}%`}</td><td colspan="2">${autoInfo.error?escapeHtml(autoInfo.error):''}</td></tr>`:''}${sortedDetails.map(a=>row(a,auto,autoInfo)).join('')}</tbody></table></div></section>`;
  }).join(''):`<p class="empty-assets">${c('emptyAssets')}</p>`;
  formatNumberInputs($('assetRows'));
  document.querySelectorAll('[data-detail-sort]').forEach(button=>button.onclick=()=>{const name=groups[Number(button.dataset.detailSort)].name,key=button.dataset.sortKey,old=detailSort.get(name);detailSort.set(name,{key,dir:old?.key===key&&old.dir==='desc'?'asc':'desc'});renderAssets();});
  document.querySelectorAll('[data-balance-edit]').forEach(b=>b.onclick=()=>openPlatformBalance(groups[Number(b.dataset.balanceEdit)].name));
  document.querySelectorAll('[data-platform-currency]').forEach(input=>input.onchange=()=>{const name=groups[Number(input.dataset.platformCurrency)].name,currency=input.value;renderAssets();openPlatformBalance(name,undefined,currency);});
  document.querySelectorAll('[data-balance-toggle]').forEach(b=>b.onchange=()=>togglePlatformBalance(groups[Number(b.dataset.balanceToggle)].name,b));
  document.querySelectorAll('[data-platform-rename]').forEach(b=>b.onclick=()=>openPlatformAction(groups[Number(b.dataset.platformRename)].name,'rename'));
  document.querySelectorAll('[data-platform-delete]').forEach(b=>b.onclick=()=>openPlatformAction(groups[Number(b.dataset.platformDelete)].name,'delete'));
  document.querySelectorAll('[data-platform-add]').forEach(b=>b.onclick=()=>openAssetModal(null,groups[Number(b.dataset.platformAdd)].name));
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openAssetModal(assets.find(a=>String(a.id)===b.dataset.edit)));
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>deleteAsset(b.dataset.delete));
  document.querySelectorAll('[data-excluded]').forEach(input=>input.onchange=()=>saveTotalExclusion(input));
}
function openPlatformBalance(name,enable,currency){
 const all=assets.filter(a=>platformName(a)===name);if(!all.length)return;
 const b=platformBalances[name],classes=[...new Set(all.map(allocationClass))];
 balanceEditing={name,userId:session.user.id};
 $('platformBalanceTitle').textContent=`${name||c('unassigned')} · ${lang==='en'?'Edit balance':'잔액 수정'}`;
 $('balanceEnabled').checked=enable??b?.enabled??false;
 $('balanceMode').value='auto_cash';updateBalanceMode();
 $('balanceAmount').value=b?.amount??'';
 $('balanceCurrency').value=b?.currency??(platformUsdTotals(all,a=>prices[a.id]??0)?'USD':'KRW');
 if(currency){
  const previous=$('balanceCurrency').value;
  if((currency!==previous||!b)&&!fxValid){balanceEditing=null;status('snapshotStatus','환율을 확인한 뒤 통화를 변경해.',true);return;}
  const amount=b?b.amount*(previous==='USD'?fx:1):platformTotals(all,valueKrw,cryptoTotalSource).value;
  $('balanceAmount').value=currency===previous&&b?b.amount:Number((amount/(currency==='USD'?fx:1)).toFixed(currency==='USD'?2:0));
  $('balanceCurrency').value=currency;
 }
 $('balanceClass').innerHTML=`<option value="">${lang==='en'?'Select class':'대표 자산군 선택'}</option>`+['stock','crypto','commodity','cash'].map(k=>`<option value="${k}">${classLabel(k)}</option>`).join('');
 $('balanceClass').value=b?.asset_class??(classes.length===1?classes[0]:'');
 $('balanceExcluded').checked=b?.excluded_from_total??all.every(a=>a.excluded_from_total);
 status('platformBalanceStatus','');modal('platformBalanceModal',true);
}
function updateBalanceMode(){
 const auto=$('balanceMode').value==='auto_cash';$('balanceClass').closest('label').hidden=auto;
 $('balanceModeHelp').textContent=auto?'총잔액과 세부 투자자산의 차액은 선택한 통화의 Cash(Stable)로 자동 계산돼. 등록된 현금·테더도 세부 자산에 포함해 차감해.':'입력액 전체를 대표 자산군으로 반영해. 하위 자산의 분류·Stable·총액 제외 대신 이 설정을 사용해.';
}
async function persistPlatformBalance(name,b,userId){
 if(b.enabled&&balanceMode(b)==='auto_cash')autoCashBreakdown(balanceInputs(),name,b);
 const {error}=await db.rpc('set_platform_balance',{p_name:name,p_balance:b});if(error)throw error;
 if(session?.user.id!==userId)throw Error('로그인 계정이 변경되었습니다.');
 platformBalances={...platformBalances,[name]:b};render();await saveSnapshot();await loadSnapshots();
}
async function savePlatformBalance(){
 if(balanceSaving||!balanceEditing||session?.user.id!==balanceEditing.userId)return;
 const {name,userId}=balanceEditing;
 const raw=$('balanceAmount').value.trim(),b={enabled:$('balanceEnabled').checked,amount:inputNumber(raw),currency:$('balanceCurrency').value,mode:'auto_cash',asset_class:'cash',excluded_from_total:$('balanceExcluded').checked};
 if(!raw||!validBalance(b))return status('platformBalanceStatus',lang==='en'?'Enter a non-negative balance.':'0 이상의 총잔액을 입력해.',true);
 balanceSaving=true;const controls=[...$('platformBalanceModal').querySelectorAll('button,input,select')];controls.forEach(e=>e.disabled=true);
 try{await persistPlatformBalance(name,b,userId);modal('platformBalanceModal',false);balanceEditing=null;}
 catch(e){status('platformBalanceStatus',e.message,true);}
 finally{balanceSaving=false;controls.forEach(e=>e.disabled=false);}
}
async function togglePlatformBalance(name,input){
 const next=input.checked,b=platformBalances[name];input.checked=!next;
 if(balanceSaving)return;
 if(!b){openPlatformBalance(name,true);return;}
 balanceSaving=true;input.disabled=true;
 try{await persistPlatformBalance(name,{...b,enabled:next,mode:'auto_cash',asset_class:'cash'},session.user.id);}
 catch(e){openPlatformBalance(name,next);status('platformBalanceStatus',e.message,true);}
 finally{balanceSaving=false;input.disabled=false;}
}
function openPlatformAction(name,action){
 const members=assets.filter(a=>platformName(a)===name);if(!session||!members.length)return;
 platformAction={name,action,ids:members.map(a=>a.id),userId:session.user.id};
 $('platformActionTitle').textContent=`${name||c('unassigned')} · ${c(action==='rename'?'renamePlatform':'deletePlatform')}`;
 $('platformActionHelp').textContent=c(action==='rename'?'platformRenameHelp':'platformDeleteHelp')+(action==='rename'&&platformBalances[name]?' · 수동 잔액 설정과 같은 이름의 코인 지갑도 함께 이동합니다.':'');
 $('platformRenameField').hidden=action!=='rename';$('platformNewName').value=name;
 $('platformActionMembers').innerHTML=members.map(a=>`<li>${escapeHtml(a.asset_class==='cash'?c('cashAccount'):a.name)} <span>${a.asset_class==='cash'?cashBalanceCell(a):escapeHtml(num.format(a.quantity))}</span></li>`).join('');
 $('confirmPlatformAction').textContent=c(action==='rename'?'saveEdit':'platformDeleteConfirm');$('confirmPlatformAction').classList.toggle('platform-danger',action==='delete');
 status('platformActionStatus','');modal('platformActionModal',true);
 setTimeout(()=>$(action==='rename'?'platformNewName':'platformActionCancel').focus(),0);
}
async function savePlatformAction(){
 if(platformSaving||!platformAction)return;
 const {name,action,ids,userId}=platformAction;
 if(!session||session.user.id!==userId||!ids.length||ids.some(id=>!assets.some(a=>a.id===id&&platformName(a)===name)))return status('platformActionStatus',c('platformChanged'),true);
 const next=$('platformNewName').value.trim();
 if(action==='rename'){
  if(!next||next.length>40)return status('platformActionStatus',c('platformNameInvalid'),true);
  if(next===name){modal('platformActionModal',false);return;}
  if(assets.some(a=>!ids.includes(a.id)&&platformName(a)===next))return status('platformActionStatus',c('platformNameExists'),true);
 }
 platformSaving=true;const controls=[...$('platformActionModal').querySelectorAll('button,input')];controls.forEach(el=>el.disabled=true);
 status('platformActionStatus',c('processing'));
 try{
  const {error}=await db.rpc('manage_portfolio_platform',{p_name:name,p_new_name:next,p_delete:action==='delete',p_ids:ids});
  if(error)throw error;
  modal('platformActionModal',false);platformAction=null;await loadPortfolio();
 }catch(error){status('platformActionStatus',error.code==='23505'?c('duplicateNickname'):error.message,true);}
 finally{platformSaving=false;controls.forEach(el=>el.disabled=false);}
}
async function saveTotalExclusion(input){
  const asset=assets.find(item=>String(item.id)===input.dataset.excluded);if(!asset)return;
  const excluded=input.checked,previous=Boolean(asset.excluded_from_total);input.disabled=true;
  const {error}=await db.from('portfolio_assets').update({excluded_from_total:excluded}).eq('id',asset.id);
  if(error){input.checked=previous;input.disabled=false;input.title=error.message;return}
  asset.excluded_from_total=excluded;render();await saveSnapshot();
}
async function renderSearch(){
  const type=addAssetType,raw=$('assetQuery').value.trim(),q=raw.toLowerCase();selectedSearchAsset=null;$('selectedAsset').value='';
  if(!q){searchResults=[];$('assetResults').innerHTML='';return status('assetStatus',c('selectSearchResult'))}
  status('assetStatus',c('searching'));
  const local=CATALOG.filter(a=>`${a.symbol} ${a.name} ${a.aliases||''}`.toLowerCase().includes(q));
  const [coins,stocks]=await Promise.all([
    type!=='crypto'||raw.length<2?[]:fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(raw)}`).then(r=>r.ok?r.json():{coins:[]}).then(data=>(data.coins||[]).filter(c=>c.market_cap_rank).slice(0,8).map(c=>({symbol:String(c.symbol).toUpperCase(),name:c.name,asset_class:'crypto',quote_symbol:`CG:${c.id}`,currency:'USD',market:'CoinGecko'}))).catch(()=>[]),
    type!=='stock'?[]:db.functions.invoke('portfolio-market',{body:{action:'search',query:raw}}).then(({data,error})=>error?[]:(data?.results||[])).catch(()=>[])
  ]);
  if($('assetQuery').value.trim()!==raw||addAssetType!==type)return;
  const seen=new Set();searchResults=[...local,...coins,...stocks].filter(a=>a.asset_class===type).filter(a=>{const key=`${a.asset_class}:${a.symbol}`;if(seen.has(key))return false;seen.add(key);return true}).slice(0,14);
  $('assetResults').innerHTML=searchResults.map((a,index)=>`<button class="asset-result" data-index="${index}"><span><b>${escapeHtml(a.name)}</b><br><small>${escapeHtml(a.symbol)} · ${classLabel(a.asset_class)}</small></span><small>${escapeHtml(a.market||a.currency)}</small></button>`).join('');
  document.querySelectorAll('.asset-result').forEach(b=>b.onclick=()=>selectAsset(searchResults[Number(b.dataset.index)],b));
  status('assetStatus',searchResults.length?c('selectSearchResult'):c('noResults'),!searchResults.length);
}
let budgetQuote=null,budgetQuoteRequest=0;
function resetBudgetQuote(){budgetQuoteRequest++;budgetQuote=null;$('assetBudgetPanel').hidden=true;$('assetBudgetApply').disabled=true;}
function currentBudgetQuantity(){
  if(!budgetQuote||budgetQuote.asset!==selectedSearchAsset||Date.now()-budgetQuote.time>300000)return null;
  return budgetQuantity(inputNumber($('assetBudgetAmount').value),budgetQuote.price);
}
function renderBudgetEstimate(){
  const en=lang==='en',quantity=currentBudgetQuantity();
  $('assetBudgetApply').disabled=quantity==null;
  const unit=selectedSearchAsset?.asset_class==='stock'?(en?' shares':'주'):'';
  $('assetBudgetEstimate').textContent=quantity==null?(en?'Enter an amount with a current quote.':'현재가 확인 후 금액을 입력해 주세요.'):`${en?'Estimated':'예상'} ${quantity.toLocaleString(en?'en-US':'ko-KR',{maximumFractionDigits:8})}${unit}`;
}
async function loadBudgetQuote(){
  resetBudgetQuote();const asset=selectedSearchAsset;
  if(editingAssetId||!asset||asset.asset_class==='cash')return;
  const request=budgetQuoteRequest,en=lang==='en';$('assetBudgetPanel').hidden=false;
  $('assetBudgetLabel').textContent=`${en?'Planned purchase amount':'매수 예정 금액'} (${asset.currency})`;
  $('assetBudgetRefresh').textContent=en?'Refresh price':'현재가 새로고침';$('assetBudgetApply').textContent=en?'Apply quantity':'수량에 적용';
  $('assetBudgetNote').textContent=en?'Estimate excludes fees and slippage. No order is placed.':'수수료·슬리피지 제외 예상 수량 · 실제 매수 주문은 실행하지 않습니다.';
  $('assetBudgetQuote').textContent=en?'Loading price…':'현재가 조회 중…';renderBudgetEstimate();
  try{
    const price=await quote(asset);
    if(request!==budgetQuoteRequest||asset!==selectedSearchAsset)return;
    if(!Number.isFinite(price)||price<=0)throw Error('Invalid quote');
    budgetQuote={asset,price,time:Date.now()};
    $('assetBudgetQuote').textContent=`${en?'Price':'현재가'} ${asset.currency} ${price.toLocaleString(en?'en-US':'ko-KR',{maximumFractionDigits:8})} · ${new Date().toLocaleTimeString(en?'en-US':'ko-KR',{hour:'2-digit',minute:'2-digit'})} ${en?'checked':'조회'}`;
    renderBudgetEstimate();
  }catch{if(request!==budgetQuoteRequest)return;$('assetBudgetQuote').textContent=en?'Price unavailable. Refresh to retry.':'현재가를 불러오지 못했어요. 새로고침으로 다시 시도해 주세요.';renderBudgetEstimate();}
}
function toggleCashFields(isCash){document.querySelectorAll('.standard-quantity').forEach(element=>element.hidden=isCash);$('cashBalanceFields').hidden=!isCash}
function selectAsset(a,b){if(editingAssetId)$('assetClass').value=a.asset_class;selectedSearchAsset=a;$('selectedAsset').value=a.symbol;document.querySelectorAll('.asset-result').forEach(x=>x.classList.toggle('active',x===b));status('assetStatus',a.asset_class==='cash'?c('cashBalanceHelp'):`${a.name} ${c('selected')}`);toggleCashFields(a.asset_class==='cash');loadBudgetQuote()}
function chooseAssetType(){
  resetBudgetQuote();$('assetBudgetAmount').value='';
  clearTimeout(searchTimer);addAssetType=$('assetType').value;selectedSearchAsset=null;searchResults=[];$('assetQuery').value='';$('selectedAsset').value='';$('assetResults').innerHTML='';if(!editingAssetId)$('assetQuantity').value='';$('assetCashKrw').value='';$('assetCashUsd').value='';$('assetEntryFields').hidden=!addAssetType;
  const cash=addAssetType==='cash';$('assetQuery').hidden=cash;$('assetSearchLabel').hidden=cash;toggleCashFields(cash);if(cash)selectAsset(CATALOG.find(a=>a.asset_class==='cash'));else status('assetStatus',c('selectSearchResult'));
}
function resetAssetForm(){resetBudgetQuote();$('assetBudgetAmount').value='';addAssetType='';$('assetType').value='';$('assetTypeField').hidden=false;$('assetEntryFields').hidden=true;$('assetQuery').hidden=false;$('assetSearchLabel').hidden=false;clearTimeout(searchTimer);searchResults=[];selectedSearchAsset=null;editingAssetId=null;$('assetModalTitle').textContent=c('addAssetTitle');$('saveAsset').textContent=c('save');$('assetQuery').disabled=false;$('assetQuery').value='';$('selectedAsset').value='';$('assetPlatform').value='';$('assetNickname').value='';$('assetQuantity').value='';$('assetCashKrw').value='';$('assetCashUsd').value='';$('assetResults').innerHTML='';toggleCashFields(false);status('assetStatus',c('selectSearchResult'))}
function setupPlatformChoice(){
  const names=groupPlatformAssets(assets).map(g=>g.name).filter(Boolean),current=$('assetPlatform').value.trim(),en=lang==='en';
  if(current&&!names.includes(current))names.push(current);
  const choice=$('assetPlatformChoice'),input=$('assetPlatform');
  choice.setAttribute('aria-label',en?'Destination platform / account':'이동할 플랫폼 / 계좌');
  input.placeholder=en?'Enter new box name':'새 박스 이름을 입력해';input.setAttribute('aria-label',en?'New box name':'새 박스 이름');
  choice.innerHTML=`<option value="none">${en?'Unassigned':'미지정'}</option>`+names.map((name,i)=>`<option value="box:${i}">${escapeHtml(name)}</option>`).join('')+`<option value="new">${en?'+ Create new box':'+ 새 박스 만들기'}</option>`;
  choice.value=current?`box:${names.indexOf(current)}`:'none';input.hidden=true;
  choice.onchange=()=>{const fresh=choice.value==='new';input.hidden=!fresh;input.value=fresh||choice.value==='none'?'':names[Number(choice.value.slice(4))];if(fresh)input.focus();};
}
function openAssetModal(asset=null,platform=''){
  resetAssetForm();
  $('assetPlatform').value=platform;

  $('assetClassField').hidden=!asset;
  $('assetClass').innerHTML=Object.keys(CLASS_LABELS.ko).map(key=>`<option value="${key}">${classLabel(key)}</option>`).join('');
  if(asset){
    addAssetType=asset.asset_class;$('assetType').value=addAssetType;$('assetEntryFields').hidden=false;
    $('assetClass').value=allocationClass(asset);
    editingAssetId=asset.id;selectedSearchAsset={symbol:asset.symbol,name:asset.name,asset_class:asset.asset_class,quote_symbol:asset.quote_symbol,currency:asset.currency};
    $('assetModalTitle').textContent=c('editAssetTitle');$('saveAsset').textContent=c('saveEdit');$('assetQuery').value=`${asset.asset_class==='cash'?c('cashAccount'):asset.name} (${asset.asset_class==='cash'?c('mixedCash'):asset.symbol})`;$('assetQuery').disabled=false;$('selectedAsset').value=asset.symbol;$('assetPlatform').value=asset.nickname||'';$('assetNickname').value=asset.asset_label||'';$('assetQuantity').value=asset.quantity;
    const isCash=asset.asset_class==='cash';$('assetQuery').hidden=isCash;$('assetSearchLabel').hidden=isCash;toggleCashFields(isCash);if(isCash){const balances=cashBalances(asset);$('assetCashKrw').value=balances.krw||'';$('assetCashUsd').value=balances.usd||''}status('assetStatus',isCash?c('cashBalanceHelp'):c('editHelp'));
  }
  setupPlatformChoice();$('assetPlatformFields').hidden=Boolean(asset);
  modal('assetModal',true);setTimeout(()=>$(asset?(asset.asset_class==='cash'?'assetCashKrw':'assetQuantity'):'assetType').focus(),0);
}
async function saveAsset(){
  if(assetSaving||!session?.user?.id)return;
  const a=selectedSearchAsset,isCash=a?.asset_class==='cash',quantity=isCash?0:inputNumber($('assetQuantity').value),cashKrw=inputNumber($('assetCashKrw').value||0),cashUsd=inputNumber($('assetCashUsd').value||0);if(!a)return status('assetStatus',c('invalidAsset'),true);if(isCash&&(!Number.isFinite(cashKrw)||!Number.isFinite(cashUsd)||cashKrw<0||cashUsd<0))return status('assetStatus',c('invalidCashBalance'),true);if(!isCash&&(!$('assetQuantity').value.trim()||!Number.isFinite(quantity)||quantity<0||(!editingAssetId&&quantity===0)))return status('assetStatus',c('invalidAsset'),true);
  const original=assets.find(item=>item.id===editingAssetId);
  if(editingAssetId&&!original)return status('assetStatus',c('invalidAsset'),true);
  const identityChanged=Boolean(original&&(original.symbol!==a.symbol||original.asset_class!==a.asset_class||original.quote_symbol!==a.quote_symbol||original.currency!==a.currency));
  const manual=original&&!identityChanged?original.manual_price??null:isCash?1:null,nickname=original?original.nickname||'':$('assetPlatform').value.trim(),asset_label=$('assetNickname').value.trim().slice(0,80),cashPayload=isCash?{cash_amount_krw:cashKrw,cash_amount_usd:cashUsd}:identityChanged?{cash_amount_krw:0,cash_amount_usd:0}:{};
  if(!editingAssetId&&$('assetPlatformChoice').value==='new'&&!nickname)return status('assetStatus',lang==='en'?'Enter a new box name.':'새 박스 이름을 입력해.',true);
  let error;
  const duplicate=assets.some(item=>item.id!==editingAssetId&&item.symbol===a.symbol&&item.asset_class===a.asset_class&&platformName(item)===nickname);
  if(duplicate&&(!editingAssetId||identityChanged)&&!confirm(c('duplicateAssetConfirm')))return;
  assetSaving=true;$('saveAsset').disabled=true;
  try{
  if(editingAssetId)({error}=await db.from('portfolio_assets').update({symbol:a.symbol,name:a.name,asset_class:a.asset_class,quote_symbol:a.quote_symbol,currency:a.currency,nickname,asset_label,quantity,manual_price:manual,allocation_class:$('assetClass').value,...(identityChanged?{stable_amount_krw:0}:{}),...cashPayload}).eq('id',editingAssetId).eq('user_id',session.user.id));
  else{const payload={user_id:session.user.id,symbol:a.symbol,name:a.name,nickname,asset_label,asset_class:a.asset_class,quote_symbol:a.quote_symbol,currency:a.currency,quantity,manual_price:manual,...cashPayload};({error}=await db.from('portfolio_assets').insert(payload))}
  }catch(err){error=err}finally{assetSaving=false;$('saveAsset').disabled=false}
  if(error)return status('assetStatus',error.code==='23505'?c('duplicateNickname'):error.message,true);
  modal('assetModal',false);await loadPortfolio();
}
async function deleteAsset(id){if(!confirm(c('deleteConfirm')))return;await db.from('portfolio_assets').delete().eq('id',id);await loadPortfolio()}
async function renderCryptoSearch(){
  const raw=$('cryptoAssetQuery').value.trim(),q=raw.toLowerCase();selectedCryptoAsset=null;$('selectedCryptoAsset').value='';
  if(!q){cryptoSearchResults=[];$('cryptoAssetResults').innerHTML='';return status('cryptoEntryStatus',c('selectCoinResult'))}
  status('cryptoEntryStatus',c('searching'));
  const local=CATALOG.filter(a=>a.asset_class==='crypto'&&`${a.symbol} ${a.name} ${a.aliases||''}`.toLowerCase().includes(q));
  const coins=raw.length<2?[]:await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(raw)}`).then(r=>r.ok?r.json():{coins:[]}).then(data=>(data.coins||[]).filter(coin=>coin.market_cap_rank).slice(0,12).map(coin=>({symbol:String(coin.symbol).toUpperCase(),name:coin.name,asset_class:'crypto',quote_symbol:`CG:${coin.id}`,currency:'USD',market:'CoinGecko'}))).catch(()=>[]);
  if($('cryptoAssetQuery').value.trim()!==raw)return;
  const seen=new Set();cryptoSearchResults=[...local,...coins].filter(a=>{const key=`${a.symbol}:${a.quote_symbol}`;if(seen.has(key))return false;seen.add(key);return true}).slice(0,14);
  $('cryptoAssetResults').innerHTML=cryptoSearchResults.map((a,index)=>`<button class="asset-result crypto-asset-result" data-crypto-index="${index}"><span><b>${escapeHtml(a.name)}</b><br><small>${escapeHtml(a.symbol)} · ${classLabel('crypto')}</small></span><small>${escapeHtml(a.market||a.currency)}</small></button>`).join('');
  document.querySelectorAll('[data-crypto-index]').forEach(button=>button.onclick=()=>selectCryptoAsset(cryptoSearchResults[Number(button.dataset.cryptoIndex)],button));
  status('cryptoEntryStatus',cryptoSearchResults.length?c('selectCoinResult'):c('noResults'),!cryptoSearchResults.length);
}
function selectCryptoAsset(asset,button){selectedCryptoAsset=asset;$('selectedCryptoAsset').value=asset.symbol;document.querySelectorAll('[data-crypto-index]').forEach(item=>item.classList.toggle('active',item===button));status('cryptoEntryStatus',`${asset.name} ${c('selected')}`)}
function resetCryptoEntryForm(){clearTimeout(cryptoSearchTimer);cryptoSearchResults=[];selectedCryptoAsset=null;editingCryptoEntryId=null;$('cryptoEntryModalTitle').textContent=c('addCryptoTitle');$('saveCryptoEntry').textContent=c('save');$('cryptoLocation').value='';$('cryptoAssetQuery').disabled=false;$('cryptoAssetQuery').value='';$('selectedCryptoAsset').value='';$('cryptoQuantity').value='';$('cryptoAssetResults').innerHTML='';status('cryptoEntryStatus',c('selectCoinResult'))}
function openCryptoEntryModal(entry=null){
  resetCryptoEntryForm();
  if(entry){editingCryptoEntryId=entry.id;selectedCryptoAsset={symbol:entry.symbol,name:entry.name,asset_class:'crypto',quote_symbol:entry.quote_symbol,currency:entry.currency};$('cryptoEntryModalTitle').textContent=c('editCryptoTitle');$('saveCryptoEntry').textContent=c('saveEdit');$('cryptoLocation').value=entry.location;$('cryptoAssetQuery').value=`${entry.name} (${entry.symbol})`;$('cryptoAssetQuery').disabled=true;$('selectedCryptoAsset').value=entry.symbol;$('cryptoQuantity').value=entry.quantity;status('cryptoEntryStatus',c('cryptoEditHelp'))}
  modal('cryptoEntryModal',true);setTimeout(()=>$(entry?'cryptoQuantity':'cryptoLocation').focus(),0);
}
async function saveCryptoEntry(){
  const asset=selectedCryptoAsset,location=$('cryptoLocation').value.trim(),quantity=inputNumber($('cryptoQuantity').value);if(!asset||!location||!Number.isFinite(quantity)||quantity<=0)return status('cryptoEntryStatus',c('invalidCryptoEntry'),true);
  let error;if(editingCryptoEntryId)({error}=await db.from('crypto_portfolio_entries').update({location,quantity}).eq('id',editingCryptoEntryId));
  else{const payload={user_id:session.user.id,location,symbol:asset.symbol,name:asset.name,quote_symbol:asset.quote_symbol,currency:asset.currency,quantity};({error}=await db.from('crypto_portfolio_entries').insert(payload))}
  if(error)return status('cryptoEntryStatus',error.code==='23505'?c('duplicateCryptoEntry'):error.message,true);
  modal('cryptoEntryModal',false);await loadPortfolio();
}
async function deleteCryptoEntry(id){
  if(!confirm(c('deleteCryptoConfirm')))return;const {error}=await db.from('crypto_portfolio_entries').delete().eq('id',id);if(error){$('cryptoPortfolioMeta').textContent=error.message;return}
  const remaining=cryptoEntries.filter(entry=>String(entry.id)!==String(id));if(!remaining.length&&cryptoTotalSource==='details')await db.from('portfolio_settings').upsert({user_id:session.user.id,crypto_total_source:'assets'});
  await loadPortfolio();
}
async function saveSnapshot(){
 snapshotSaveError='';
 if(!session||(!assets.length&&!cryptoEntries.length))return;
 try{
  const effective=effectiveHoldings();
  if(!fxValid||effective.assets.some(a=>priceErrors.has(a.id))||effective.cryptoEntries.some(a=>cryptoPriceErrors.has(a.id)))throw Error('시세·환율 조회가 불완전해 저장하지 않았습니다.');
  const snapshot=await valuePortfolio({assets,cryptoEntries,cryptoTotalSource,platformBalances,fx,quote:a=>a.asset_class?prices[a.id]:cryptoPrices[a.id]});
  const {error}=await db.from('portfolio_snapshots').upsert({user_id:session.user.id,snapshot_date:snapshotDate(),...snapshot});
  if(error)throw Error('현재 자산 기록 저장에 실패했습니다.');
 }catch(error){snapshotSaveError=error.message;}
 await loadSnapshotStatus();
}
async function loadSnapshotStatus(){
 const el=$('snapshotStatus');if(!el||!session)return;
 const {data,error}=await db.from('portfolio_snapshot_runs').select('snapshot_date,status,finished_at,error').order('snapshot_date',{ascending:false}).limit(31);
 const lastSuccess=data?.find(r=>r.status==='success'),lastFailure=data?.find(r=>r.status==='failed'),latest=data?.[0];
 const delayed=latest&&['pending','running'].includes(latest.status)&&latest.snapshot_date<snapshotDate();
 const problem=snapshotSaveError||(error?'자동 저장 상태 조회 실패':delayed?'자동 저장 완료가 확인되지 않았습니다.':lastFailure?`${lastFailure.snapshot_date} 자동 저장 실패: ${lastFailure.error||'미완료'}`:'');
 el.textContent=`매일 23:40 자동 저장 (한국시간) · 실패 시 23:50 재시도 · ${lastSuccess?`최근 성공 ${lastSuccess.snapshot_date}`:'첫 자동 저장 대기'}${problem?' · '+problem:''}`;
 el.style.color=problem?'var(--bad)':'var(--muted)';el.setAttribute('role',problem?'alert':'status');
}

async function loadSnapshots(){await loadSnapshotStatus();const {data}=await db.from('portfolio_snapshots').select('*').order('snapshot_date');window.portfolioSnapshots=data||[];renderHistory(document.querySelector('#historyTabs .active')?.dataset.period||'day');renderMonthlyHistory()}
function renderHistory(period){
  let rows=[...(window.portfolioSnapshots||[])];if(period!=='day'){const keyed=new Map();rows.forEach(r=>{const d=new Date(r.snapshot_date+'T00:00:00');const key=period==='month'?r.snapshot_date.slice(0,7):`${d.getFullYear()}-${Math.ceil((((d-new Date(d.getFullYear(),0,1))/86400000)+new Date(d.getFullYear(),0,1).getDay()+1)/7)}`;keyed.set(key,r)});rows=[...keyed.values()]}
  const first=Number(rows[0]?.total_value_krw)||0,last=Number(rows.at(-1)?.total_value_krw)||0,change=first?(last/first-1)*100:0;$('historyChange').textContent=rows.length>1?`${change>0?'+':''}${change.toFixed(2)}% · ${rows.length}${c('observations')} · ${rows[0].snapshot_date} → ${rows.at(-1).snapshot_date}`:c('historyEmpty');
  historyChart?.destroy();historyChart=new Chart($('historyChart'),{type:'line',data:{labels:rows.map(r=>r.snapshot_date),datasets:[{data:rows.map(r=>Number(r.total_value_krw)),borderColor:'#23e7a5',borderWidth:2.5,backgroundColor:'rgba(35,231,165,.1)',fill:true,tension:.18,pointRadius:rows.length<=31?3:1.5,pointBackgroundColor:'#08130f',pointBorderColor:'#23e7a5',pointBorderWidth:2,pointHoverRadius:7,pointHitRadius:18,pointHoverBorderWidth:3}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'nearest',axis:'x',intersect:false},plugins:{legend:{display:false},tooltip:{displayColors:false,padding:12,callbacks:{title:items=>items[0]?.label||'',label:context=>`${c('totalAssets')}: ${formatPortfolioKrw(context.parsed.y,lang)}`,afterLabel:context=>{if(context.dataIndex===0)return'';const previous=Number(rows[context.dataIndex-1]?.total_value_krw)||0,current=Number(context.parsed.y)||0,delta=current-previous,rate=previous?delta/previous*100:0;return`${c('previousSnapshot')}: ${delta>=0?'+':''}${formatPortfolioKrw(delta,lang)} (${rate>=0?'+':''}${rate.toFixed(2)}%)`}}}},scales:{x:{ticks:{color:'#82958b',autoSkip:rows.length>18,maxRotation:0},grid:{display:false}},y:{grace:'8%',ticks:{color:'#82958b',callback:v=>formatPortfolioAxisKrw(v,lang),maxTicksLimit:7},grid:{color:'rgba(130,149,139,.12)'}}}}});
}
function renderMonthlyHistory(){
  const rows=buildMonthlyPortfolioHistory(window.portfolioSnapshots||[]),body=$('monthlyHistoryRows'),range=$('monthlyHistoryRange');
  if(!rows.length){body.innerHTML=`<tr><td class="empty-assets" colspan="5">${escapeHtml(c('historyEmpty'))}</td></tr>`;range.textContent='-';return}
  const monthFormatter=new Intl.DateTimeFormat(lang==='en'?'en-US':'ko-KR',{year:'numeric',month:'long',timeZone:'Asia/Seoul'}),dateFormatter=new Intl.DateTimeFormat(lang==='en'?'en-US':'ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}),formatDate=value=>dateFormatter.format(new Date(`${value}T00:00:00+09:00`));
  range.textContent=`${c('firstData')} ${rows[0].startDate} · ${rows.length}${c('monthsCount')}`;
  body.innerHTML=rows.map(row=>{const tone=row.changeValue>0?'change-positive':row.changeValue<0?'change-negative':'change-flat',sign=row.changeValue>0?'+':'';return`<tr><td><strong>${escapeHtml(monthFormatter.format(new Date(`${row.month}-01T00:00:00+09:00`)))}</strong><span class="history-date">${escapeHtml(formatDate(row.periodStart))} ~ ${escapeHtml(formatDate(row.periodEnd))}${row.inProgress?(lang==='en'?' · In progress':' · 진행 중'):''}</span><span class="history-date">${row.observations}${escapeHtml(c('observations'))}</span></td><td><span class="history-value">${escapeHtml(formatPortfolioKrw(row.startValue,lang))}</span><span class="history-date">${escapeHtml(formatDate(row.startDate))}</span></td><td><span class="history-value">${escapeHtml(formatPortfolioKrw(row.endValue,lang))}</span><span class="history-date">${escapeHtml(formatDate(row.endDate))}</span></td><td class="${tone}">${sign}${escapeHtml(formatPortfolioKrw(row.changeValue,lang))}</td><td class="${tone}">${row.changeRate==null?'-':`${row.changeRate>0?'+':''}${row.changeRate.toFixed(2)}%`}</td></tr>`}).join('');
}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
init();
