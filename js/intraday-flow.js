import {sessionMinute} from './market-session.js?v=1';

export const investorKeys=['foreign','individual','institution','otherCorporation'];

// Missing observations must stay missing, not become a misleading partial sum.
export function fourInvestorTotal(row){
 const values=investorKeys.map(key=>row?.[key]);
 return values.every(Number.isFinite)?values.reduce((sum,value)=>sum+value,0):null;
}

export function intradayPoints(rows,key){
 return rows.map(row=>({
  x:sessionMinute(row.time),
  y:key==='total'?fourInvestorTotal(row):(Number.isFinite(row[key])?row[key]:null),
 })).filter(point=>point.x!==null&&point.x>=540&&point.x<=930).sort((a,b)=>a.x-b.x);
}
