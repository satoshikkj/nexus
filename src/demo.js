import {money,totalItems} from './domain.mjs';
const $=id=>document.getElementById(id);
const initial=[{produtoId:'1',nome:'Pão de queijo',preco:5,estoque:20},{produtoId:'2',nome:'Café',preco:4.5,estoque:15},{produtoId:'3',nome:'Brownie',preco:8,estoque:12}];
let products=[],cart=[];
function render(){const selected=$('demoProduct').value;$('demoProduct').replaceChildren();for(const p of products){const o=document.createElement('option');o.value=p.produtoId;o.textContent=p.nome+' · '+money(p.preco)+' · estoque '+p.estoque;$('demoProduct').append(o);}if(products.some(p=>p.produtoId===selected))$('demoProduct').value=selected;
$('demoCart').replaceChildren();for(const i of cart){const row=document.createElement('div');row.textContent=i.nome+' × '+i.quantidade+' — '+money(i.preco*i.quantidade)+' ';const btn=document.createElement('button');btn.textContent='Remover';btn.onclick=()=>{cart=cart.filter(x=>x.produtoId!==i.produtoId);render();};row.append(btn);$('demoCart').append(row);}$('demoTotal').textContent=money(totalItems(cart));$('demoComplete').disabled=!cart.length;}
function reset(){products=initial.map(p=>({...p}));cart=[];$('demoMessage').textContent='';render();}
$('demoAdd').onclick=()=>{const p=products.find(p=>p.produtoId===$('demoProduct').value),q=Number($('demoQty').value),i=cart.find(i=>i.produtoId===p?.produtoId);if(!p||!Number.isSafeInteger(q)||q<1||q+(i?.quantidade||0)>p.estoque){$('demoMessage').textContent='Quantidade inválida ou estoque insuficiente.';return;}if(i)i.quantidade+=q;else cart.push({...p,quantidade:q});$('demoMessage').textContent='';render();};
$('demoComplete').onclick=()=>{if(!cart.length)return;const total=totalItems(cart);for(const i of cart)products.find(p=>p.produtoId===i.produtoId).estoque-=i.quantidade;cart=[];render();$('demoMessage').textContent='Venda simulada: '+money(total)+'. O estoque de exemplo foi atualizado; nenhum pagamento foi realizado.';};
$('demoReset').onclick=reset;reset();
function projection(){const n=Number($('ops').value),m=Number($('minutes').value);$('timeSaved').textContent=n>=0&&m>=0&&n<=100000&&m<=60?(n*m/60).toLocaleString('pt-BR',{maximumFractionDigits:1})+' horas estimadas por semana':'Revise os valores.';}
$('ops').oninput=$('minutes').oninput=projection;projection();
