import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeItems,totalItems,stockChanges,nextStock,salesSummary,periodBounds} from '../src/domain.mjs';
const item=(id,q,preco=2.15)=>({produtoId:id,nome:id,quantidade:q,preco});
const order=(status,itens)=>({status,itens});
test('totals rounded to cents and duplicate items aggregated',()=>{
 assert.equal(totalItems([item('a',2,.1),item('b',1,.2)]),.4);
 assert.deepEqual(normalizeItems([item('a',2),item('a',3)]),[item('a',5)]);
 assert.throws(()=>normalizeItems([item('a',1,1),item('a',1,2)]));
});
test('pending and in progress do not decrement stock',()=>{
 assert.deepEqual(stockChanges(null,order('pendente',[item('a',2)])),[]);
 assert.deepEqual(stockChanges(order('pendente',[item('a',2)]),order('andamento',[item('a',2)])),[]);
});
test('complete, edit, cancel and product swap use deltas',()=>{
 const old=order('concluido',[item('a',2),item('b',1)]);
 assert.deepEqual(stockChanges(null,old),[['a',2],['b',1]]);
 assert.deepEqual(stockChanges(old,order('concluido',[item('a',3),item('c',4)])),[['a',1],['b',-1],['c',4]]);
 assert.deepEqual(stockChanges(old,order('cancelado',old.itens)),[['a',-2],['b',-1]]);
 assert.deepEqual(stockChanges(old,old),[]);
 assert.deepEqual(stockChanges(order('cancelado',old.itens),old),[['a',2],['b',1]]);
});
test('invalid stock, quantities and prices rejected',()=>{
 assert.equal(nextStock(5,2),3);assert.equal(nextStock(3,-2),5);
 for(const q of [-1,0,1.5,Infinity])assert.throws(()=>normalizeItems([item('a',q)]));
 assert.throws(()=>normalizeItems([item('x/y',1)]));
 assert.throws(()=>normalizeItems([item('a',1,-1)]));
 assert.throws(()=>nextStock(1,2));assert.throws(()=>nextStock(null,1));assert.throws(()=>nextStock(2.5,1));
});
test('financial periods use completion date, omit cancellations and future dates',()=>{
 const now=new Date(2026,11,20,12);
 const rows=[
 {status:'concluido',total:10,criadoEm:new Date(2026,10,19),concluidoEm:new Date(2026,11,20)},
 {status:'concluido',total:20,criadoEm:new Date(2026,11,16)},
 {status:'cancelado',total:100,criadoEm:new Date(2026,11,20)},
 {status:'concluido',total:70,criadoEm:new Date(2026,11,21)}];
 assert.deepEqual(salesSummary(rows,'today',now),{revenue:10,count:1,average:10});
 assert.deepEqual(salesSummary(rows,'7',now),{revenue:30,count:2,average:15});
 assert.equal(periodBounds('90',now)[0].getDate(),22);
});
test('gross margin does not invent missing historic costs',async()=>{
 const {costSummary}=await import('../functions/domain.mjs');
 const o={status:'concluido',total:10,itens:[{quantidade:2,custoUnitario:2.5}]};
 assert.equal(costSummary([o]).margemBruta,5);
 assert.equal(costSummary([o,{status:'concluido',total:8,itens:[{quantidade:1,custoUnitario:null}]}]).margemBruta,null);
});
