// Motor compartilhado. O adaptador servidor usa o UID verificado pelo Firebase Auth.
// Nenhuma função lê ou escreve fora da empresa vinculada ao proprietário.
import {cents,normalizeItems,totalItems,nextStock} from './domain.mjs';
export class BusinessError extends Error { constructor(message, code='failed-precondition'){super(message);this.code=code;} }
const fail=(message,code)=>{throw new BusinessError(message,code);};
const id=(v)=>{if(typeof v!=='string'||!v||v.length>100||!/^[A-Za-z0-9_-]+$/.test(v))fail('Identificador inválido.','invalid-argument');return v;};
const text=(v,max=200,required=false)=>{if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))fail('Texto inválido.','invalid-argument');return v.trim();};
function quantity(v){if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>1000000000)fail('Quantidade inválida.','invalid-argument');return v;}
function amount(v,positive=false){if(typeof v!=='number'||!Number.isFinite(v)||v<0||Math.abs(v*100-Math.round(v*100))>0.00001||v>1000000000||(positive&&v===0))fail('Valor monetário inválido.','invalid-argument');return cents(v);}
function validDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail('Data inválida.','invalid-argument');const parsed=new Date(v+'T00:00:00Z');if(Number.isNaN(+parsed)||parsed.toISOString().slice(0,10)!==v)fail('Data inválida.','invalid-argument');return v;}
export const paymentMethods=['dinheiro','pix','cartao'];
export function validatePayments(rows,total, tendered=null){
  if(!Array.isArray(rows)||!rows.length||rows.length>3)fail('Informe os pagamentos.','invalid-argument');
  const methods=new Set();
  const result=rows.map(r=>{if(!r||!paymentMethods.includes(r.metodo)||methods.has(r.metodo))fail('Forma de pagamento inválida ou repetida.','invalid-argument');methods.add(r.metodo);return {metodo:r.metodo,valorCentavos:amount(r.valor,true)};});
  if(result.reduce((s,p)=>s+p.valorCentavos,0)!==total)fail('A soma dos pagamentos deve ser igual ao total da venda.','invalid-argument');
  const cash=result.find(p=>p.metodo==='dinheiro')?.valorCentavos||0;
  const received=tendered==null?cash:amount(tendered);
  if(received<cash||(!cash&&received))fail('O dinheiro entregue deve cobrir a parte em dinheiro.','invalid-argument');
  return {formas:result,confirmacao:'manual',dinheiroEntregueCentavos:received,trocoCentavos:received-cash};
}
export function canonical(value){
 if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'){if(typeof value==='number'&&!Number.isFinite(value))fail('Número inválido.','invalid-argument');return JSON.stringify(value);}
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 fail('Dados inválidos.','invalid-argument');
}
export async function executeOperation(tx,request,ctx){
 const company=id(request.empresaId), op=id(request.operationId), action=request.action;
 if(op.length<16||typeof action!=='string'||!request.payload||typeof request.payload!=='object'||Array.isArray(request.payload))fail('Operação inválida.','invalid-argument');
 if(!ctx.uid)fail('Faça login.','unauthenticated');
 const root='empresas/'+company, path=(col,key)=>root+'/'+col+'/'+id(key);
 const owner=await tx.get(root);
 if(!owner||owner.proprietarioId!==ctx.uid)fail('Acesso à empresa negado.','permission-denied');
 const opPath=path('operacoes',op), prior=await tx.get(opPath);
 if(prior){if(prior.uid!==ctx.uid||prior.fingerprint!==ctx.fingerprint)fail('Esta operação já foi usada. Atualize a página e confira os registros.','already-exists');return prior.result;}
 const p=request.payload, now=ctx.now, writes=[];
 const set=(where,data)=>writes.push(['set',where,data]), update=(where,data)=>writes.push(['update',where,data]);
 const get=(col,key)=>tx.get(path(col,key));
 const audit=(col,key,data)=>set(path(col,key),{...data,operacaoId:op,uid:ctx.uid,criadoEm:now});
 const stockMovement=(productId,product,before,after,kind,reason,orderId=null,index=0)=>{
   if(before===after)return;
   update(path('produtos',productId),{estoque:after,atualizadoEm:now});
   audit('movimentosEstoque',op+'_'+index,{produtoId:productId,produtoNome:product.nome,antes:before,depois:after,quantidade:after-before,tipo:kind,motivo:reason,pedidoId:orderId});
 };
 const cashMove=(session,delta,kind,reason,orderId=null)=>{
   if(!session||session.status!=='aberto')fail('Abra um caixa antes de registrar a operação.');
   const saldo=session.saldoEsperadoCentavos+delta;
   if(!Number.isSafeInteger(saldo)||saldo<0)fail('Saldo de dinheiro insuficiente no caixa.');
   update(path('caixas','atual'),{saldoEsperadoCentavos:saldo,atualizadoEm:now});
   update(path('sessoesCaixa',session.sessaoId),{saldoEsperadoCentavos:saldo,atualizadoEm:now});
   audit('movimentosCaixa',op,{sessaoId:session.sessaoId,tipo:kind,valorCentavos:delta,motivo:reason,pedidoId:orderId});
 };
 let result={id:op};
 if(action==='saveProduct'){
   const key=p.id?id(p.id):op, old=await get('produtos',key);
   if(p.id&&!old)fail('Produto não encontrado.');
   if(!p.id&&old)fail('Produto já existe.');
   const data={nome:text(p.nome,250,true),preco:amount(p.preco)/100,custo:p.custo==null?null:amount(p.custo)/100,
    estoqueMinimo:quantity(p.estoqueMinimo??0),sku:text(p.sku??'',100),codigoBarras:text(p.codigoBarras??'',100),
    categoria:text(p.categoria??'',120),descricao:text(p.descricao??'',2000),status:p.status,atualizadoEm:now};
   if(!['ativo','inativo'].includes(data.status))fail('Status de produto inválido.','invalid-argument');
   const target=quantity(p.estoque);
   if(old){
     const before=quantity(old.estoque);
     if(target!==p.expectedStock){if(!Number.isSafeInteger(p.expectedStock)||before!==p.expectedStock)fail('O estoque mudou. Reabra o produto antes de ajustar.');stockMovement(key,old,before,target,'ajuste','Alteração no cadastro');}
     update(path('produtos',key),data);
   }else{
     set(path('produtos',key),{...data,estoque:target,criadoEm:now});
     if(target)audit('movimentosEstoque',op+'_0',{produtoId:key,produtoNome:data.nome,antes:0,depois:target,quantidade:target,tipo:'entrada',motivo:'Estoque inicial',pedidoId:null});
   }
   result={id:key};
 }else if(action==='archiveProduct'){
   const key=id(p.id),old=await get('produtos',key);if(!old)fail('Produto não encontrado.');
   update(path('produtos',key),{status:'inativo',atualizadoEm:now});result={id:key};
 }else if(action==='adjustStock'){
   const key=id(p.produtoId),old=await get('produtos',key);if(!old)fail('Produto não encontrado.');
   const before=quantity(old.estoque),n=quantity(p.quantidade),reason=text(p.motivo,250,true);
   if(!['entrada','saida','perda','inventario'].includes(p.tipo)||(!n&&p.tipo!=='inventario'))fail('Tipo ou quantidade inválida.','invalid-argument');
   const after=p.tipo==='inventario'?n:p.tipo==='entrada'?before+n:before-n;
   quantity(after);if(p.tipo==='inventario'&&before!==p.expectedStock)fail('O estoque mudou. Confira a contagem novamente.');
   stockMovement(key,old,before,after,p.tipo,reason);result={id:key,estoque:after};
 }else if(action==='saveOrder'){
   const key=p.id?id(p.id):op,old=await get('pedidos',key);
   if(p.id&&!old)fail('Pedido não encontrado.');
   if(!p.id&&old)fail('Pedido já existe.');
   if(old&&['concluido','cancelado'].includes(old.status))fail('Pedido encerrado. Use o cancelamento; não é possível editar a venda.');
   const isPos=p.origem==='pos';
   if(!['pendente','andamento','concluido'].includes(p.status)||isPos&&(old||p.status!=='concluido'))fail('Status do pedido inválido.','invalid-argument');
   let requested;try{requested=normalizeItems(p.itens);}catch(e){fail(e.message,'invalid-argument');}
   if(requested.length>80)fail('Máximo de 80 produtos distintos por pedido.','invalid-argument');
   const clientId=p.clienteId?id(p.clienteId):'';
   if(!isPos&&!clientId)fail('Selecione um cliente.','invalid-argument');
   const client=clientId?await get('clientes',clientId):null;if(clientId&&!client)fail('Cliente não encontrado.');
   const products=await Promise.all(requested.map(i=>get('produtos',id(i.produtoId))));
   const items=requested.map((item,i)=>{
     const product=products[i];if(!product||product.status==='inativo')fail('Produto indisponível: '+item.nome);
     const previous=old?.itens?.find(x=>x.produtoId===item.produtoId);
     const price=previous?amount(Number(previous.preco)):amount(product.preco);
     if(price!==amount(item.preco))fail('Preço alterado. Atualize o pedido: '+product.nome);
     const q=quantity(item.quantidade);if(!q)fail('Quantidade inválida.');
     return {produtoId:item.produtoId,nome:text(product.nome,250,true),preco:price/100,quantidade:q,custoUnitario:product.custo==null?null:amount(product.custo)/100};
   });
   const total=amount(totalItems(items)),data={clienteId:clientId,clienteNome:client?text(client.nome,250,true):'Balcão',itens:items,total:total/100,
     status:p.status,observacoes:text(p.observacoes??'',2000),atualizadoEm:now,registroVersao:2,baixaEstoque:p.status==='concluido',concluidoEm:p.status==='concluido'?now:null};
   if(isPos){
     if(p.confirmacao!==true)fail('Confirme o pagamento recebido externamente.');
     const payment=validatePayments(p.pagamentos,total,p.dinheiroEntregue??null);
     const session=await get('caixas','atual');
     if(!session||session.status!=='aberto')fail('Abra o caixa para registrar uma venda de balcão.');
     const cash=payment.formas.find(f=>f.metodo==='dinheiro')?.valorCentavos||0;
     data.origem='pos';data.pagamento=payment;data.sessaoCaixaId=session.sessaoId;cashMove(session,cash,'venda','Venda de balcão',key);
   }
   if(p.status==='concluido')items.forEach((item,i)=>{
     const prod=products[i],before=quantity(prod.estoque);let after;
     try{after=nextStock(before,item.quantidade);}catch{fail('Estoque insuficiente: '+prod.nome);}
     stockMovement(item.produtoId,prod,before,after,'venda','Conclusão do pedido',key,i);
   });
   if(old)update(path('pedidos',key),data);else set(path('pedidos',key),{...data,criadoEm:now});
   result={id:key,total:total/100};
 }else if(action==='reconcileLegacyOrder'){
   const key=id(p.id),old=await get('pedidos',key);
   if(!old||old.status!=='concluido'||old.registroVersao===2||old.origem==='pos')fail('Somente pedidos históricos concluídos sem PDV podem ser conciliados aqui.');
   if(p.confirmado!==true)fail('Confirme que o estoque já reflete a saída física.');
   const motivo=text(p.motivo,250,true);
   const items=normalizeItems(old.itens);
   const products=await Promise.all(items.map(i=>get('produtos',id(i.produtoId))));
   if(products.some(x=>!x))fail('Produto histórico não encontrado.');
   update(path('pedidos',key),{registroVersao:2,baixaEstoque:true,reconciliacaoEstoque:{motivo,uid:ctx.uid,criadoEm:now},atualizadoEm:now});
   result={id:key};
 }else if(action==='cancelOrder'){
   const key=id(p.id),old=await get('pedidos',key);if(!old)fail('Pedido não encontrado.');
   if(old.status==='cancelado')fail('Pedido já cancelado.');
   const reason=text(p.motivo??'',250,true);
   if(old.status==='concluido'){
     if(old.registroVersao!==2||old.baixaEstoque!==true)fail('Venda histórica sem confirmação da baixa. Reconcilie o estoque antes de cancelar.');
     const items=normalizeItems(old.itens), products=await Promise.all(items.map(i=>get('produtos',id(i.produtoId))));
     if(old.origem==='pos'){
       if(p.estornoConfirmado!==true)fail('Confirme o estorno externo antes de cancelar.');
       const payment=old.pagamento?.formas;if(!Array.isArray(payment))fail('Pagamento histórico não conciliado.');
       const session=await get('caixas','atual');
       const cash=payment.find(f=>f.metodo==='dinheiro')?.valorCentavos||0;
       cashMove(session,-cash,'estorno','Estorno manual confirmado',key);
     }
     items.forEach((item,i)=>{const prod=products[i];if(!prod)fail('Produto histórico não encontrado.');const before=quantity(prod.estoque);stockMovement(item.produtoId,prod,before,quantity(before+item.quantidade),'devolucao',reason,key,i);});
   }
   update(path('pedidos',key),{status:'cancelado',baixaEstoque:false,canceladoEm:now,motivoCancelamento:reason,atualizadoEm:now});result={id:key};
 }else if(action==='openCash'){
   const current=await get('caixas','atual');if(current?.status==='aberto')fail('Já existe um caixa aberto.');
   const initial=amount(p.valor),session={sessaoId:op,status:'aberto',abertoEm:now,abertoPor:ctx.uid,saldoInicialCentavos:initial,saldoEsperadoCentavos:initial,atualizadoEm:now};
   set(path('caixas','atual'),session);set(path('sessoesCaixa',op),session);
   audit('movimentosCaixa',op,{sessaoId:op,tipo:'abertura',valorCentavos:initial,motivo:'Abertura do caixa',pedidoId:null});
 }else if(action==='cashMove'){
   const session=await get('caixas','atual'),value=amount(p.valor,true);
   if(!['suprimento','sangria'].includes(p.tipo))fail('Tipo de movimentação inválido.','invalid-argument');
   cashMove(session,p.tipo==='suprimento'?value:-value,p.tipo,text(p.motivo,250,true));result={id:session.sessaoId};
 }else if(action==='closeCash'){
   const session=await get('caixas','atual');if(!session||session.status!=='aberto')fail('Nenhum caixa aberto.');
   const counted=amount(p.valor), diff=counted-session.saldoEsperadoCentavos;
   const fields={status:'fechado',fechadoEm:now,fechadoPor:ctx.uid,saldoContadoCentavos:counted,diferencaCentavos:diff,atualizadoEm:now};
   update(path('caixas','atual'),fields);update(path('sessoesCaixa',session.sessaoId),fields);
   audit('movimentosCaixa',op,{sessaoId:session.sessaoId,tipo:'fechamento',valorCentavos:0,motivo:'Conferência de caixa',pedidoId:null});
   result={id:session.sessaoId,diferencaCentavos:diff};
 }else if(action==='createAccount'){
   if(!['pagar','receber'].includes(p.tipo))fail('Tipo de conta inválido.','invalid-argument');
   const value=amount(p.valor,true);
   set(path('contas',op),{tipo:p.tipo,descricao:text(p.descricao,250,true),contraparte:text(p.contraparte??'',200),valorCentavos:value,
     vencimento:validDate(p.vencimento),status:'aberta',criadoEm:now,atualizadoEm:now});
 }else if(action==='settleAccount'||action==='voidAccount'){
   const key=id(p.id),account=await get('contas',key);if(!account||account.status!=='aberta')fail('Conta inexistente ou já encerrada.');
   const fields=action==='settleAccount'?{status:'liquidada',liquidadaEm:now,dataLiquidacao:validDate(p.data),confirmacao:'manual'}:{status:'cancelada',canceladaEm:now,motivoCancelamento:text(p.motivo,250,true)};
   update(path('contas',key),{...fields,atualizadoEm:now});result={id:key};
 }else if(action==='createExpense'){
   set(path('despesas',op),{descricao:text(p.descricao,180,true),categoria:text(p.categoria,80,true),valor:amount(p.valor,true)/100,data:validDate(p.data),cancelada:false,criadoEm:now});
 }else if(action==='voidExpense'){
   const key=id(p.id),expense=await get('despesas',key);if(!expense||expense.cancelada)fail('Despesa indisponível.');
   update(path('despesas',key),{cancelada:true,atualizadoEm:now});result={id:key};
 }else fail('Operação não suportada.','invalid-argument');
 for(const [method,where,data] of writes)tx[method](where,data);
 tx.set(opPath,{uid:ctx.uid,action,fingerprint:ctx.fingerprint,result,criadoEm:now});
 return result;
}
