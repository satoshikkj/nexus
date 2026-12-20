import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {executeOperation,canonical,validatePayments} from '../functions/operations.mjs';
const base='empresas/loja',user='dono';
function fixture(){
 const records=new Map([[base,{proprietarioId:user,nome:'Padaria'}],[base+'/produtos/p1',{nome:'Pão',preco:2.5,custo:1,estoque:10,status:'ativo',estoqueMinimo:1}],[base+'/produtos/p2',{nome:'Café',preco:5,custo:2,estoque:4,status:'ativo'}],[base+'/clientes/c1',{nome:'Cliente'}]]);
 let sequence=0;
 const read=(col,key)=>records.get(base+'/'+col+'/'+key);
 const run=async(action,payload,options={})=>{
   const request={empresaId:options.company||'loja',operationId:options.id||('operation_'+String(++sequence).padStart(12,'0')),action,payload};
   const draft=new Map(structuredClone([...records]));let writing=false;
   const tx={get:async path=>{assert.equal(writing,false,'read after write');return structuredClone(draft.get(path)||null);},set:(path,data)=>{writing=true;draft.set(path,structuredClone(data));},update:(path,data)=>{writing=true;assert.ok(draft.has(path),'update on missing document');draft.set(path,{...draft.get(path),...structuredClone(data)});}};
   const result=await executeOperation(tx,request,{uid:options.uid??user,fingerprint:createHash('sha256').update(canonical(request)).digest('hex'),now:new Date('2026-12-20T12:00:00Z')});
   records.clear();for(const [k,v] of draft)records.set(k,v);return result;
 };
 return {records,read,run};
}
const item=(produtoId,quantidade,preco)=>({produtoId,quantidade,preco,nome:'ignored from client'});
const order=(itens,status='concluido')=>({id:null,clienteId:'c1',itens,status,observacoes:''});
test('payment validation, split and change',()=>{
 assert.deepEqual(validatePayments([{metodo:'dinheiro',valor:8},{metodo:'pix',valor:2}],1000,10),{formas:[{metodo:'dinheiro',valorCentavos:800},{metodo:'pix',valorCentavos:200}],confirmacao:'manual',dinheiroEntregueCentavos:1000,trocoCentavos:200});
 assert.throws(()=>validatePayments([{metodo:'pix',valor:9}],1000));
 assert.throws(()=>validatePayments([{metodo:'dinheiro',valor:10}],1000,9));
 assert.throws(()=>validatePayments([{metodo:'pix',valor:5},{metodo:'pix',valor:5}],1000));
});
test('owner isolation and authoritative price / name',async()=>{
 const f=fixture(),payload=order([item('p1',2,2.5)]);
 await assert.rejects(f.run('saveOrder',payload,{uid:'intruso'}),/Acesso/);
 await assert.rejects(f.run('saveOrder',order([item('p1',2,.01)])),/Preço alterado/);
 const r=await f.run('saveOrder',payload);
 const o=f.read('pedidos',r.id);assert.equal(o.clienteNome,'Cliente');assert.equal(o.itens[0].nome,'Pão');assert.equal(o.total,5);assert.equal(o.itens[0].custoUnitario,1);
 assert.equal(f.read('produtos','p1').estoque,8);
});
test('pending, complete, cancel: stock and movement audit',async()=>{
 const f=fixture(),payload=order([item('p1',2,2.5),item('p2',1,5)],'pendente');
 const pending=await f.run('saveOrder',payload);assert.equal(f.read('produtos','p1').estoque,10);
 await f.run('saveOrder',{...payload,id:pending.id,status:'concluido'});
 assert.equal(f.read('produtos','p1').estoque,8);assert.equal(f.read('produtos','p2').estoque,3);
 await f.run('cancelOrder',{id:pending.id,motivo:'Devolvido',estornoConfirmado:false});
 assert.equal(f.read('produtos','p1').estoque,10);assert.equal(f.read('produtos','p2').estoque,4);
 assert.equal(f.read('pedidos',pending.id).status,'cancelado');
 assert.equal([...f.records.keys()].filter(k=>k.includes('/movimentosEstoque/')).length,4);
 await assert.rejects(f.run('cancelOrder',{id:pending.id,motivo:'duplicado'}),/já cancelado/);
});
test('idempotency and atomic rejection of unavailable stock',async()=>{
 const f=fixture(),request=order([item('p1',2,2.5)]),id='stable_operation_123456';
 const first=await f.run('saveOrder',request,{id});const replay=await f.run('saveOrder',request,{id});
 assert.deepEqual(replay,first);assert.equal(f.read('produtos','p1').estoque,8);
 await assert.rejects(f.run('saveOrder',order([item('p1',3,2.5)]),{id}),/já foi usada/);
 const before=structuredClone([...f.records]);
 await assert.rejects(f.run('saveOrder',order([item('p1',1,2.5),item('p2',5,5)])),/Estoque insuficiente/);
 assert.deepEqual([...f.records],before);
});
test('legacy concluded orders cannot inflate stock',async()=>{
 const f=fixture();f.records.set(base+'/pedidos/old',{status:'concluido',itens:[item('p1',2,2.5)],total:5});
 await assert.rejects(f.run('cancelOrder',{id:'old',motivo:'Devolução'}),/Reconcilie/);
 assert.equal(f.read('produtos','p1').estoque,10);
});
test('inventory adjustment rejects stale physical count and keeps history',async()=>{
 const f=fixture();await f.run('adjustStock',{produtoId:'p1',tipo:'entrada',quantidade:5,motivo:'Compra',expectedStock:10});
 assert.equal(f.read('produtos','p1').estoque,15);
 await assert.rejects(f.run('adjustStock',{produtoId:'p1',tipo:'inventario',quantidade:9,motivo:'Contagem',expectedStock:10}),/mudou/);
 await f.run('adjustStock',{produtoId:'p1',tipo:'perda',quantidade:2,motivo:'Desperdício',expectedStock:15});
 assert.equal(f.read('produtos','p1').estoque,13);
 await assert.rejects(f.run('adjustStock',{produtoId:'p1',tipo:'saida',quantidade:100,motivo:'Saída',expectedStock:13}),/Quantidade/);
});
test('product edit preserves concurrent stock unless explicitly adjusted',async()=>{
 const f=fixture();await f.run('adjustStock',{produtoId:'p1',tipo:'entrada',quantidade:1,motivo:'Compra'});
 const p={id:'p1',nome:'Pão artesanal',preco:3,estoque:10,expectedStock:10,estoqueMinimo:1,custo:1,status:'ativo',sku:'',codigoBarras:'',categoria:'',descricao:''};
 await f.run('saveProduct',p);assert.equal(f.read('produtos','p1').estoque,11);
 await assert.rejects(f.run('saveProduct',{...p,estoque:8}),/mudou/);
});
test('cash session, split sale, change, refund, withdraw and close',async()=>{
 const f=fixture(),pos={...order([item('p1',4,2.5)]),origem:'pos',clienteId:'',confirmacao:true,pagamentos:[{metodo:'dinheiro',valor:6},{metodo:'pix',valor:4}],dinheiroEntregue:10};
 await assert.rejects(f.run('saveOrder',pos),/Abra o caixa/);
 await f.run('openCash',{valor:20});await assert.rejects(f.run('openCash',{valor:5}),/Já existe/);
 const sale=await f.run('saveOrder',pos);assert.equal(f.read('caixas','atual').saldoEsperadoCentavos,2600);assert.equal(f.read('pedidos',sale.id).pagamento.trocoCentavos,400);
 await assert.rejects(f.run('cancelOrder',{id:sale.id,motivo:'Devolução',estornoConfirmado:false}),/estorno/);
 await f.run('cancelOrder',{id:sale.id,motivo:'Devolução',estornoConfirmado:true});
 assert.equal(f.read('caixas','atual').saldoEsperadoCentavos,2000);assert.equal(f.read('produtos','p1').estoque,10);
 await f.run('cashMove',{tipo:'sangria',valor:5,motivo:'Retirada'});
 await assert.rejects(f.run('cashMove',{tipo:'sangria',valor:50,motivo:'Retirada'}),/insuficiente/);
 const close=await f.run('closeCash',{valor:14});assert.equal(close.diferencaCentavos,-100);assert.equal(f.read('caixas','atual').status,'fechado');
});
test('manual financial accounts prevent duplicate settlement and preserve expenses',async()=>{
 const f=fixture(),account=await f.run('createAccount',{tipo:'pagar',descricao:'Farinha',contraparte:'Fornecedor',valor:30,vencimento:'2026-12-25'});
 await f.run('settleAccount',{id:account.id,data:'2026-12-20'});assert.equal(f.read('contas',account.id).status,'liquidada');
 await assert.rejects(f.run('settleAccount',{id:account.id,data:'2026-12-20'}),/encerrada/);
 await assert.rejects(f.run('createAccount',{tipo:'pagar',descricao:'x',valor:1,vencimento:'2026-02-30'}),/Data inválida/);
 const expense=await f.run('createExpense',{descricao:'Energia',categoria:'Fixa',valor:10,data:'2026-12-20'});
 await f.run('voidExpense',{id:expense.id});assert.equal(f.read('despesas',expense.id).cancelada,true);
});
test('legacy reconciliation requires explicit confirmation and does not move stock',async()=>{
 const f=fixture();f.records.set(base+'/pedidos/old',{status:'concluido',itens:[item('p1',2,2.5)],total:5});
 await assert.rejects(f.run('reconcileLegacyOrder',{id:'old',motivo:'Conferi o estoque',confirmado:false}),/Confirme/);
 await f.run('reconcileLegacyOrder',{id:'old',motivo:'Conferi saída física',confirmado:true});
 assert.equal(f.read('produtos','p1').estoque,10);
 assert.equal(f.read('pedidos','old').baixaEstoque,true);
 await f.run('cancelOrder',{id:'old',motivo:'Devolvido'});
 assert.equal(f.read('produtos','p1').estoque,12);
});

async function bakeryFixture(){
 const f=fixture();
 const flour=await f.run('saveIngredient',{id:null,nome:'Farinha',unidade:'g',estoqueInicial:10000,estoqueMinimo:1000,quantidadeReferencia:1000,custoReferencia:6.5,fornecedor:'Mercado',status:'ativo'});
 const milk=await f.run('saveIngredient',{id:null,nome:'Leite',unidade:'ml',estoqueInicial:5000,estoqueMinimo:500,quantidadeReferencia:1000,custoReferencia:5,fornecedor:'',status:'ativo'});
 const recipe=await f.run('saveRecipe',{id:null,produtoId:'p1',nome:'Pão de leite',rendimento:20,ingredientes:[{insumoId:flour.id,quantidade:500},{insumoId:milk.id,quantidade:250}],custoAdicional:1,instrucoes:'Misturar e assar',status:'ativo'});
 return {f,flour:flour.id,milk:milk.id,recipe:recipe.id};
}
test('production deducts ingredients and increases finished goods atomically with cost snapshot',async()=>{
 const {f,flour,milk,recipe}=await bakeryFixture();
 const result=await f.run('recordProduction',{receitaId:recipe,expectedRevision:1,lotes:2,rendimentoReal:38,expectedCostCentavos:1100,confirmado:true,lote:'P001',validade:'2026-12-22',observacoes:'2 unidades perdidas'},{id:'production_stable_12345'});
 assert.equal(f.read('insumos',flour).estoque,9000);assert.equal(f.read('insumos',milk).estoque,4500);assert.equal(f.read('produtos','p1').estoque,48);
 const batch=f.read('producoes',result.id);assert.equal(batch.rendimentoEsperado,40);assert.equal(batch.perdaUnidades,2);assert.equal(batch.custoTotalCentavos,1100);assert.equal(batch.custoUnitarioCentavos,29);
 assert.equal(f.read('produtos','p1').custo,.44); // (10 x 1.00 + 11.00) / 48
 assert.equal([...f.records.keys()].filter(k=>k.startsWith(base+'/movimentosInsumos/production_stable')).length,2);
 assert.equal([...f.records.keys()].filter(k=>k.startsWith(base+'/movimentosEstoque/production_stable')).length,1);
 const retry=await f.run('recordProduction',{receitaId:recipe,expectedRevision:1,lotes:2,rendimentoReal:38,expectedCostCentavos:1100,confirmado:true,lote:'P001',validade:'2026-12-22',observacoes:'2 unidades perdidas'},{id:'production_stable_12345'});
 assert.deepEqual(result,retry);assert.equal(f.read('produtos','p1').estoque,48);
});
test('production rejects insufficient inputs, stale estimate and unauthorized company without writes',async()=>{
 const {f,recipe}=await bakeryFixture();
 const payload={receitaId:recipe,expectedRevision:1,lotes:21,rendimentoReal:400,expectedCostCentavos:11550,confirmado:true,lote:'',validade:null,observacoes:''};
 const snapshot=structuredClone([...f.records]);
 await assert.rejects(f.run('recordProduction',payload),/insuficiente/);assert.deepEqual([...f.records],snapshot);
 await assert.rejects(f.run('recordProduction',{...payload,lotes:1,rendimentoReal:20,expectedCostCentavos:1}),/custo de referência mudou/);
 await assert.rejects(f.run('recordProduction',{...payload,expectedRevision:2}),/ficha mudou/);
 await assert.rejects(f.run('recordProduction',payload,{uid:'outro'}),/Acesso/);assert.deepEqual([...f.records],snapshot);
});
test('missing ingredient cost is explicit, no fabricated cost/margin',async()=>{
 const {f,milk,recipe}=await bakeryFixture();
 await f.run('saveIngredient',{id:milk,nome:'Leite',unidade:'ml',estoqueInicial:0,estoqueMinimo:500,quantidadeReferencia:1000,custoReferencia:null,fornecedor:'',status:'ativo'});
 const result=await f.run('recordProduction',{receitaId:recipe,expectedRevision:1,lotes:1,rendimentoReal:20,expectedCostCentavos:null,confirmado:true,observacoes:'Custo de leite pendente'});
 assert.equal(result.custoTotalCentavos,null);assert.equal(f.read('producoes',result.id).insumosSemCusto,1);assert.equal(f.read('produtos','p1').custo,null);
});
test('ingredient unit is immutable and physical count checks concurrency',async()=>{
 const {f,flour}=await bakeryFixture();
 const data={id:flour,nome:'Farinha',unidade:'ml',estoqueInicial:0,estoqueMinimo:1000,quantidadeReferencia:1000,custoReferencia:6.5,fornecedor:'',status:'ativo'};
 await assert.rejects(f.run('saveIngredient',data),/unidade/);
 await f.run('adjustIngredient',{insumoId:flour,tipo:'entrada',quantidade:1000,motivo:'Compra',expectedStock:10000});
 await assert.rejects(f.run('adjustIngredient',{insumoId:flour,tipo:'inventario',quantidade:10000,motivo:'Contagem',expectedStock:10000}),/mudou/);
 assert.equal(f.read('insumos',flour).estoque,11000);
});
test('a failed batch records actual zero yield without generating stock',async()=>{
 const {f,flour,recipe}=await bakeryFixture();
 const payload={receitaId:recipe,expectedRevision:1,lotes:1,rendimentoReal:0,expectedCostCentavos:550,confirmado:true,observacoes:''};
 await assert.rejects(f.run('recordProduction',payload),/perda integral/);
 const r=await f.run('recordProduction',{...payload,observacoes:'Massa descartada'});
 assert.equal(f.read('insumos',flour).estoque,9500);assert.equal(f.read('produtos','p1').estoque,10);assert.equal(f.read('producoes',r.id).custoUnitarioCentavos,null);assert.equal(f.read('producoes',r.id).perdaUnidades,20);
});
