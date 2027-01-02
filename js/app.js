import * as api from './backend.js?v=f81b131fb5';
import { me, start, flush, forget, refreshSets, duePersonal, leaveView } from './store.js?v=f81b131fb5';
import * as V from './views.js?v=f81b131fb5';
import { adminPage, adminUser, uploadBox } from './admin.js?v=f81b131fb5';
import { makerPage } from './maker.js?v=f81b131fb5';
import { h, busy, explain, lookDialog } from './dom.js?v=f81b131fb5';

const main = document.getElementById('main'), nav = document.getElementById('nav');
let ready = false, turn = 0;

const routes = {
  '': async () => { await refreshSets(); await duePersonal(); return V.home(); }, exam: a => V.exam(a), set: a => V.set(a), topics: () => V.topicsPage(), topic: a => V.topic(a), practice: a => V.practice(a), result: a => V.result(a),
  weak: () => V.weakPage(), lesson: a => V.lesson(a), history: () => V.historyPage(),
  code: () => h('section', h('h1', 'Paste code'), h('p', 'Weak areas copy করে Claude-এ দাও। Claude যে code দেবে সেটা এখানে paste করলে তোমার জন্য আলাদা exam তৈরি হবে।'),
    V.codeBox({ uid: me.user.uid, state: me.state, onDone: s => { me.sets.unshift(s); location.hash = '#/set/' + s.id; } }, api)),
  admin: a => { if (me.admin && a?.startsWith('new')) return makerPage(a.split('/')[1]);
    return me.admin ? (a ? adminUser(a) : adminPage()) : V.missing('এই page শুধু Admin-এর জন্য।'); },
};

function drawNav(on) {
  const link = (p, t) => h('a', { href: '#/' + p, 'aria-current': on === p ? 'page' : null }, t);
  document.getElementById('viewing')?.remove();
  document.body.toggleAttribute('data-viewing', me.viewing);
  if (me.viewing) nav.before(h('div', { id: 'viewing' }, h('span', 'Viewing as ', h('b', me.user.name)), h('small', 'Read only'), h('a', { href: '#/admin/' + me.user.uid }, 'Exit')));
  nav.replaceChildren(link('', 'Exams'), link('weak', 'Weak areas'), link('history', 'History'), me.admin ? link('admin', 'Admin') : '',
    h('button.link', { type: 'button', onclick: () => lookDialog(!me.viewing && h('button.btn', { type: 'button', onclick: busy(async e => { const d = e.currentTarget.closest('dialog'); await forget(); await api.signOut(); d.close(); }) }, 'Log out')) }, 'Settings'));
}

async function render() {
  if (!ready) return;
  const mine = ++turn, [name, ...rest] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  if (name === 'admin') leaveView(); // the way out of a user's view
  document.body.dataset.page = name || 'home';
  drawNav(name === 'topics' ? '' : name);
  const slow = setTimeout(() => { if (mine === turn) main.replaceChildren(spinner()); }, 150);
  let view;
  try { view = await (routes[name] || (() => V.missing('এই page-টা নেই।')))(rest.join('/') || undefined); }
  catch (e) { console.error(e); view = h('section.empty', h('h1', 'Page খোলা যায়নি'), h('p', explain(e)), h('button.btn.main', { type: 'button', onclick: render }, 'Try again')); }
  clearTimeout(slow);
  if (mine !== turn) return;
  main.replaceChildren(view); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
window.addEventListener('online', () => { if (ready) flush(); });

const spinner = () => h('div.loading', { role: 'status', 'aria-label': 'Loading' });
const plain = (...kids) => { ready = false; turn++; document.getElementById('viewing')?.remove(); nav.replaceChildren(); document.body.dataset.page = 'door'; main.replaceChildren(h('section.door', ...kids)); };
const out = () => h('button.link', { type: 'button', onclick: () => api.signOut() }, 'Use another account');

async function enter(user) {
  if (!user) {
    plain(h('h1', 'English grammar exams'), h('p', 'Exam দাও, কোন rule-এ কয়বার ভুল হচ্ছে দেখো, আর ঠিক সেগুলোই আবার practice করো।'),
      h('button.btn.main', { type: 'button', onclick: busy(() => api.signIn()) }, 'Sign in with Google'));
    return;
  }
  plain(); main.replaceChildren(spinner());
  try {
    const s = await start(user);
    if (s === 'pending') plain(h('h1', 'Waiting for approval'), h('p', `${user.email} দিয়ে login করেছ। Admin approve করলেই exam দিতে পারবে।`),
      h('button.btn.main', { type: 'button', onclick: busy(() => enter(user)) }, 'Check again'), out());
    else if (s === 'empty') plain(h('h1', 'No questions yet'), me.admin ? uploadBox() : h('p', 'Admin question upload করলে exam শুরু করা যাবে।'), out());
    else { ready = true; render(); }
  } catch (e) { console.error(e); plain(h('h1', 'Login করা যায়নি'), h('p', explain(e)), h('button.btn.main', { type: 'button', onclick: busy(() => enter(user)) }, 'Try again'), out()); }
}
api.onUser(enter);
