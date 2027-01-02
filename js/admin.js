import * as api from './backend.js?v=850d415c18';
import { me, forget, setItems, fullHistory, viewAs } from './store.js?v=850d415c18';
import { buildContent, emptyState, newTitle, timesTaken } from './core.js?v=850d415c18';
import { h, plural, day, pct, toast, ask, busy } from './dom.js?v=850d415c18';
import { weakPage, fullHistoryView, codeBox, missing } from './views.js?v=850d415c18';

export function uploadBox() {
  const input = h('input', { type: 'file', accept: '.json', multiple: true, id: 'files' }), out = h('p', { 'aria-live': 'polite' });
  return h('div.block', h('h2', 'Upload questions'),
    h('p', me.version ? `Last upload: ${day(me.version)}. Question বদলালে আবার upload দাও, user-দের history থাকবে।` : 'Site-এ এখনো কোনো question নেই।'),
    h('label', { htmlFor: 'files' }, 'data folder থেকে দুটো file একসঙ্গে select করো: english-sheets.json ও grammar-exams.json'), input,
    h('button.btn.main', { type: 'button', onclick: busy(async () => {
      const files = [...input.files];
      const pick = n => files.find(f => f.name.includes(n));
      if (!pick('english-sheets') || !pick('grammar-exams')) { out.textContent = 'দুটো file-ই লাগবে: english-sheets.json ও grammar-exams.json।'; return; }
      const [s, e] = await Promise.all([pick('english-sheets'), pick('grammar-exams')].map(async f => JSON.parse(await f.text())));
      const c = buildContent(s, e, Date.now());
      await api.putContent(c, (n, all) => { out.textContent = `Uploading: ${n}/${all}`; });
      await forget();
      toast(`Uploaded: ${c.counts.exam} exam questions, ${c.counts.sheet} sheet questions`);
      setTimeout(() => location.reload(), 1200);
    }) }, 'Upload'), out);
}

export async function adminPage() {
  const [users, prog] = await Promise.all([api.listUsers(), api.listProgress()]);
  const wait = users.filter(u => !u.approved), ok = users.filter(u => u.approved);
  const again = () => window.dispatchEvent(new Event('hashchange'));
  ok.sort((a, b) => (prog[b.uid]?.last || 0) - (prog[a.uid]?.last || 0));
  return h('section', h('h1', 'Admin'), h('a.btn.main', { href: '#/admin/new' }, 'Create set'),
    h('div.block', h('h2', `Waiting for approval (${wait.length})`),
      wait.length ? h('ul.rows', wait.map(u => h('li.user', h('div', h('b', u.name), h('span', u.email + (u.blocked ? ', access removed' : ''))),
        h('button.btn.main.small', { type: 'button', onclick: busy(async () => { await api.setApproved(u, true); toast(`${u.name} approved`); again(); }) }, 'Approve')))) : h('p', 'No one is waiting.')),
    h('div.block', h('h2', `Users (${ok.length})`), h('ul.rows', ok.map(u => {
      const p = prog[u.uid], n = p ? p.ok + p.wrong + p.skip : 0;
      return h('li', h('a', { href: '#/admin/' + u.uid }, h('b', u.name), h('span', u.email),
        h('span', p ? `${plural(p.attempts, 'exam')}, ${pct(p.ok, n)} ঠিক, ${plural(p.weak, 'weak rule')}, last ${day(p.last)}` : 'No exams yet')));
    }))),
    uploadBox());
}

export async function adminUser(uid) {
  const [u, st, sets] = await Promise.all([api.getUser(uid), api.loadState(uid), api.listSets(uid)]);
  if (!u) return missing('এই user নেই।');
  const state = st || emptyState(), atts = await fullHistory(state), again = () => window.dispatchEvent(new Event('hashchange'));
  return h('section', h('p.crumb', h('a', { href: '#/admin' }, 'Admin')), h('h1', u.name), h('p', u.email),
    h('div.row', h('a.btn.main', { href: '#/admin/new/' + uid }, `Create questions for ${u.name}`),
      uid !== me.user.uid && h('button.btn', { type: 'button', onclick: busy(async () => { await viewAs({ uid, name: u.name, email: u.email }); location.hash = '#/'; }) }, `View as ${u.name}`)),
    h('div.block', h('h2', 'Mistakes now'), await weakPage(state, u.name, atts)),
    h('div.block', h('h2', 'Full history'), h('p.hint', 'সব exam-এর প্রতিটা question: ঠিক, ভুল, স্কিপ। Set reset করলেও এখানে থাকে।'), await fullHistoryView(state, u.name, atts)),
    h('div.block', h('h2', 'Paste code'), h('p.hint', `Claude-এর দেওয়া code এখানে paste করলে ${u.name}-এর জন্য exam তৈরি হয়ে assign হয়ে যাবে।`),
      codeBox({ uid, state, onDone: s => { if (uid === me.user.uid) me.sets.unshift(s); again(); } }, api),
      sets.length > 0 && h('ul.rows', sets.map(s => h('li.user', h('div', h('b', newTitle(s.title)), h('span', `${plural(setItems(s).length, 'question')}, taken ${plural(timesTaken(state, 'set:' + s.id), 'time')}`)),
        h('button.btn.small', { type: 'button', onclick: busy(async () => { if (!await ask('Delete this set?', `"${s.title}" delete করলে এর নতুন question-গুলো আর দেখা যাবে না। ভুলের count থাকবে।`, 'Delete')) return; await api.deleteSet(s.id); if (uid === me.user.uid) me.sets = me.sets.filter(x => x.id !== s.id); again(); }) }, 'Delete'))))),
    uid !== me.user.uid && h('button.btn', { type: 'button', onclick: busy(async () => { if (!await ask('Remove access?', `${u.name} আর site-এ ঢুকতে পারবে না। History থাকবে।`, 'Remove access')) return; await api.setApproved({ ...u, uid }, false); location.hash = '#/admin'; }) }, 'Remove access'));
}
