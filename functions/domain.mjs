// Regras puras de negócio, independentes do Firebase e da interface.
export const statuses = ['pendente', 'andamento', 'concluido', 'cancelado'];
export const money = n => (Number(n) || 0).toLocaleString('pt-BR', {style:'currency',currency:'BRL'});
export function cents(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100))) throw new Error('Valor monetário inválido.');
  return Math.round(n * 100);
}
export function normalizeItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) throw new Error('Adicione pelo menos um produto.');
  const map = new Map();
  for (const item of items) {
    const id = item.produtoId, q = Number(item.quantidade), price = cents(item.preco);
    if (typeof id !== 'string' || !id || id.includes('/') || !Number.isSafeInteger(q) || q < 1) throw new Error('Item inválido.');
    const previous = map.get(id);
    if (previous && cents(previous.preco) !== price) throw new Error('Preços divergentes no mesmo produto.');
    const quantity = (previous?.quantidade || 0) + q;
    if (!Number.isSafeInteger(quantity)) throw new Error('Quantidade inválida.');
    map.set(id, {produtoId:id,nome:String(item.nome || 'Produto'),preco:price/100,quantidade:quantity});
  }
  return [...map.values()];
}
export function totalItems(items) {
  if (!items.length) return 0;
  const total = normalizeItems(items).reduce((sum, i) => sum + cents(i.preco)*i.quantidade,0);
  if (!Number.isSafeInteger(total)) throw new Error('Total excede o limite permitido.');
  return total/100;
}
export function stockChanges(oldOrder, newOrder) {
  const changes = new Map();
  for (const [order, sign] of [[oldOrder,-1],[newOrder,1]]) {
    if (!order || order.status !== 'concluido') continue;
    for (const item of normalizeItems(order.itens)) {
      changes.set(item.produtoId, (changes.get(item.produtoId)||0)+sign*item.quantidade);
    }
  }
  return [...changes].filter(([,delta])=>delta!==0);
}
export function nextStock(value, delta) {
  const n = Number(value);
  if (value === null || value === '' || !Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(delta)) throw new Error('Estoque inválido.');
  if (!Number.isSafeInteger(n-delta) || n-delta < 0) throw new Error('Estoque insuficiente.');
  return n-delta;
}
export function dateOf(value) {
  const d = value?.toDate?.() ?? (value instanceof Date ? value : typeof value === 'number' ? new Date(value) : null);
  return d && !Number.isNaN(d.getTime()) ? d : null;
}
export function orderDate(order) {
  return dateOf(order.status === 'concluido' ? order.concluidoEm || order.criadoEm : order.criadoEm);
}
export function periodBounds(period, now = new Date()) {
  const start = new Date(now), end = new Date(now);
  start.setHours(0,0,0,0); end.setHours(23,59,59,999);
  if (period === 'month') start.setDate(1);
  else if (period === '7') start.setDate(start.getDate()-6);
  else if (period === '30' || period === '90') start.setDate(start.getDate()-Number(period)+1);
  else if (period === 'all') return [new Date(0),end];
  return [start,end];
}
export function salesSummary(orders, period, now = new Date()) {
  const [start,end] = periodBounds(period,now);
  const completed = orders.filter(o => {const d=orderDate(o);return o.status==='concluido' && d && d>=start && d<=end;});
  const revenue = completed.reduce((sum,o)=>sum+cents(o.total),0)/100;
  return {revenue,count:completed.length,average:completed.length?revenue/completed.length:0};
}

// Não estima lucro quando falta custo histórico; cobre apenas o CMV informado.
export function costSummary(orders){
 let revenue=0,cost=0,known=0,unknown=0;
 for(const o of orders.filter(o=>o.status==='concluido')){
   revenue+=cents(o.total);
   if(!Array.isArray(o.itens)||!o.itens.length||o.itens.some(i=>i.custoUnitario==null||!Number.isFinite(Number(i.custoUnitario))||Number(i.custoUnitario)<0||!Number.isSafeInteger(Number(i.quantidade))||Number(i.quantidade)<1)){unknown++;continue;}
   cost+=o.itens.reduce((s,i)=>s+cents(i.custoUnitario)*Number(i.quantidade),0);known++;
 }
 return {faturamento:revenue/100,cmvConhecido:cost/100,cmv:unknown?null:cost/100,margemBruta:unknown?null:(revenue-cost)/100,conhecidos:known,semCusto:unknown};
}
