import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js';
import {collection,doc,getDoc,getDocs,query,orderBy,limit} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import {auth,db} from '../firebase.js';
import {money} from './domain.mjs';
import {command,newOperationId} from './operations.js';
const $=id=>document.getElementById(id);
const view=['estoque','caixa','contas'].includes(new URLSearchParams(location.search).get('view'))?new URLSearchParams(location.search).get('view'):'estoque';
const viewId={estoque:'viewEstoque',caixa:'viewCaixa',contas:'viewContas'}[view];
$(viewId).hidden=false;
document.querySelector('[data-view="'+view+'"]').setAttribute('aria-current','page');
let empresaId,products=[],accounts=[],busy=false;
const status=(message,kind='')=>{$('opStatus').textContent=message;$('opStatus').className='op-status '+kind;};
const brl=n=>money(Number(n)/100);
const date=t=>t?.toDate?.().toLocaleString('pt-BR')||'—';
function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function formattedDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)?s.split('-').reverse().join('/'):'—';}
function row(body,values){const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=value??'—';tr.append(td);}body.append(tr);}
function empty(body,count,message){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=count;td.textContent=message;tr.append(td);body.append(tr);}
function btn(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;}
async function list(name,count=0,field='criadoEm'){
 const c=collection(db,'empresas',empresaId,name),snap=await getDocs(count?query(c,orderBy(field,'desc'),limit(count)):c);
 return snap.docs.map(d=>({...d.data(),id:d.id}));
}
async function load(){
 if(view==='estoque'){
   const [p,m]=await Promise.all([list('produtos'),list('movimentosEstoque',50)]);products=p;
   const active=p.filter(x=>x.status!=='inativo');
   $('activeProducts').textContent=active.length;$('criticalProducts').textContent=active.filter(x=>Number(x.estoque)<=Number(x.estoqueMinimo||0)).length;$('stockUnits').textContent=p.reduce((n,x)=>n+Number(x.estoque||0),0);
   const select=$('stockProduct');const selected=select.value;select.replaceChildren();
   for(const x of p.sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR'))){let option=document.createElement('option');option.value=x.id;option.textContent=x.nome+' ('+x.estoque+' un.)';select.append(option);}
   if(p.some(x=>x.id===selected))select.value=selected;
   const body=$('stockRows');body.replaceChildren();if(!p.length)empty(body,5,'Nenhum produto cadastrado.');
   for(const x of p)row(body,[x.nome,x.estoque,x.estoqueMinimo??0,x.custo==null?'Não informado':money(x.custo),x.status==='inativo'?'Arquivado':Number(x.estoque)<=Number(x.estoqueMinimo||0)?'Estoque crítico':'Em estoque']);
   const history=$('movementRows');history.replaceChildren();if(!m.length)empty(history,6,'Ainda não existem movimentações registradas nesta versão.');
   for(const x of m)row(history,[date(x.criadoEm),x.produtoNome,x.tipo,(x.quantidade>0?'+':'')+x.quantidade,x.depois,x.motivo]);
 }else if(view==='caixa'){
   const [snap,m,sessions]=await Promise.all([getDoc(doc(db,'empresas',empresaId,'caixas','atual')),list('movimentosCaixa',50),list('sessoesCaixa',30,'abertoEm')]);
   const c=snap.exists()?snap.data():null,open=c?.status==='aberto';
   $('cashState').textContent=open?'Aberto':'Fechado';$('cashExpected').textContent=open?brl(c.saldoEsperadoCentavos):'—';
   $('cashDifference').textContent=c?.status==='fechado'?brl(c.diferencaCentavos):'—';$('cashOpen').hidden=!open;$('cashClosed').hidden=open;
   const body=$('cashRows');body.replaceChildren();if(!m.length)empty(body,4,'Nenhum movimento de caixa.');
   for(const x of m)row(body,[date(x.criadoEm),x.tipo,brl(x.valorCentavos),x.motivo]);
   const history=$('sessionRows');history.replaceChildren();if(!sessions.length)empty(history,5,'Nenhuma sessão registrada.');
   for(const x of sessions)row(history,[date(x.abertoEm),x.status,brl(x.saldoEsperadoCentavos),x.status==='fechado'?brl(x.saldoContadoCentavos):'—',x.status==='fechado'?brl(x.diferencaCentavos):'—']);
 }else{
   accounts=await list('contas');const open=accounts.filter(a=>a.status==='aberta');
   $('payableTotal').textContent=brl(open.filter(a=>a.tipo==='pagar').reduce((s,x)=>s+x.valorCentavos,0));
   $('receivableTotal').textContent=brl(open.filter(a=>a.tipo==='receber').reduce((s,x)=>s+x.valorCentavos,0));
   $('overdueCount').textContent=open.filter(a=>a.vencimento<today()).length;
   renderAccounts();
 }
}
function renderAccounts(){
 const filter=$('accountFilter').value,body=$('accountRows');body.replaceChildren();
 const visible=accounts.filter(a=>filter==='all'||filter===a.status||(filter==='vencida'&&a.status==='aberta'&&a.vencimento<today())).sort((a,b)=>a.vencimento.localeCompare(b.vencimento));
 if(!visible.length)empty(body,7,'Nenhuma conta neste filtro.');
 for(const a of visible){
   const actions=document.createElement('div');
   if(a.status==='aberta'){
     actions.append(btn('Liquidar',()=>{if(!confirm('Confirma o pagamento ou recebimento externo do valor integral?'))return;perform('settleAccount',{id:a.id,data:today()},'settle:'+a.id);}),
       btn('Cancelar',()=>{const motivo=prompt('Motivo do cancelamento:');if(motivo?.trim())perform('voidAccount',{id:a.id,motivo:motivo.trim()},'void:'+a.id);}));
   }
   row(body,[a.tipo==='pagar'?'A pagar':'A receber',a.descricao,a.contraparte||'—',formattedDate(a.vencimento),brl(a.valorCentavos),a.status==='aberta'&&a.vencimento<today()?'Vencida':a.status,actions]);
 }
}
const attempts=new Map();
async function perform(action,payload,key,form=null){
 if(busy||!empresaId)return;busy=true;const buttons=[...$(viewId).querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 status('Registrando operação…');
 try{
  const operationId=attempts.get(key)||newOperationId();attempts.set(key,operationId);
  await command(empresaId,action,payload,operationId);attempts.delete(key);form?.reset();
  try{await load();status('Operação registrada com sucesso.','success');}
  catch{status('Operação registrada. Atualize a página para conferir os dados.','success');}
 }catch(e){status(e.message||'Não foi possível confirmar. Verifique os registros antes de repetir.','error');}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
const bind=(id,action,payload)=>$(id).addEventListener('submit',e=>{e.preventDefault();perform(action,payload(),id,e.currentTarget);});
bind('stockForm','adjustStock',()=>({produtoId:$('stockProduct').value,tipo:$('stockType').value,quantidade:Number($('stockQuantity').value),motivo:$('stockReason').value,expectedStock:products.find(p=>p.id===$('stockProduct').value)?.estoque??null}));
$('stockType').addEventListener('change',()=>{$('stockQuantityLabel').textContent=$('stockType').value==='inventario'?'Quantidade final contada':'Quantidade';});
bind('openCashForm','openCash',()=>({valor:Number($('initialCash').value)}));
bind('cashMoveForm','cashMove',()=>({tipo:$('cashMoveType').value,valor:Number($('cashMoveValue').value),motivo:$('cashReason').value}));
bind('closeCashForm','closeCash',()=>({valor:Number($('countedCash').value)}));
bind('accountForm','createAccount',()=>({tipo:$('accountType').value,descricao:$('accountDescription').value,contraparte:$('accountParty').value,valor:Number($('accountValue').value),vencimento:$('accountDue').value}));
$('accountFilter').addEventListener('change',renderAccounts);
onAuthStateChanged(auth,async user=>{
 if(!user){location.href='index.html';return;}
 try{const profile=await getDoc(doc(db,'users',user.uid));empresaId=profile.data()?.empresaId;if(!empresaId)throw new Error('Perfil empresarial não encontrado.');
 const company=await getDoc(doc(db,'empresas',empresaId));if(!company.exists()||company.data().proprietarioId!==user.uid)throw new Error('Acesso à empresa negado.');
 $('companyLabel').textContent=company.data().nome||'Minha empresa';await load();$('opContent').hidden=false;status('');
 }catch(e){empresaId=null;$('opContent').hidden=true;status(e.message||'Não foi possível carregar os dados.','error');}
});
