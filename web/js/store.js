import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  collection,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore-lite.js';
import { config } from './common.js';

export const app = initializeApp(config.firebaseConfig);
export const db = getFirestore(app);
const auth = getAuth(app);

let session = null;

// Each phone gets an anonymous session. The rules tie delivery steps to it.
export function ensureSession() {
  if (!session) {
    session = auth.authStateReady()
      .then(() => auth.currentUser || signInAnonymously(auth).then((cred) => cred.user))
      .then((user) => user.uid)
      .catch((err) => {
        session = null;
        throw err;
      });
  }
  return session;
}

export { collection, doc, getDoc, serverTimestamp, writeBatch };
