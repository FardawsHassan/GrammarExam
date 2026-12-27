import * as api from './backend.js';
import { me, start, flush, forget, refreshSets } from './store.js';
import * as V from './views.js';
import { h, busy, explain, lookDialog } from './dom.js';

const main = document.getElementById('main'), nav = document.getElementById('nav');
let ready = false, turn = 0;

const routes = {
  '': async () => { await refreshSets(); return V.home(); }, exam: a => V.exam(a), set: a => V.set(a), practice: a => V.practice(a), result: a => V.result(a),
  weak: () => V.weakPage(), lesson: a => V.lesson(a), history: () => V.historyPage(),
  code: () => h('section', h('h1', 'কোড বসাও'), h('p', 'দুর্বলতা কপি করে Claude-এ দাও। Claude যে কোড দেবে সেটা এখানে বসালে তোমার জন্য আলাদা পরীক্ষা তৈরি হবে।'),
    V.codeBox({ uid: me.user.uid, state: me.state, onDone: s => { me.sets.unshift(s); location.hash = '#/set/' + s.id; } }, api)),
  admin: async a => { const A = await import('./admin.js'); if (me.admin && a?.startsWith('new')) return (await import('./maker.js')).makerPage(a.split('/')[1]);
    return me.admin ? (a ? A.adminUser(a) : A.adminPage()) : V.missing('এই পেজটা শুধু অ্যাডমিনের।'); },
};

function drawNav(on) {
  const link = (p, t) => h('a', { href: '#/' + p, 'aria-current': on === p ? 'page' : null }, t);
  nav.replaceChildren(link('', 'পরীক্ষা'), link('weak', 'দুর্বলতা'), link('history', 'হিস্টোরি'), me.admin ? link('admin', 'অ্যাডমিন') : '',
    h('button.link', { type: 'button', onclick: () => lookDialog(h('button.btn', { type: 'button', onclick: busy(async e => { const d = e.currentTarget.closest('dialog'); await forget(); await api.signOut(); d.close(); }) }, 'লগআউট')) }, 'সেটিংস'));
}

async function render() {
  if (!ready) return;
  const mine = ++turn, [name, ...rest] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  document.body.dataset.page = name || 'home';
  drawNav(name);
  const slow = setTimeout(() => { if (mine === turn) main.replaceChildren(h('p.loading', 'খুলছে…')); }, 150);
  let view;
  try { view = await (routes[name] || (() => V.missing('এই পেজটা নেই।')))(rest.join('/') || undefined); }
  catch (e) { console.error(e); view = h('section.empty', h('h1', 'পেজটা খোলা যায়নি'), h('p', explain(e)), h('button.btn.main', { type: 'button', onclick: render }, 'আবার চেষ্টা করো')); }
  clearTimeout(slow);
  if (mine !== turn) return;
  main.replaceChildren(view); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
window.addEventListener('online', () => { if (ready) flush(); });

const plain = (...kids) => { ready = false; turn++; nav.replaceChildren(); document.body.dataset.page = 'door'; main.replaceChildren(h('section.door', ...kids)); };
const out = () => h('button.link', { type: 'button', onclick: () => api.signOut() }, 'অন্য অ্যাকাউন্ট দিয়ে ঢোকো');

async function enter(user) {
  if (!user) {
    plain(h('h1', 'English Grammar পরীক্ষা'), h('p', 'পরীক্ষা দাও, কোন নিয়মে কয়বার ভুল হচ্ছে দেখো, আর ঠিক সেগুলোই আবার প্র্যাকটিস করো।'),
      h('button.btn.main', { type: 'button', onclick: busy(() => api.signIn()) }, 'Google দিয়ে ঢোকো'));
    return;
  }
  plain(h('p.loading', 'খুলছে…'));
  try {
    const s = await start(user);
    if (s === 'pending') plain(h('h1', 'অনুমোদনের অপেক্ষায়'), h('p', `${user.email} দিয়ে ঢুকেছ। অ্যাডমিন অনুমোদন দিলেই পরীক্ষা দিতে পারবে।`),
      h('button.btn.main', { type: 'button', onclick: busy(() => enter(user)) }, 'আবার দেখো'), out());
    else if (s === 'empty') plain(h('h1', 'সাইটে এখনো প্রশ্ন নেই'), me.admin ? (await import('./admin.js')).uploadBox() : h('p', 'অ্যাডমিন প্রশ্ন আপলোড দিলে পরীক্ষা শুরু করা যাবে।'), out());
    else { ready = true; render(); }
  } catch (e) { console.error(e); plain(h('h1', 'সাইটে ঢোকা যায়নি'), h('p', explain(e)), h('button.btn.main', { type: 'button', onclick: busy(() => enter(user)) }, 'আবার চেষ্টা করো'), out()); }
}
api.onUser(enter);
