import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceCostCents,normalizeRecipeIngredients,estimateProduction,averageProductionCost} from '../functions/production.mjs';
test('reference cost permits sub-cent ingredient quantities without rounding each gram',()=>{
 assert.equal(referenceCostCents(500,1000,650),325);
 assert.equal(referenceCostCents(1,1000,500),1);
 assert.equal(referenceCostCents(250,1000,500),125);
 assert.equal(referenceCostCents(20,1000,null),null);
 assert.throws(()=>referenceCostCents(20,0,100));
});
test('duplicate recipe ingredients aggregate and fractional units rejected',()=>{
 assert.deepEqual(normalizeRecipeIngredients([{insumoId:'a',quantidade:20},{insumoId:'a',quantidade:30}]),[{insumoId:'a',quantidade:50}]);
 assert.throws(()=>normalizeRecipeIngredients([{insumoId:'a',quantidade:.5}]));
});
test('batch estimate uses actual yield and flags insufficient stock',()=>{
 const plan=estimateProduction({rendimento:10,ingredientes:[{insumoId:'a',quantidade:500}],custoAdicionalCentavos:50},[{id:'a',nome:'farinha',unidade:'g',estoque:800,quantidadeReferencia:1000,custoReferenciaCentavos:500,status:'ativo'}],2,18);
 assert.equal(plan.custoTotalCentavos,600);assert.equal(plan.custoUnitarioCentavos,33);assert.equal(plan.perdaUnidades,2);
 assert.deepEqual(plan.faltas,[{nome:'farinha',unidade:'g',quantidade:200}]);
});
test('average cost becomes unknown when prior or new stock is unpriced',()=>{
 assert.equal(averageProductionCost(10,100,38,1100),44);
 assert.equal(averageProductionCost(0,null,10,123),12);
 assert.equal(averageProductionCost(5,null,10,123),null);
 assert.equal(averageProductionCost(10,100,10,null),null);
 assert.equal(averageProductionCost(10,100,0,500),100);
});
