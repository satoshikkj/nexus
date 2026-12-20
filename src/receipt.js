import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js';
import {doc,getDoc} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import {auth,db} from '../firebase.js';
import {money} from './domain.mjs';
const $=id=>document.getElementById(id);
$('receiptPrint').onclick=()=>window.print();
onAuthStateChanged(auth,async user=>{
 if(!user){location.href='index.html';return;}
 try{
   const id=new URLSearchParams(location.search).get('id');
   if(!id||!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw new Error('Pedido inválido.');
   const profile=await getDoc(doc(db,'users',user.uid)),companyId=profile.data()?.empresaId;
   if(!companyId)throw new Error('Perfil empresarial inexistente.');
   const [company,order]=await Promise.all([getDoc(doc(db,'empresas',companyId)),getDoc(doc(db,'empresas',companyId,'pedidos',id))]);
   if(!company.exists()||company.data().proprietarioId!==user.uid||!order.exists())throw new Error('Comprovante indisponível.');
   const o=order.data();if(!['concluido','cancelado'].includes(o.status))throw new Error('Pedido ainda não encerrado.');
   $('receiptCompany').textContent=company.data().nome;$('receiptInfo').textContent='Pedido '+id.slice(0,10).toUpperCase()+' · '+o.status.toUpperCase()+' · '+(o.concluidoEm||o.criadoEm)?.toDate?.().toLocaleString('pt-BR');
   $('receiptClient').textContent='Cliente: '+(o.clienteNome||'Balcão');
   for(const i of o.itens||[]){const tr=document.createElement('tr');for(const x of [i.nome,i.quantidade,money(i.preco),money(i.preco*i.quantidade)]){const td=document.createElement('td');td.textContent=x;tr.append(td);}$('receiptRows').append(tr);}
   $('receiptTotal').textContent='Total: '+money(o.total);
   const p=o.pagamento;
   $('receiptPayment').textContent=Array.isArray(p?.formas)?'Pagamento informado manualmente: '+p.formas.map(f=>f.metodo+' '+money(f.valorCentavos/100)).join(' · ')+' · Troco: '+money(p.trocoCentavos/100):p?.metodo?'Pagamento manual registrado: '+p.metodo:'Pagamento não registrado.';
   $('receiptStatus').hidden=true;$('receipt').hidden=false;
 }catch(e){$('receiptStatus').textContent=e.message||'Não foi possível carregar o comprovante.';}
});
