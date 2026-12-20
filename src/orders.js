import {command} from './operations.js';
export async function persistOrder(empresaId,id,input,operationId){
 return (await command(empresaId,'saveOrder',{...input,id:id||null},operationId)).id;
}
export async function cancelOrder(empresaId,id,motivo,estornoConfirmado=false,operationId){
 return command(empresaId,'cancelOrder',{id,motivo,estornoConfirmado},operationId);
}
