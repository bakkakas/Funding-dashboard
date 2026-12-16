import {sessionMinute} from './market-session.js?v=1';

export function validDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(`${value}T00:00:00Z`);
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

// Confirmed shifted KRX session (2027 CSAT). Do not infer hours from late snapshots.
export function intradaySession(date){
 return date==='2026-11-19'?{start:600,end:990}:{start:540,end:930};
}

export function sessionRows(rows,date){
 const {start,end}=intradaySession(date);
 return (Array.isArray(rows)?rows:[]).filter(row=>{
  const minute=sessionMinute(row?.time);
  return row?.date===date&&minute!==null&&minute>=start&&minute<=end;
 }).sort((a,b)=>a.time.localeCompare(b.time));
}

export function availableDates(live,index,market){
 const dates=new Set((index?.dates||[]).filter(row=>validDate(row.date)&&row.markets?.[market]>0).map(row=>row.date));
 for(const row of live?.marketIntraday?.[market]||[]){
  if(validDate(row.date)&&sessionRows([row],row.date).length)dates.add(row.date);
 }
 return [...dates].sort();
}

// Cache only validated date-specific responses, and coalesce concurrent requests.
// Display selection lives outside the loader, so late responses cannot select a date.
export class IntradayArchive{
 constructor(read){this.read=read;this.cache=new Map();this.pending=new Map();}
 load(date){
  if(!validDate(date))return Promise.reject(Error('Invalid archive date'));
  if(this.cache.has(date))return Promise.resolve(this.cache.get(date));
  if(this.pending.has(date))return this.pending.get(date);
  const request=this.read(`./data/market-intraday/${date}.json`).then(data=>{
   if(data?.schemaVersion!==1||data.date!==date||data.marketFlowBasis!=='KRX'||data.marketFlowUnit!=='KRW 100M')throw Error('Invalid archive');
   for(const market of ['KOSPI','KOSDAQ']){
    if(!Array.isArray(data.marketIntraday?.[market])||data.marketIntraday[market].some(row=>row.date!==date))throw Error('Archive date mismatch');
   }
   this.cache.set(date,data);return data;
  }).finally(()=>this.pending.delete(date));
  this.pending.set(date,request);return request;
 }
}
