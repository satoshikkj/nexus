import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {createHash} from 'node:crypto';
import {executeOperation,canonical,BusinessError} from './operations.mjs';
initializeApp();
const db=getFirestore();
export const nexusOperation=onCall({region:'us-central1',maxInstances:5,timeoutSeconds:60},async request=>{
 if(!request.auth?.uid)throw new HttpsError('unauthenticated','Faça login.');
 try{
   const raw=canonical(request.data);
   if(Buffer.byteLength(raw,'utf8')>100000)throw new BusinessError('Operação excede o limite.','invalid-argument');
   const fingerprint=createHash('sha256').update(raw).digest('hex');
   return await db.runTransaction(async t=>{
     const adapter={
       get:async path=>{const snap=await t.get(db.doc(path));return snap.exists?snap.data():null;},
       set:(path,data)=>t.set(db.doc(path),data),
       update:(path,data)=>t.update(db.doc(path),data)
     };
     return executeOperation(adapter,request.data,{uid:request.auth.uid,fingerprint,now:FieldValue.serverTimestamp()});
   });
 }catch(error){
   if(error instanceof BusinessError)throw new HttpsError(error.code,error.message);
   console.error('nexusOperation:',error?.code||'internal');
   throw new HttpsError('internal','Não foi possível confirmar a operação. Repita com o mesmo identificador.');
 }
});
