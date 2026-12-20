import {USE_EMULATORS} from "./src/config.mjs";
// Firebase Core
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";

// Firebase Authentication
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";

// Cloud Firestore
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";

// Configuração do Firebase
const firebaseConfig = {
  apiKey: "AIzaSyABlbc-bFpGJLAhYPkqtGnybuIx-lb-dVQ",
  authDomain: "nexus-e5303.firebaseapp.com",
  projectId: "nexus-e5303",
  storageBucket: "nexus-e5303.firebasestorage.app",
  messagingSenderId: "753922064603",
  appId: "1:753922064603:web:28415bcab7d2d984158cfe"
};

// Inicializa o Firebase
if (USE_EMULATORS && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) throw new Error('Emuladores só podem ser utilizados localmente.');
const app = initializeApp(USE_EMULATORS ? {projectId:"demo-nexus-audit",apiKey:"demo-key",authDomain:"demo-nexus-audit.firebaseapp.com"} : firebaseConfig);

// Inicializa Authentication
const auth = getAuth(app);

// Inicializa Firestore
const db = getFirestore(app);

// Exporta para o restante do NEXUS
if (USE_EMULATORS) {
  connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
  connectFirestoreEmulator(db,"127.0.0.1",8080);
}
export { app, auth, db };
