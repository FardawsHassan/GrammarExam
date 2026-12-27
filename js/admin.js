import * as api from './backend.js';
import { me, forget, setItems } from './store.js';
import { buildContent, emptyState, timesTaken } from './core.js';
import { h, bn, day, pct, toast, ask, busy } from './dom.js';
import { weakPage, historyPage, codeBox, missing } from './views.js';

export function uploadBox() {
  const input = h('input', { type: 'file', accept: '.json', multiple: true, id: 'files' }), out = h('p', { 'aria-live': 'polite' });
  return h('div.block', h('h2', 'প্রশ্ন আপলোড'),
    h('p', me.version ? `এখন আছে ${day(me.version)}-এর প্রশ্ন। প্রশ্ন বদলালে আবার আপলোড দাও, ইউজারদের হিস্টোরি থাকবে।` : 'সাইটে এখনো প্রশ্ন নেই।'),
    h('label', { htmlFor: 'files' }, 'data ফোল্ডার থেকে দুটো ফাইলই একসঙ্গে বেছে নাও: english-sheets.json ও grammar-exams.json'), input,
    h('button.btn.main', { type: 'button', onclick: busy(async () => {
      const files = [...input.files];
      const pick = n => files.find(f => f.name.includes(n));
      if (!pick('english-sheets') || !pick('grammar-exams')) { out.textContent = 'দুটো ফাইলই লাগবে: english-sheets.json ও grammar-exams.json।'; return; }
      const [s, e] = await Promise.all([pick('english-sheets'), pick('grammar-exams')].map(async f => JSON.parse(await f.text())));
      const c = buildContent(s, e, Date.now());
      await api.putContent(c, (n, all) => { out.textContent = `আপলোড হচ্ছে: ${bn(n)}/${bn(all)}`; });
      await forget();
      toast(`${bn(c.counts.exam)}টি পরীক্ষার প্রশ্ন আর ${bn(c.counts.sheet)}টি শিটের প্রশ্ন উঠেছে`);
      setTimeout(() => location.reload(), 1200);
    }) }, 'আপলোড করো'), out);
}

export async function adminPage() {
  const [users, prog] = await Promise.all([api.listUsers(), api.listProgress()]);
  const wait = users.filter(u => !u.approved), ok = users.filter(u => u.approved);
  const again = () => window.dispatchEvent(new Event('hashchange'));
  ok.sort((a, b) => (prog[b.uid]?.last || 0) - (prog[a.uid]?.last || 0));
  return h('section', h('h1', 'অ্যাডমিন'), h('a.btn.main', { href: '#/admin/new' }, 'নতুন সেট বানাও'),
    h('div.block', h('h2', `অনুমোদনের অপেক্ষায় (${bn(wait.length)})`),
      wait.length ? h('ul.rows', wait.map(u => h('li.user', h('div', h('b', u.name), h('span', u.email)),
        h('button.btn.main.small', { type: 'button', onclick: busy(async () => { await api.setApproved(u.uid, true); toast(`${u.name} এখন ঢুকতে পারবে`); again(); }) }, 'অনুমোদন দাও')))) : h('p', 'কেউ অপেক্ষায় নেই।')),
    h('div.block', h('h2', `ইউজার (${bn(ok.length)})`), h('ul.rows', ok.map(u => {
      const p = prog[u.uid], n = p ? p.ok + p.wrong + p.skip : 0;
      return h('li', h('a', { href: '#/admin/' + u.uid }, h('b', u.name), h('span', u.email),
        h('span', p ? `${bn(p.attempts)}টি পরীক্ষা, ${pct(p.ok, n)} ঠিক, ${bn(p.weak)}টি নিয়মে ভুল, শেষ ${day(p.last)}` : 'এখনো পরীক্ষা দেয়নি')));
    }))),
    uploadBox());
}

export async function adminUser(uid) {
  const [u, st, sets] = await Promise.all([api.getUser(uid), api.loadState(uid), api.listSets(uid)]);
  if (!u) return missing('এই ইউজার নেই।');
  const state = st || emptyState(), again = () => window.dispatchEvent(new Event('hashchange'));
  return h('section', h('p.crumb', h('a', { href: '#/admin' }, 'অ্যাডমিন')), h('h1', u.name), h('p', u.email),
    h('a.btn.main', { href: '#/admin/new/' + uid }, `${u.name}-এর জন্য প্রশ্ন বানাও`),
    h('div.block', h('h2', 'দুর্বলতা'), weakPage(state, u.name, false)),
    h('div.block', h('h2', 'কোড বসাও'), h('p', `Claude-এর দেওয়া কোড এখানে বসালে ${u.name}-এর হোম পেজে পরীক্ষাটা চলে আসবে।`),
      codeBox({ uid, state, onDone: s => { if (uid === me.user.uid) me.sets.unshift(s); again(); } }, api),
      sets.length > 0 && h('ul.rows', sets.map(s => h('li.user', h('div', h('b', s.title), h('span', `${bn(setItems(s).length)} প্রশ্ন, ${bn(timesTaken(state, 'set:' + s.id))} বার দেওয়া`)),
        h('button.btn.small', { type: 'button', onclick: busy(async () => { if (!await ask('সেটটা মুছবে?', `"${s.title}" মুছলে এর নতুন প্রশ্নগুলো আর দেখা যাবে না। ভুলের গোনা থাকবে।`, 'মুছে ফেলো')) return; await api.deleteSet(s.id); if (uid === me.user.uid) me.sets = me.sets.filter(x => x.id !== s.id); again(); }) }, 'মুছো'))))),
    h('div.block', h('h2', 'হিস্টোরি'), historyPage(state, false)),
    uid !== me.user.uid && h('button.btn', { type: 'button', onclick: busy(async () => { if (!await ask('অনুমোদন তুলে নেবে?', `${u.name} আর সাইটে ঢুকতে পারবে না। হিস্টোরি থাকবে।`, 'তুলে নাও')) return; await api.setApproved(uid, false); location.hash = '#/admin'; }) }, 'অনুমোদন তুলে নাও'));
}
