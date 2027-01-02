// Every Firebase call lives here. All collections start with gx_. The one exception is appApproved,
// which only reads the signed-in reader's own approval from the MCQ Practice app.
import { firebaseConfig } from './config.js?v=850d415c18';
import {
  initializeApp, getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut,
  getFirestore, doc, getDoc, setDoc as fbSet, updateDoc as fbUpdate, deleteDoc as fbDelete, getDocs, collection, query, where, runTransaction as fbRun, serverTimestamp,
} from './vendor/firebase.js?v=850d415c18';
import { applyAttempt, applyReset, summary } from './core.js?v=850d415c18';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const read = async (...path) => { const s = await getDoc(doc(db, ...path)); return s.exists() ? s.data() : null; };
/** Every write goes through these four. While the admin looks at the site as a user (viewAs in store.js) all of them refuse. */
let locked = false;
export const lock = on => { locked = on; };
const write = fn => async (...a) => { if (locked) throw new Error('User view-এ কিছু save বা বদলানো যায় না।'); return fn(...a); };
const setDoc = write(fbSet), updateDoc = write(fbUpdate), deleteDoc = write(fbDelete), runTransaction = write(fbRun);
const parse = d => (d ? JSON.parse(d.data) : null);

export const onUser = cb => onAuthStateChanged(auth, u => cb(u && { uid: u.uid, email: u.email, name: u.displayName || u.email }));
export const signIn = () => signInWithPopup(auth, new GoogleAuthProvider().setCustomParameters({ prompt: 'select_account' }));
export const signOut = () => fbSignOut(auth);

/** Only the admin may read gx_admin, so a successful read is the answer. */
export async function isAdmin() {
  try { await getDoc(doc(db, 'gx_admin', 'check')); return true; }
  catch (e) { if (e.code === 'permission-denied') return false; throw e; }
}

export const getUser = uid => read('gx_users', uid);
export const createUser = (u, approved) => setDoc(doc(db, 'gx_users', u.uid), { email: u.email, name: u.name, approved, createdAt: serverTimestamp() });
/** Removing access also blocks, so that an approval in the app does not let the reader straight back in. */
export const setApproved = (u, approved) => updateDoc(doc(db, 'gx_users', u.uid), approved && !u.blocked ? { approved } : { approved, blocked: !approved });
const denied = e => { if (e.code === 'permission-denied') return false; throw e; };
/** Is this reader approved in the MCQ Practice app? "No" if the app's data is gone or closed. */
export const appApproved = email => read('approved_users', email).then(d => d?.added === true, denied);
/** Lets a reader who is approved in the app in without the admin. The Firestore rules check the approval again. */
export const approveSelf = (u, known) => (known ? updateDoc(doc(db, 'gx_users', u.uid), { approved: true }) : createUser(u, true)).then(() => true, denied);
export const listUsers = async () => (await getDocs(collection(db, 'gx_users'))).docs.map(d => ({ uid: d.id, ...d.data() }));
export const listProgress = async () => Object.fromEntries((await getDocs(collection(db, 'gx_progress'))).docs.map(d => [d.id, d.data()]));

export const getVersion = async () => (await read('gx_content', 'meta'))?.version || 0;
export const getContent = async id => parse(await read('gx_content', id));
export async function putContent({ version, docs }, onStep) {
  const ids = Object.keys(docs); let n = 0;
  for (const id of ids) { await setDoc(doc(db, 'gx_content', id), { data: JSON.stringify(docs[id]) }); onStep(++n, ids.length); }
  await setDoc(doc(db, 'gx_content', 'meta'), { version }); // last, so readers never see half an upload
}

export const loadState = async uid => parse(await read('gx_state', uid));
export const getAttempt = async id => parse(await read('gx_attempts', id));

/** Saves one attempt with the running counts, all or nothing. Returns the new counts. */
export const saveAttempt = (uid, att) => runTransaction(db, async tx => {
  const ref = doc(db, 'gx_state', uid);
  const snap = await tx.get(ref);
  const before = snap.exists() ? JSON.parse(snap.data().data) : null;
  if (before?.h.some(h => h.id === att.id)) return before;
  const after = applyAttempt(before, att);
  tx.set(ref, { data: JSON.stringify(after), updatedAt: serverTimestamp() });
  tx.set(doc(db, 'gx_progress', uid), summary(after));
  tx.set(doc(db, 'gx_attempts', att.id), { uid, data: JSON.stringify(att), createdAt: serverTimestamp() });
  return after;
});

/** Clears one set from the running counts. The saved attempts themselves are not touched. */
export const resetSet = (uid, name, atts) => runTransaction(db, async tx => {
  const ref = doc(db, 'gx_state', uid);
  const snap = await tx.get(ref);
  const after = applyReset(snap.exists() ? JSON.parse(snap.data().data) : null, name, atts, Date.now());
  tx.set(ref, { data: JSON.stringify(after), updatedAt: serverTimestamp() });
  tx.set(doc(db, 'gx_progress', uid), summary(after));
  return after;
});

export const listSets = async uid => (await getDocs(query(collection(db, 'gx_sets'), where('uid', '==', uid)))).docs
  .map(d => ({ id: d.id, ...JSON.parse(d.data().data) })).sort((a, b) => b.at - a.at);
export const getSet = async id => { const d = await read('gx_sets', id); return d && { id, ...JSON.parse(d.data) }; };
export const createSet = (uid, id, set) => setDoc(doc(db, 'gx_sets', id), { uid, data: JSON.stringify(set), createdAt: serverTimestamp() });
export const deleteSet = id => deleteDoc(doc(db, 'gx_sets', id));
