/* Executar somente com emulador local; nunca aponta para o projeto real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc, updateDoc, writeBatch} from 'firebase/firestore';
test('isolamento e vínculo imutável de proprietários', async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST,'Inicialize o emulador local.');
 const env=await initializeTestEnvironment({projectId:'demo-nexus-audit',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 try{
  const alice=env.authenticatedContext('alice',{email:'alice@example.test'}).firestore();
  const bob=env.authenticatedContext('bob',{email:'bob@example.test'}).firestore();
  const anon=env.unauthenticatedContext().firestore();
  const batch=writeBatch(alice);
  batch.set(doc(alice,'empresas','a'),{nome:'Empresa A',proprietarioId:'alice'});
  batch.set(doc(alice,'users','alice'),{nome:'Alice',email:'alice@example.test',empresaId:'a',role:'owner'});
  await assertSucceeds(batch.commit());
  const p={nome:'Pão',preco:3,estoque:8,status:'ativo'};
  await assertSucceeds(setDoc(doc(alice,'empresas','a','produtos','p'),p));
  await assertFails(getDoc(doc(bob,'empresas','a','produtos','p')));
  await assertFails(getDoc(doc(anon,'empresas','a','produtos','p')));
  await assertFails(setDoc(doc(bob,'users','bob'),{nome:'Bob',email:'bob@example.test',empresaId:'a',role:'owner'}));
  await assertFails(updateDoc(doc(alice,'users','alice'),{empresaId:'b'}));
  await assertFails(updateDoc(doc(alice,'empresas','a'),{proprietarioId:'bob'}));
  await assertFails(updateDoc(doc(alice,'empresas','a','produtos','p'),{estoque:-1}));
  await assertFails(setDoc(doc(alice,'empresas','a','pedidos','p'),{status:'qualquer'}));
  await assertSucceeds(setDoc(doc(alice,'empresas','a','despesas','x'),{descricao:'Energia',categoria:'Fixa',data:'2026-12-20',valor:25,cancelada:false}));
  await assertFails(getDoc(doc(bob,'empresas','a','despesas','x')));
 }finally{await env.cleanup();}
});
