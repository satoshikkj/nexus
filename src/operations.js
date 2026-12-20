import {doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import {app,auth,db} from '../firebase.js';
import {APP_MODE,USE_EMULATORS,FUNCTIONS_REGION} from './config.mjs';
import {executeOperation,canonical} from '../functions/operations.mjs';
export const newOperationId=()=>crypto.randomUUID();
let callablePromise;
async function callable(){
 if(!callablePromise)callablePromise=import('https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js').then(({getFunctions,httpsCallable,connectFunctionsEmulator})=>{
    const functions=getFunctions(app,FUNCTIONS_REGION);
    if(USE_EMULATORS)connectFunctionsEmulator(functions,'127.0.0.1',5001);
    return httpsCallable(functions,'nexusOperation',{timeout:65000});
 });
 return callablePromise;
}
export async function command(empresaId,action,payload,operationId=newOperationId()){
 if(!auth.currentUser)throw new Error('Faça login.');
 const request={empresaId,action,payload,operationId};
 const raw=canonical(request);
 if(new TextEncoder().encode(raw).byteLength>100000)throw new Error('Operação excede o limite.');
 if(APP_MODE==='server')return (await (await callable())(request)).data;
 if(APP_MODE!=='pilot')throw new Error('Modo inválido.');
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 const fingerprint=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 const uid=auth.currentUser.uid;
 return runTransaction(db,async t=>{
   if(auth.currentUser?.uid!==uid)throw new Error('Sessão alterada.');
   const adapter={get:async path=>{const d=await t.get(doc(db,path));return d.exists()?d.data():null;},set:(path,data)=>t.set(doc(db,path),data),update:(path,data)=>t.update(doc(db,path),data)};
   return executeOperation(adapter,request,{uid,fingerprint,now:serverTimestamp()});
 });
}
