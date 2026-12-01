import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetQuantity} from '../js/budget-quantity.js';
test('budget converts to shares and rounds down without exceeding budget',()=>{
 assert.equal(budgetQuantity(10000,100),100);
 assert.equal(budgetQuantity(123.45,100),1.2345);
 assert.equal(budgetQuantity(100,3),33.33333333);
 assert.ok(budgetQuantity(100,3)*3<=100);
});
test('invalid budgets and quotes cannot produce quantities',()=>{
 for(const value of [0,-1,NaN,Infinity]){assert.equal(budgetQuantity(value,100),null);assert.equal(budgetQuantity(100,value),null);}
 assert.equal(budgetQuantity(1e-12,100),null);
});
