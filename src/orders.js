import {collection,doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import {db} from '../firebase.js';
import {normalizeItems,totalItems,stockChanges,nextStock,statuses} from './domain.mjs';

// Todas as leituras precedem as escritas. Um pedido e suas baixas são indivisíveis.
export async function persistOrder(empresaId,id,input) {
  if (!empresaId || !statuses.includes(input.status)) throw new Error('Pedido inválido.');
  const itens=normalizeItems(input.itens);
  const data={...input,itens,total:totalItems(itens),atualizadoEm:serverTimestamp()};
  const ref=id?doc(db,'empresas',empresaId,'pedidos',id):doc(collection(db,'empresas',empresaId,'pedidos'));
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(id && !snap.exists()) throw new Error('Pedido não encontrado.');
    if(!id && snap.exists()) throw new Error('Pedido já registrado.');
    const old=snap.exists()?snap.data():null;
    if(old?.origem==='pos' && !(old.status==='concluido' && data.status==='cancelado')) throw new Error('Venda de balcão só pode ser cancelada.');
    const changes=stockChanges(old,data);
    const updates=[];
    for(const [productId,delta] of changes) {
      const productRef=doc(db,'empresas',empresaId,'produtos',productId);
      const product=await tx.get(productRef);
      if(!product.exists()) throw new Error('Produto do pedido não encontrado. Revise o cadastro.');
      try {updates.push([productRef,nextStock(product.data().estoque,delta)]);}
      catch(e){throw new Error(product.data().nome+': '+e.message);}
    }
    // Valida o cliente quando selecionado e os produtos de vendas novas.
    if(data.clienteId && (!old || old.clienteId!==data.clienteId)) {
      if(!(await tx.get(doc(db,'empresas',empresaId,'clientes',data.clienteId))).exists()) throw new Error('Cliente não encontrado.');
    }
    if(!old || old.status!=='concluido') {
      for(const item of itens) {
        const product=await tx.get(doc(db,'empresas',empresaId,'produtos',item.produtoId));
        if(!product.exists()) throw new Error('Produto não encontrado.');
        if(data.status==='concluido' && product.data().status==='inativo') throw new Error('Produto inativo: '+item.nome);
        if(!old && Math.round(Number(product.data().preco)*100)!==Math.round(item.preco*100)) throw new Error('Preço alterado. Atualize os produtos antes de salvar.');
      }
    }
    for(const [productRef,estoque] of updates) tx.update(productRef,{estoque,atualizadoEm:serverTimestamp()});
    if(data.status==='concluido') data.concluidoEm=old?.status==='concluido'?(old.concluidoEm||old.criadoEm):serverTimestamp();
    else data.concluidoEm=null;
    if(id) tx.update(ref,data);
    else tx.set(ref,{...data,criadoEm:serverTimestamp()});
  });
  return ref.id;
}
export async function removeOrder(empresaId,id) {
  const ref=doc(db,'empresas',empresaId,'pedidos',id);
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists()) throw new Error('Pedido não encontrado.');
    const data=snap.data();
    if(data.status==='concluido' || data.origem==='pos') throw new Error('Cancele a venda para devolver o estoque e preservar seu histórico.');
    tx.delete(ref);
  });
}
