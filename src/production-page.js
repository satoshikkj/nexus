import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js';
import {collection,doc,getDoc,getDocs,query,orderBy,limit} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import {auth,db} from '../firebase.js';
import {money} from './domain.mjs';
import {estimateProduction,normalizeRecipeIngredients} from '../functions/production.mjs';
import {command,newOperationId} from './operations.js';
const $=id=>document.getElementById(id);
const views={insumos:'viewInsumos',receitas:'viewReceitas',ordem:'viewOrdem',historico:'viewHistorico'};
const param=new URLSearchParams(location.search).get('view');
const view=Object.hasOwn(views,param)?param:'insumos';
$(views[view]).hidden=false;document.querySelector('[data-view="'+view+'"]').setAttribute('aria-current','page');
let empresaId,ingredients=[],products=[],recipes=[],batches=[],moves=[],ingredientEdit=null,recipeEdit=null,lastPlan=null,busy=false;
const attempts=new Map();
const currency=c=>c==null?'Não informado':money(c/100);
const date=t=>t?.toDate?.().toLocaleString('pt-BR')||'—';
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)?s.split('-').reverse().join('/'):'—';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const status=(msg,kind='')=>{$('productionStatus').textContent=msg;$('productionStatus').className='op-status '+kind;};
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
function button(label,fn){const b=text('button',label);b.type='button';b.className='secondary';b.addEventListener('click',fn);return b;}
function tr(body,values){const row=document.createElement('tr');for(const value of values){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=value??'—';row.append(td);}body.append(row);}
function empty(body,cols,msg){const row=document.createElement('tr'),td=document.createElement('td');td.colSpan=cols;td.textContent=msg;row.append(td);body.append(row);}
function selectOptions(el,values,label,placeholder='Selecione'){
 const saved=el.value;el.replaceChildren();
 const emptyOption=text('option',placeholder);emptyOption.value='';el.append(emptyOption);
 for(const v of values){const option=text('option',label(v));option.value=v.id;el.append(option);}
 if(values.some(v=>v.id===saved))el.value=saved;
}
const ingredientLabel=i=>i.nome+' · '+i.unidade+(i.status==='inativo'?' (arquivado)':'');
async function list(name,n=0){
 const c=collection(db,'empresas',empresaId,name),q=n?query(c,orderBy('criadoEm','desc'),limit(n)):c;
 const snap=await getDocs(q);return snap.docs.map(d=>({...d.data(),id:d.id}));
}
async function load(){
 const result=await Promise.all([list('insumos'),list('produtos'),list('receitas'),...(view==='historico'?[list('producoes',50),list('movimentosInsumos',50)]:[])]);
 [ingredients,products,recipes]=result;
 if(view==='historico'){batches=result[3];moves=result[4];}
 ingredients.sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR'));recipes.sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR'));
 const active=ingredients.filter(i=>i.status!=='inativo');
 $('activeIngredients').textContent=active.length;$('criticalIngredients').textContent=active.filter(i=>i.estoque<=i.estoqueMinimo).length;$('activeRecipes').textContent=recipes.filter(r=>r.status!=='inativo').length;
 selectOptions($('ingredientMove'),ingredients,x=>ingredientLabel(x)+' · '+x.estoque+' '+x.unidade);
 selectOptions($('recipeProduct'),products,x=>x.nome+(x.status==='inativo'?' (arquivado)':''));
 selectOptions($('batchRecipe'),recipes.filter(r=>r.status!=='inativo'),r=>r.nome+' → '+r.produtoNome);
 for(const select of $('recipeIngredients').querySelectorAll('select'))selectOptions(select,ingredients,ingredientLabel);
 renderIngredients();renderRecipes();renderHistory();refreshRecipeEstimate();refreshBatchPreview();
}
function resetIngredient(){
 ingredientEdit=null;$('ingredientForm').reset();$('ingredientId').value='';$('ingredientUnit').disabled=false;$('ingredientStock').disabled=false;$('ingredientTitle').textContent='Cadastrar matéria-prima';attempts.delete('ingredientForm');
}
function editIngredient(i){
 ingredientEdit=i.id;$('ingredientTitle').textContent='Editar matéria-prima';$('ingredientId').value=i.id;$('ingredientName').value=i.nome;$('ingredientUnit').value=i.unidade;$('ingredientUnit').disabled=true;
 $('ingredientStock').value=i.estoque;$('ingredientStock').disabled=true;$('ingredientMin').value=i.estoqueMinimo;$('ingredientRef').value=i.quantidadeReferencia;$('ingredientCost').value=i.custoReferenciaCentavos==null?'':i.custoReferenciaCentavos/100;
 $('ingredientSupplier').value=i.fornecedor||'';$('ingredientState').value=i.status;attempts.delete('ingredientForm');$('ingredientName').focus();
}
function renderIngredients(){
 const body=$('ingredientRows');body.replaceChildren();if(!ingredients.length)empty(body,7,'Nenhuma matéria-prima cadastrada.');
 for(const i of ingredients)tr(body,[i.nome,i.estoque+' '+i.unidade,i.estoqueMinimo+' '+i.unidade,i.custoReferenciaCentavos==null?'Não informado':currency(i.custoReferenciaCentavos)+' / '+i.quantidadeReferencia+' '+i.unidade,i.fornecedor||'—',i.status==='inativo'?'Arquivado':i.estoque<=i.estoqueMinimo?'Estoque crítico':'Ativo',button('Editar',()=>editIngredient(i))]);
}
$('clearIngredient').onclick=resetIngredient;
$('ingredientUnit').onchange=()=>{$('ingredientRef').value=$('ingredientUnit').value==='un'?'1':'1000';};
$('ingredientMoveType').onchange=()=>{$('ingredientMoveLabel').textContent=$('ingredientMoveType').value==='inventario'?'Quantidade final contada':'Quantidade na unidade base';};
function addRecipeRow(row={}){
 if($('recipeIngredients').children.length>=40)return status('Limite de 40 ingredientes por ficha.','error');
 const el=document.createElement('div');el.className='recipe-row';const l1=text('label','Ingrediente'),select=document.createElement('select');select.required=true;
 selectOptions(select,ingredients,ingredientLabel);select.value=row.insumoId||'';l1.append(select);
 const l2=text('label','Qtd. na unidade base'),q=document.createElement('input');q.type='number';q.min='1';q.step='1';q.required=true;q.value=row.quantidade??'';l2.append(q);
 const remove=button('Remover',()=>{el.remove();refreshRecipeEstimate();});remove.classList.add('remove-row');
 select.onchange=q.oninput=refreshRecipeEstimate;el.append(l1,l2,remove);$('recipeIngredients').append(el);
}
function recipePayload(){
 return {id:recipeEdit?.id||null,expectedRevision:recipeEdit?.revisao??null,nome:$('recipeName').value,produtoId:$('recipeProduct').value,
  rendimento:Number($('recipeYield').value),ingredientes:[...$('recipeIngredients').querySelectorAll('.recipe-row')].map(r=>({insumoId:r.querySelector('select').value,quantidade:Number(r.querySelector('input').value)})),
  custoAdicional:Number($('recipeExtra').value||0),instrucoes:$('recipeInstructions').value,status:$('recipeState').value};
}
function refreshRecipeEstimate(){
 try{const draft=recipePayload();draft.custoAdicionalCentavos=Math.round(draft.custoAdicional*100);const p=estimateProduction(draft,ingredients,1,draft.rendimento);
 $('recipeEstimate').textContent='Estimativa por receita: '+currency(p.custoTotalCentavos)+' · por unidade: '+currency(p.custoUnitarioCentavos)+(p.insumosSemCusto?' · '+p.insumosSemCusto+' ingrediente(s) sem custo.':'');}
 catch{$('recipeEstimate').textContent='Informe os ingredientes e o rendimento para calcular.';}
}
function resetRecipe(){
 recipeEdit=null;$('recipeForm').reset();$('recipeId').value='';$('recipeIngredients').replaceChildren();addRecipeRow();$('recipeTitle').textContent='Nova ficha técnica';attempts.delete('recipeForm');refreshRecipeEstimate();
}
function editRecipe(r){
 recipeEdit=r;$('recipeId').value=r.id;$('recipeTitle').textContent='Editar ficha técnica';$('recipeName').value=r.nome;$('recipeProduct').value=r.produtoId;$('recipeYield').value=r.rendimento;$('recipeExtra').value=r.custoAdicionalCentavos/100;$('recipeInstructions').value=r.instrucoes||'';$('recipeState').value=r.status;
 $('recipeIngredients').replaceChildren();for(const i of r.ingredientes)addRecipeRow(i);attempts.delete('recipeForm');refreshRecipeEstimate();$('recipeName').focus();
}
function renderRecipes(){
 const body=$('recipeRows');body.replaceChildren();if(!recipes.length)empty(body,7,'Nenhuma ficha técnica cadastrada.');
 for(const r of recipes)tr(body,[r.nome,r.produtoNome,r.rendimento,r.ingredientes?.length??0,r.revisao,r.status==='inativo'?'Arquivada':'Ativa',button('Editar',()=>editRecipe(r))]);
}
$('addIngredient').onclick=()=>addRecipeRow();$('clearRecipe').onclick=resetRecipe;
$('recipeYield').oninput=$('recipeExtra').oninput=refreshRecipeEstimate;
function selectedRecipe(){return recipes.find(r=>r.id===$('batchRecipe').value);}
function setExpectedYield(){const r=selectedRecipe();if(r)$('batchActual').value=r.rendimento*Number($('batchLots').value||0);else $('batchActual').value='';refreshBatchPreview();}
function refreshBatchPreview(){
 const target=$('batchPreview');target.replaceChildren();lastPlan=null;
 const recipe=selectedRecipe();if(!recipe){target.append(text('p','Selecione uma ficha técnica.'));$('saveBatch').disabled=true;return;}
 try{
   if($('batchActual').value==='')throw new Error('Informe o rendimento real.');
   const plan=estimateProduction(recipe,ingredients,Number($('batchLots').value),Number($('batchActual').value));
   lastPlan=plan;const dl=document.createElement('dl');
   for(const [k,v] of [['Rendimento esperado',plan.rendimentoEsperado+' un.'],['Rendimento real',plan.rendimentoReal+' un.'],['Perdas estimadas',plan.perdaUnidades+' un.'],['Custo total estimado',currency(plan.custoTotalCentavos)],['Custo por unidade',currency(plan.custoUnitarioCentavos)]]){
      dl.append(text('dt',k),text('dd',v));
   }
   target.append(dl,text('h3','Consumo de matérias-primas'));const ul=document.createElement('ul');
   for(const i of plan.consumo){const li=text('li',i.nome+': '+i.quantidade+' '+i.unidade+' de '+i.antes+' disponíveis · '+currency(i.custoCentavos));if(i.depois<0)li.className='op-warning';ul.append(li);}target.append(ul);
   if(plan.faltas.length){const warning=text('p','Estoque insuficiente: '+plan.faltas.map(x=>x.nome+' ('+x.quantidade+' '+x.unidade+')').join(', '));warning.className='op-warning';target.append(warning);}
   if(plan.insumosSemCusto){const warning=text('p','Há '+plan.insumosSemCusto+' ingrediente(s) sem custo. Custo conhecido parcial: '+currency(plan.custoConhecidoCentavos)+'. O custo total permanecerá desconhecido.');warning.className='op-warning';target.append(warning);}
   $('saveBatch').disabled=busy||plan.faltas.length>0;
 }catch(e){target.append(text('p',e.message||'Não foi possível calcular a estimativa.'));$('saveBatch').disabled=true;}
}
$('batchRecipe').onchange=$('batchLots').oninput=setExpectedYield;$('batchActual').oninput=refreshBatchPreview;
function renderHistory(){
 const rows=$('batchRows');rows.replaceChildren();if(!batches.length)empty(rows,9,'Nenhum lote registrado.');
 for(const b of batches){const details=document.createElement('details');details.append(text('summary','Ver consumo'));const ul=document.createElement('ul');for(const i of b.consumo||[])ul.append(text('li',i.nome+': '+i.quantidade+' '+i.unidade+' · '+currency(i.custoCentavos)));details.append(ul,text('p',b.observacoes||'Sem observações'));const expiration=text('span',day(b.validade));if(b.validade&&b.validade<=today()){expiration.className='op-warning';expiration.textContent+=' · confira validade';}
 tr(rows,[date(b.criadoEm),b.lote+' / '+b.produtoNome,b.rendimentoEsperado,b.rendimentoReal,b.perdaUnidades,currency(b.custoTotalCentavos),currency(b.custoUnitarioCentavos),expiration,details]);}
 const history=$('ingredientHistoryRows');history.replaceChildren();if(!moves.length)empty(history,6,'Nenhuma movimentação registrada.');
 for(const m of moves)tr(history,[date(m.criadoEm),m.insumoNome,m.tipo,(m.quantidade>0?'+':'')+m.quantidade+' '+m.unidade,m.depois+' '+m.unidade,m.motivo]);
}
async function perform(key,action,payload,onSuccess){
 if(busy||!empresaId)return;
 busy=true;const buttons=[...$(views[view]).querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);status('Registrando operação…');
 try{
   const operationId=attempts.get(key)||newOperationId();attempts.set(key,operationId);
   const result=await command(empresaId,action,payload,operationId);attempts.delete(key);
   onSuccess?.(result);
   try{await load();status(action==='recordProduction'?'Produção registrada: '+result.rendimentoReal+' unidades. Consulte o histórico.':'Registro salvo com sucesso.','success');}
   catch{status('Registro salvo. Recarregue a página para atualizar os dados.','success');}
 }catch(e){status(e.message||'Não foi possível confirmar a operação. Confira o histórico antes de repetir.','error');}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);refreshBatchPreview();}
}
$('ingredientForm').onsubmit=e=>{e.preventDefault();perform('ingredientForm','saveIngredient',{id:ingredientEdit,nome:$('ingredientName').value,unidade:$('ingredientUnit').value,estoqueInicial:Number($('ingredientStock').value),estoqueMinimo:Number($('ingredientMin').value),quantidadeReferencia:Number($('ingredientRef').value),custoReferencia:$('ingredientCost').value===''?null:Number($('ingredientCost').value),fornecedor:$('ingredientSupplier').value,status:$('ingredientState').value},resetIngredient);};
$('ingredientMoveForm').onsubmit=e=>{e.preventDefault();const ingredient=ingredients.find(i=>i.id===$('ingredientMove').value);if(!ingredient)return status('Selecione um ingrediente.','error');perform('ingredientMoveForm','adjustIngredient',{insumoId:ingredient.id,tipo:$('ingredientMoveType').value,quantidade:Number($('ingredientMoveQty').value),motivo:$('ingredientMoveReason').value,expectedStock:ingredient.estoque},()=>e.target.reset());};
$('recipeForm').onsubmit=e=>{e.preventDefault();const payload=recipePayload();try{normalizeRecipeIngredients(payload.ingredientes);}catch(err){return status(err.message,'error');}perform('recipeForm','saveRecipe',payload,resetRecipe);};
$('batchForm').onsubmit=e=>{
 e.preventDefault();refreshBatchPreview();const recipe=selectedRecipe();if(!lastPlan||lastPlan.faltas.length||!recipe||!$('batchConfirmed').checked)return status('Revise a estimativa e confirme a produção.','error');
 if(lastPlan.insumosSemCusto&&!confirm('Há custos desconhecidos. Registrar a produção sem estimativa completa de custo?'))return;
 const payload={receitaId:recipe.id,expectedRevision:recipe.revisao,lotes:lastPlan.lotes,rendimentoReal:lastPlan.rendimentoReal,expectedCostCentavos:lastPlan.custoTotalCentavos,confirmado:true,lote:$('batchCode').value,validade:$('batchExpiry').value||null,observacoes:$('batchNotes').value};
 perform('batchForm','recordProduction',payload,()=>{e.target.reset();setExpectedYield();});
};
$('exportProduction').onclick=()=>{
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const lines=[['Lote','Produto','Data','Rendimento esperado','Rendimento real','Perda','Custo total BRL','Custo unitário BRL','Validade'],...batches.map(b=>[b.lote,b.produtoNome,date(b.criadoEm),b.rendimentoEsperado,b.rendimentoReal,b.perdaUnidades,b.custoTotalCentavos==null?'':b.custoTotalCentavos/100,b.custoUnitarioCentavos==null?'':b.custoUnitarioCentavos/100,b.validade||''])];
 const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(cell).join(';')).join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='nexus-producao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
addRecipeRow();
onAuthStateChanged(auth,async user=>{
 if(!user){location.href='index.html';return;}
 try{const profile=await getDoc(doc(db,'users',user.uid));empresaId=profile.data()?.empresaId;if(!empresaId)throw new Error('Perfil empresarial não encontrado.');
 const company=await getDoc(doc(db,'empresas',empresaId));if(!company.exists()||company.data().proprietarioId!==user.uid)throw new Error('Acesso à empresa negado.');
 $('companyLabel').textContent=company.data().nome||'Minha empresa';await load();$('productionContent').hidden=false;status('');
 }catch(e){empresaId=null;$('productionContent').hidden=true;status(e.message||'Não foi possível carregar os dados.','error');}
});
