// Cálculos sem Firebase: massa e volume em gramas/ml inteiros; peças em unidades.
// Custos de referência em centavos por quantidade informada, arredondados no lote.
export const ingredientUnits=['g','ml','un'];
export function whole(value,{positive=false,max=1_000_000_000}={}){
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>max||(positive&&value===0))throw new Error('Quantidade inválida.');
 return value;
}
function roundedRatio(numerator,denominator){
 const a=BigInt(numerator),b=BigInt(denominator);
 if(a<0n||b<=0n)throw new Error('Custo inválido.');
 const value=(a+b/2n)/b;
 if(value>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Custo excede o limite.');
 return Number(value);
}
export function referenceCostCents(quantity,referenceQuantity,referenceCents){
 whole(quantity);whole(referenceQuantity,{positive:true});
 if(referenceCents===null||referenceCents===undefined)return null;
 whole(referenceCents,{max:100_000_000_000});
 return roundedRatio(BigInt(quantity)*BigInt(referenceCents),referenceQuantity);
}
export function normalizeRecipeIngredients(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>40)throw new Error('Informe de 1 a 40 ingredientes.');
 const result=new Map();
 for(const row of rows){
   if(!row||typeof row.insumoId!=='string'||!/^[-_A-Za-z0-9]{1,100}$/.test(row.insumoId))throw new Error('Ingrediente inválido.');
   const q=whole(row.quantidade,{positive:true});
   result.set(row.insumoId,whole((result.get(row.insumoId)||0)+q,{positive:true}));
 }
 return [...result].map(([insumoId,quantidade])=>({insumoId,quantidade}));
}
export function estimateProduction(recipe,ingredients,lots,actual){
 const count=whole(lots,{positive:true,max:10000});
 const expected=whole(whole(recipe.rendimento,{positive:true})*count,{positive:true});
 const produced=whole(actual);
 const indexed=new Map(ingredients.map(i=>[i.id,i]));
 const consumption=normalizeRecipeIngredients(recipe.ingredientes).map(row=>{
   const source=indexed.get(row.insumoId);
   if(!source||source.status==='inativo')throw new Error('Ingrediente indisponível.');
   if(!ingredientUnits.includes(source.unidade))throw new Error('Unidade de ingrediente inválida.');
   const needed=whole(row.quantidade*count,{positive:true}),available=whole(source.estoque);
   const cost=referenceCostCents(needed,source.quantidadeReferencia,source.custoReferenciaCentavos);
   return {insumoId:row.insumoId,nome:String(source.nome),unidade:source.unidade,quantidade:needed,
     antes:available,depois:available-needed,custoCentavos:cost,custoReferenciaCentavos:source.custoReferenciaCentavos??null,quantidadeReferencia:source.quantidadeReferencia};
 });
 const overhead=whole((recipe.custoAdicionalCentavos??0)*count,{max:100_000_000_000});
 const known=consumption.reduce((s,i)=>whole(s+(i.custoCentavos??0),{max:Number.MAX_SAFE_INTEGER}),overhead);
 const missing=consumption.filter(i=>i.custoCentavos===null).length;
 const total=missing?null:known;
 const unit=total!==null&&produced>0?roundedRatio(total,produced):null;
 return {lotes:count,rendimentoEsperado:expected,rendimentoReal:produced,perdaUnidades:Math.max(0,expected-produced),consumo:consumption,
   custoAdicionalCentavos:overhead,custoConhecidoCentavos:known,custoTotalCentavos:total,custoUnitarioCentavos:unit,insumosSemCusto:missing,
   faltas:consumption.filter(i=>i.depois<0).map(i=>({nome:i.nome,unidade:i.unidade,quantidade:-i.depois}))};
}
export function averageProductionCost(previousStock,previousUnitCents,produced,batchTotalCents){
 whole(previousStock);whole(produced);
 if(produced===0)return previousUnitCents??null;
 if(batchTotalCents===null||(previousStock>0&&previousUnitCents===null))return null;
 const prior=previousStock?whole(previousUnitCents,{max:Number.MAX_SAFE_INTEGER}):0;
 whole(batchTotalCents,{max:Number.MAX_SAFE_INTEGER});
 return roundedRatio(BigInt(previousStock)*BigInt(prior)+BigInt(batchTotalCents),previousStock+produced);
}
