// Round down to the input precision so the estimate does not exceed the budget.
export function budgetQuantity(amount, price) {
  if(!Number.isFinite(amount)||amount<=0||!Number.isFinite(price)||price<=0)return null;
  const quantity=Math.floor(amount/price*1e8)/1e8;
  return Number.isFinite(quantity)&&quantity>0?quantity:null;
}
