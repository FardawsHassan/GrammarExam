// The signed-in user's data, and question lookup with a cache on the device.
import * as api from './backend.js?v=322b08bb42';
import { applyAttempt, buildPersonal, docFor, emptyState, hash, live, newTitle, sheetDocId } from './core.js?v=322b08bb42';

export const me = { user: null, admin: false, state: emptyState(), sets: [], index: null, version: 0 };

// ---------- device cache (IndexedDB; the site still works without it) ----------
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('gx', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('c');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const idb = async (mode, fn) => {
  try {
    const db = await open();
    return await new Promise((ok, no) => { const r = fn(db.transaction('c', mode).objectStore('c')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  } catch { return undefined; }
};
const mem = new Map();
export async function content(id) {
  const key = me.version + ':' + id;
  if (!mem.has(key)) mem.set(key, (async () => {
    const hit = await idb('readonly', s => s.get(key));
    if (hit) return hit;
    const fresh = await api.getContent(id);
    if (!fresh) throw new Error('Question পাওয়া যায়নি (' + id + ')');
    idb('readwrite', s => s.put(fresh, key));
    return fresh;
  })().catch(e => { mem.delete(key); throw e; }));
  return mem.get(key);
}
export async function forget() { mem.clear(); await idb('readwrite', s => s.clear()); }

// ---------- questions ----------
/** Questions in the order asked. An id like "<set>/N1" belongs to a custom set. */
export async function questions(ids) {
  const need = new Set(), setIds = new Set();
  for (const id of ids) { if (id.includes('/')) setIds.add(id.split('/')[0]); else { const d = docFor(id, me.index); if (d) need.add(d); } }
  const map = new Map();
  await Promise.all([...need].map(async d => { for (const q of await content(d)) map.set(q.id, q); }));
  await Promise.all([...setIds].map(async sid => {
    const s = me.sets.find(x => x.id === sid) || await api.getSet(sid);
    for (const q of s?.extra || []) map.set(sid + '/' + q.id, { ...q, id: sid + '/' + q.id });
  }));
  return ids.map(id => map.get(id)).filter(Boolean);
}
let setsAt = 0;
const mySets = async uid => (await api.listSets(uid)).map(s => ({ ...s, title: newTitle(s.title) }));
/** Picks up sets the admin added while the page was open. */
export async function refreshSets(now) {
  if (!now && Date.now() - setsAt < 60000) return;
  try { me.sets = await mySets(me.user.uid); setsAt = Date.now(); } catch { /* keep the old list */ }
}
export const setItems = s => [...s.items, ...s.extra.map(q => s.id + '/' + q.id)];
export async function sheetRule(g) {
  const r = me.index.g[g].r;
  const ids = Object.keys(me.index.g).filter(k => me.index.g[k].r === r);
  const docs = [...new Set(ids.map(sheetDocId))];
  const all = (await Promise.all(docs.map(content))).flat();
  return all.filter(q => ids.includes(q.id));
}

// ---------- local drafts and unsent results ----------
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const uk = k => `gx:${me.user.uid}:${k}`;
export const draft = {
  get: key => ls.get(uk('d:' + key), null),
  set: (key, d) => ls.set(uk('d:' + key), d),
  del: key => ls.del(uk('d:' + key)),
  all() {
    const p = uk('d:'), out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p)) out.push({ key: k.slice(p.length), ...ls.get(k, {}) }); } } catch { /* ignore */ }
    return out.sort((a, b) => b.at - a.at);
  },
};

export const unsent = () => ls.get(uk('queue'), []);
let flushing = null;
export function flush() {
  return (flushing ||= (async () => {
    try {
      for (let q = unsent(); q.length; q = unsent()) {
        const saved = await api.saveAttempt(me.user.uid, q[0]);
        const rest = unsent().filter(a => a.id !== q[0].id);
        ls.set(uk('queue'), rest);
        me.state = rest.reduce((s, a) => applyAttempt(s, a), saved);
      }
      return true;
    } catch (e) { console.warn('sync', e); return false; }
    // .finally runs later, never before the assignment above, even when the queue is empty.
  })().finally(() => { flushing = null; }));
}
const recent = new Map();
export async function finish(att) {
  ls.set(uk('queue'), [...unsent(), att]);
  me.state = applyAttempt(me.state, att);
  recent.set(att.id, att);
  return flush();
}
export async function attempt(id) {
  if (!recent.has(id)) {
    const a = unsent().find(x => x.id === id) || await api.getAttempt(id);
    if (!a) return null;
    recent.set(id, a);
  }
  return recent.get(id);
}

/** Every finished exam of one user with all its answers, oldest first. Sets that were reset are included.
    A saved result never changes, so it is kept on this device after the first read. */
export async function fullHistory(state) {
  const out = [];
  for (let i = 0; i < state.h.length; i += 20) out.push(...await Promise.all(state.h.slice(i, i + 20).map(async row => {
    let a = await idb('readonly', s => s.get('att:' + row.id));
    if (!a) { a = await attempt(row.id); if (a) idb('readwrite', s => s.put(a, 'att:' + row.id)); }
    return { ...row, items: a?.items || [] };
  })));
  return out;
}

// ---------- the personalized exam of a sheet ----------
/** Where a reader stands with one sheet: how much of Set A is done, and the personalized exam made from it. */
export function personalOf(step) {
  const keys = me.index.exams.filter(e => e.step === step && e.set === 'A').map(e => e.key);
  const done = live(me.state), last = keys.map(k => done.findLast(x => x.key === k)).filter(Boolean);
  const round = hash(last.map(x => x.id).join()).toString(36);
  const mine = me.sets.filter(s => s.auto?.step === step && s.at > (me.state.z?.[step + 'A'] || 0)).sort((a, b) => b.auto.n - a.auto.n || a.auto.part - b.auto.part);
  return {
    total: keys.length, done: last.length, ready: last.length === keys.length, last, round,
    missed: last.reduce((n, x) => n + x.wrong + x.skip, 0),
    n: mine[0]?.auto.n || 0, sets: mine.filter(s => s.auto.n === mine[0].auto.n), old: mine.length > 0 && mine[0].auto.round !== round,
  };
}
/** Makes the personalized exam from the latest answers to every Set A exam of the sheet. */
export async function makePersonal(step) {
  await refreshSets(true); // another device may have made it already
  const p = personalOf(step);
  if (!p.ready || !p.missed || (p.sets.length && !p.old)) return;
  const atts = await Promise.all(p.last.map(x => attempt(x.id)));
  if (atts.some(a => !a)) throw new Error('Set A-র result পাওয়া যায়নি');
  const missed = atts.flatMap(a => a.items.filter(i => i.res !== 'r').map(i => i.g));
  const parts = buildPersonal(missed, me.index, hash(me.user.uid + p.round)), at = Date.now(), n = p.n + 1;
  const made = parts.map((items, i) => ({
    id: `${me.user.uid}-s${step}-${p.round}-${i + 1}`, items, extra: [], at, auto: { step, round: p.round, n, part: i + 1, parts: parts.length },
    title: `Sheet ${step}, Personalized exam${n > 1 ? ' ' + n : ''}${parts.length > 1 ? `, Part ${i + 1}` : ''}`,
  }));
  await Promise.all(made.map(({ id, ...set }) => api.createSet(me.user.uid, id, set)));
  me.sets.unshift(...made);
}
/** Called before a page that shows personalized exams: makes any that is due. A failure is only noted, the page offers a button. */
export async function duePersonal() {
  for (const step of [1, 2, 3, 4]) {
    const p = personalOf(step);
    if (p.ready && p.missed && !p.sets.length) try { await makePersonal(step); } catch (e) { console.warn('personalized exam', e); }
  }
}

/** Makes a set look untouched again. Resetting Set A also clears the personalized exam made from it. */
export async function resetSet(step, set) {
  if (!await flush()) throw new Error('Internet নেই। Result save হওয়ার পর reset করা যাবে।');
  const keys = new Set(me.index.exams.filter(e => e.step === step && e.set === set).map(e => e.key));
  if (set === 'A') for (const s of me.sets) if (s.auto?.step === step) keys.add('set:' + s.id);
  const state = await api.loadState(me.user.uid) || emptyState(); // another device may have added results
  const atts = await Promise.all(live(state).filter(x => keys.has(x.key)).map(x => attempt(x.id)));
  if (atts.some(a => !a)) throw new Error('পুরোনো result পাওয়া যায়নি');
  me.state = await api.resetSet(me.user.uid, step + set, atts);
  keys.forEach(draft.del);
}

export async function start(user) {
  Object.assign(me, { user, admin: false, state: emptyState(), sets: [], index: null, version: 0 });
  recent.clear();
  const [admin, rec] = await Promise.all([api.isAdmin(), api.getUser(user.uid)]);
  me.admin = admin;
  let ok = admin || rec?.approved === true;
  if (!ok && !rec?.blocked && await api.appApproved(user.email)) ok = await api.approveSelf(user, !!rec);
  if (!rec && (admin || !ok)) await api.createUser(user, admin);
  if (!ok) return 'pending';
  const [version, state, sets] = await Promise.all([api.getVersion(), api.loadState(user.uid), mySets(user.uid)]);
  me.version = version; me.sets = sets; setsAt = Date.now();
  me.state = unsent().reduce((s, a) => applyAttempt(s, a), state || emptyState());
  if (!version) return 'empty';
  me.index = await content('index');
  flush();
  return 'ready';
}
