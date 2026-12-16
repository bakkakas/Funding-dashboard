import {sessionMinute} from './market-session.js?v=1';

export const investorKeys=['foreign','individual','institution','otherCorporation'];

// Missing observations must stay missing, not become a misleading partial sum.
export function visibleInvestorTotal(row,visibleKeys=investorKeys){
 const keys=investorKeys.filter(key=>visibleKeys.includes(key));
 if(!keys.length)return null;
 const values=keys.map(key=>row?.[key]);
 return values.every(Number.isFinite)?values.reduce((sum,value)=>sum+value,0):null;
}

export function intradayPoints(rows,key,visibleKeys=investorKeys,{start=540,end=930}={}){
 return rows.map(row=>({
  x:sessionMinute(row.time),
  y:key==='total'?visibleInvestorTotal(row,visibleKeys):(Number.isFinite(row[key])?row[key]:null),
 })).filter(point=>point.x!==null&&point.x>=start&&point.x<=end).sort((a,b)=>a.x-b.x);
}
