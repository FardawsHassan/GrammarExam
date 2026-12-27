import { me, content, questions, setItems, sheetRule, draft, unsent, finish, flush, attempt } from './store.js';
import * as C from './core.js';
import { h, bn, clock, day, pct, newId, toast, copy, ask, busy, lookDialog } from './dom.js';

const go = path => { location.hash = '#/' + path; };
const ruleName = g => { const x = me.index.g[g]; return x ? me.index.rules[x.r] : ['', '']; };
const where = g => { const x = me.index.g[g]; return x ? `${g}, শিটের ধাপ ${bn(x.s)}, পাতা ${bn(x.p)}` : g; };
const examTitle = x => `ধাপ ${bn(x.step)}, সেট ${x.set}, পরীক্ষা ${bn(x.exam)}`;
const shortId = id => id.split('/').pop();
export const counts = c => h('span.counts', [['w', 'ভুল'], ['s', 'স্কিপ'], ['r', 'ঠিক']].map(([k, t]) => c[k] > 0 && h('b.' + k, `${t} ${bn(c[k])}`)));

// ---------- home ----------
export function home() {
  const st = me.state, weak = C.weakList(st).length, drafts = draft.all();
  const nameOf = key => { const x = me.index.exams.find(e => e.key === key); return x ? examTitle(x) : me.sets.find(s => 'set:' + s.id === key)?.title || (key === 'practice' ? 'দুর্বলতার প্র্যাকটিস' : ''); };
  const pathOf = key => key === 'practice' ? 'practice' : key.startsWith('set:') ? 'set/' + key.slice(4) : 'exam/' + key;
  const best = key => { const a = st.h.filter(x => x.key === key); return a.length ? Math.max(...a.map(x => x.ok / x.total)) : null; };
  const cell = x => {
    const n = C.timesTaken(st, x.key), b = best(x.key);
    return h('a.cell' + (n ? '.done' : ''), { href: '#/exam/' + x.key, 'aria-label': `${examTitle(x)}, ${bn(x.n)} প্রশ্ন, ${n ? bn(n) + ' বার দেওয়া' : 'এখনো দেওয়া হয়নি'}` },
      h('i.bub', bn(x.exam)), h('span', n ? `${bn(n)} বার, ${pct(b, 1)}` : `${bn(x.n)} প্রশ্ন`));
  };
  const setNote = { A: 'পুরো শিট একবার', B: 'পুরো শিট আরেকবার', C: 'বাড়তি প্রশ্ন' };
  const steps = ['সবচেয়ে জরুরি', 'জরুরি', 'মাঝারি', 'সময় থাকলে'];
  return h('section',
    unsent().length > 0 && h('p.notice', `${bn(unsent().length)}টি রেজাল্ট এখনো অনলাইনে জমা হয়নি, এই ডিভাইসে আছে। `,
      h('button.link', { onclick: busy(async () => { toast(await flush() ? 'রেজাল্ট জমা হয়েছে' : 'এখনো ইন্টারনেট পাওয়া যাচ্ছে না', false); window.dispatchEvent(new Event('hashchange')); }) }, 'আবার চেষ্টা করো')),
    h('div.due',
      h('div', h('h1', weak ? `${bn(weak)}টি নিয়মে ভুল হচ্ছে` : 'পরীক্ষা দাও, ভুলগুলো এখানে জমবে'),
        h('p', weak ? 'সবচেয়ে বেশি ভুল হওয়া নিয়মগুলো থেকে ২০টি প্রশ্ন।' : 'ধাপ ১, সেট A দিয়ে শুরু করো।')),
      weak ? h('a.btn.main', { href: '#/practice' }, 'প্র্যাকটিস শুরু') : h('a.btn.main', { href: '#/exam/1A-1' }, 'প্রথম পরীক্ষা')),
    drafts.length > 0 && h('div.block', h('h2', 'অসমাপ্ত'), h('ul.rows', drafts.map(d => nameOf(d.key) && h('li',
      h('a', { href: '#/' + pathOf(d.key) }, h('b', nameOf(d.key)), h('span', `${bn(Object.keys(d.picks || {}).length)}টির উত্তর দেওয়া`)))))),
    me.sets.length > 0 && h('div.block', h('h2', 'তোমার জন্য বানানো'), h('ul.rows', me.sets.map(s => {
      const n = C.timesTaken(st, 'set:' + s.id);
      return h('li', h('a', { href: '#/set/' + s.id }, h('b', s.title), h('span', `${bn(setItems(s).length)} প্রশ্ন, ${n ? bn(n) + ' বার দেওয়া' : 'নতুন'}`)));
    }))),
    [1, 2, 3, 4].map(step => h('div.block.step', h('h2', `ধাপ ${bn(step)}`, h('small', steps[step - 1])),
      ['A', 'B', 'C'].map(set => h('div.line', h('div.set', h('b', 'সেট ' + set), h('small', setNote[set])),
        h('div.cells', me.index.exams.filter(x => x.step === step && x.set === set).map(cell)))))));
}

// ---------- a question with its answer explained ----------
/** Notes pack several examples into one line with " · "; each one gets its own line here. */
const noteLines = n => n.map(x => { const p = x.split(' · '); return p.length > 1 ? h('ul', p.map(t => h('li', t))) : h('p', x); });
const lookBtn = () => h('button.btn.small', { type: 'button', title: 'লেখার আকার ও রং', 'aria-label': 'লেখার আকার ও রং', onclick: () => lookDialog() }, 'অ+');
export function solved(q, pick, { no, open } = {}) {
  const res = pick === undefined ? null : !pick ? 's' : pick === q.a ? 'r' : 'w';
  const c = me.state.q[q.id];
  return h('article.q.solved' + (res ? '.' + res : ''), { id: 'q-' + q.id },
    h('header', h('span.no', no ? bn(no) : q.id), res && h('span.tag.' + res, { w: 'ভুল', s: 'স্কিপ', r: 'ঠিক' }[res]),
      no && h('span.id', shortId(q.id)), q.s && q.s !== 'নতুন' && h('span.src', q.s),
      C.misses(c) > 1 && h('span.src', `এ পর্যন্ত ${bn(C.misses(c))} বার ভুল বা স্কিপ`)),
    h('p.text', q.q),
    h('ol.opts', q.o.map((o, i) => {
      const L = C.LETTERS[i], right = L === q.a, mine = L === pick;
      return h('li' + (right ? '.right' : '') + (mine && !right ? '.mine' : ''), h('i.bub', L), h('span', o),
        right ? h('em', mine ? 'তোমার উত্তর, সঠিক' : 'সঠিক') : mine && h('em', 'তোমার উত্তর'));
    })),
    q.w && h('p.why', h('b', 'কারণ: '), q.w),
    q.n?.length > 0 && h('details.note', { open: res !== 'r' }, h('summary', 'নিয়মটা মনে রাখো'), noteLines(q.n)),
    open !== false && h('a.sheet', { href: '#/lesson/' + q.g }, `শিটে দেখো: ${where(q.g)}`));
}

// ---------- taking an exam ----------
function runner({ key, kind, title, qs, back }) {
  const d = draft.get(key) || { picks: {}, ms: 0, at: Date.now() };
  const picks = d.picks;
  let last = Date.now(), over = false;
  const save = () => { if (!over) draft.set(key, { picks, ms: d.ms, at: Date.now() }); };
  const time = h('span.time', clock(d.ms)), done = h('span'), prog = h('i');
  const tick = setInterval(() => {
    if (!root.isConnected) { clearInterval(tick); return; }
    const now = Date.now(); if (!document.hidden) d.ms += Math.min(now - last, 2000); last = now;
    time.textContent = clock(d.ms); if (Object.keys(picks).length && now % 10000 < 1000) save();
  }, 1000);
  const map = h('div.map', qs.map((q, i) => h('button.bub', { type: 'button', 'aria-label': `প্রশ্ন ${bn(i + 1)}`, onclick: () => { root.classList.remove('mapopen'); document.getElementById('q-' + q.id).scrollIntoView({ block: 'start' }); } }, bn(i + 1))));
  const sync = () => {
    const n = Object.keys(picks).length;
    done.textContent = `${bn(n)}/${bn(qs.length)}`; prog.style.width = n / qs.length * 100 + '%';
    qs.forEach((q, i) => map.children[i].classList.toggle('on', !!picks[q.id]));
  };
  const submit = busy(async () => {
    const left = qs.length - Object.keys(picks).length;
    if (!await ask('পরীক্ষা জমা দেবে?', left ? `${bn(left)}টি প্রশ্নের উত্তর দাওনি। এগুলো স্কিপ হিসেবে ভুলের তালিকায় যাবে।` : 'সব প্রশ্নের উত্তর দেওয়া হয়েছে।', 'জমা দাও')) return;
    over = true; clearInterval(tick);
    const att = { id: newId(), kind, key, title, ms: d.ms, at: Date.now(), ...C.mark(qs, picks) };
    draft.del(key);
    const sent = await finish(att);
    if (!sent) toast('ইন্টারনেট নেই। রেজাল্ট এই ডিভাইসে রাখা আছে, পরে নিজে জমা হবে।');
    location.replace('#/result/' + att.id);
  });
  const root = h('section.exam',
    h('div.bar', h('a.back', { href: '#/' + (back || ''), 'aria-label': 'ফিরে যাও, উত্তর জমা থাকবে' }, 'বের হও'), h('b', title), time,
      h('button.btn.small.mapbtn', { type: 'button', onclick: () => root.classList.toggle('mapopen') }, done), lookBtn(), h('button.btn.main.small', { type: 'button', onclick: submit }, 'জমা দাও'), h('div.prog', { 'aria-hidden': 'true' }, prog)),
    h('div.paper',
      h('div.list', h('p.crumb.phone', title), qs.map((q, i) => h('fieldset.q', { id: 'q-' + q.id },
        h('legend', h('span.no', bn(i + 1)), h('span.id', shortId(q.id)), q.s && q.s !== 'নতুন' && h('span.src', q.s)),
        h('p.text', q.q),
        h('div.opts', q.o.map((o, k) => {
          const L = C.LETTERS[k];
          const input = h('input', { type: 'radio', name: q.id, value: L, checked: picks[q.id] === L });
          input.addEventListener('change', () => { picks[q.id] = L; save(); sync(); });
          // A second tap on the chosen bubble clears it.
          input.addEventListener('click', () => { if (input.was) { input.checked = false; input.was = false; delete picks[q.id]; save(); sync(); } else { root.querySelectorAll(`input[name="${CSS.escape(q.id)}"]`).forEach(x => { x.was = false; }); input.was = true; } });
          input.was = picks[q.id] === L;
          return h('label', input, h('i.bub', L), h('span', o));
        })))),
      h('button.btn.main', { type: 'button', onclick: submit }, 'পরীক্ষা জমা দাও')),
      h('aside', h('h2', 'উত্তরপত্র'), map)));
  sync();
  return root;
}
export async function exam(key) {
  const x = me.index.exams.find(e => e.key === key);
  if (!x) return missing('এই নামে কোনো পরীক্ষা নেই।');
  return runner({ key, kind: 'exam', title: examTitle(x), qs: await content('exam_' + key) });
}
export async function set(id) {
  const s = me.sets.find(x => x.id === id);
  if (!s) return missing('এই সেটটা আর নেই।');
  return runner({ key: 'set:' + id, kind: 'set', title: s.title, qs: await questions(setItems(s)) });
}
export const missing = text => h('section.empty', h('h1', text), h('a.btn', { href: '#/' }, 'পরীক্ষার তালিকায় যাও'));

// ---------- practice: one question at a time, answer shown at once ----------
export async function practice(only) {
  const saved = !only && draft.get('practice');
  const d = saved || { ids: C.buildPractice(me.state, me.index, { only: only?.split(','), size: only ? 40 : 20 }), picks: {}, pos: 0, ms: 0, at: Date.now() };
  if (!d.ids.length) return missing('এখনো কোনো ভুল জমা হয়নি। আগে একটা পরীক্ষা দাও।');
  const qs = await questions(d.ids);
  let t = Date.now();
  const save = () => draft.set('practice', { ...d, at: Date.now() });
  const box = h('div'), count = h('span');
  const end = busy(async () => {
    // Only questions that were actually shown are counted.
    const shown = qs.slice(0, d.pos);
    draft.del('practice');
    if (!shown.length) { go(''); return; }
    const att = { id: newId(), kind: 'practice', key: 'practice', title: 'দুর্বলতার প্র্যাকটিস', ms: d.ms, at: Date.now(), ...C.mark(shown, d.picks) };
    if (!await finish(att)) toast('ইন্টারনেট নেই। রেজাল্ট এই ডিভাইসে রাখা আছে, পরে নিজে জমা হবে।');
    location.replace('#/result/' + att.id);
  });
  const show = () => {
    const q = qs[d.pos];
    count.textContent = `${bn(d.pos + 1)}/${bn(qs.length)}`;
    t = Date.now();
    const answer = pick => {
      d.ms += Math.min(Date.now() - t, 180000);
      if (pick) d.picks[q.id] = pick;
      d.pos++; save();
      const next = h('button.btn.main', { type: 'button', onclick: d.pos < qs.length ? show : end }, d.pos < qs.length ? 'পরের প্রশ্ন' : 'রেজাল্ট দেখো');
      box.replaceChildren(solved(q, pick, { no: d.pos }), next);
      next.focus({ preventScroll: true });
    };
    const [topic, rule] = ruleName(q.g);
    box.replaceChildren(h('article.q', h('header', h('span.no', bn(d.pos + 1)), h('span.id', shortId(q.id)), h('span.src', `${topic}, ${rule}`)),
      h('p.text', q.q),
      h('div.opts', q.o.map((o, k) => h('button.opt', { type: 'button', onclick: () => answer(C.LETTERS[k]) }, h('i.bub', C.LETTERS[k]), h('span', o))))),
      h('button.btn', { type: 'button', onclick: () => answer('') }, 'পারি না, উত্তর দেখাও'));
    window.scrollTo(0, 0);
  };
  if (d.pos >= qs.length) d.pos = qs.length - 1;
  show();
  return h('section.practice', h('div.bar', h('a.back', { href: '#/' }, 'বের হও'), h('b', 'দুর্বলতার প্র্যাকটিস'), count,
    lookBtn(), h('button.btn.small', { type: 'button', onclick: end }, 'এখানেই শেষ')), box);
}

// ---------- result ----------
export async function result(id) {
  const a = await attempt(id);
  if (!a) return missing('এই রেজাল্টটা পাওয়া যায়নি।');
  const qs = await questions(a.items.map(i => i.id));
  const by = new Map(a.items.map(i => [i.id, i]));
  const list = h('div.list'), has = r => qs.filter(q => by.get(q.id).res === r), wrong = has('w'), skip = has('s');
  const nth = new Map(a.items.map((it, i) => [it.id, i + 1]));
  const fill = some => list.replaceChildren(...some.map(q => solved(q, by.get(q.id).pick, { no: nth.get(q.id) })));
  const first = wrong.length ? wrong : skip.length ? skip : qs;
  const tab = (label, some) => some.length > 0 && h('button.tab', { type: 'button', 'aria-pressed': String(some === first), onclick: e => { e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); fill(some); } }, label);
  const topics = {};
  for (const it of a.items) { const t = (topics[ruleName(it.g)[0]] ||= { n: 0, bad: 0 }); t.n++; if (it.res !== 'r') t.bad++; }
  const worst = Object.entries(topics).filter(([, t]) => t.bad).sort((x, y) => y[1].bad - x[1].bad).slice(0, 5);
  const again = a.kind === 'exam' ? 'exam/' + a.key : a.kind === 'set' ? 'set/' + a.key.slice(4) : null;
  const n = again ? C.timesTaken(me.state, a.key) : 0;
  const tabs = h('div.tabs', tab(`ভুল (${bn(wrong.length)})`, wrong), tab(`স্কিপ (${bn(skip.length)})`, skip), tab(`সব (${bn(qs.length)})`, qs));
  fill(first);
  const wrongG = [...new Set(a.items.filter(i => i.res !== 'r').map(i => i.g))];
  return h('section.result',
    h('div.score',
      h('p.crumb', a.title, n > 1 && ` (এ পর্যন্ত ${bn(n)} বার দেওয়া)`),
      h('h1', `${bn(a.total)}টির মধ্যে ${bn(a.ok)}টি ঠিক`),
      h('div.meter', { 'aria-hidden': 'true' }, [['r', a.ok], ['w', a.wrong], ['s', a.skip]].map(([k, x]) => x > 0 && h('i.' + k, { style: `flex:${x}` }))),
      h('div.stats', h('b.r', `ঠিক ${bn(a.ok)}`), h('b.w', `ভুল ${bn(a.wrong)}`), h('b.s', `স্কিপ ${bn(a.skip)}`), h('span', `সময় ${clock(a.ms)}`), h('span', day(a.at))),
      h('div.row', wrongG.length > 0 && h('a.btn.main', { href: '#/practice/' + wrongG.slice(0, 40).join(',') }, 'এই ভুলগুলো প্র্যাকটিস করো'), again && h('a.btn', { href: '#/' + again }, 'আবার পরীক্ষা দাও'))),
    worst.length > 0 && h('div.block', h('h2', 'যেখানে বেশি ভুল বা স্কিপ'), h('ul.topics', worst.map(([t, x]) => h('li', h('b', t), h('i', { style: `--w:${x.bad / x.n * 100}%` }), h('span', `${bn(x.n)}টির মধ্যে ${bn(x.bad)}টি`))))),
    tabs, list);
}

// ---------- mistakes ----------
export function weakPage(state = me.state, name = me.user.name, own = true) {
  const rules = C.weakList(state), qs = C.weakQuestions(state);
  if (!rules.length) return own ? missing('এখনো কোনো ভুল জমা হয়নি। আগে একটা পরীক্ষা দাও।') : h('p', 'এই ইউজারের এখনো কোনো ভুল নেই।');
  const list = h('div');
  const more = (rows, make, n = 40) => {
    const ul = h('ul.rows'), btn = h('button.btn', { type: 'button' }, 'আরও দেখাও'); let i = 0;
    const add = () => { ul.append(...rows.slice(i, i += n).map(make)); if (i >= rows.length) btn.remove(); };
    btn.onclick = add; const wrap = h('div', ul, btn); add(); return wrap;
  };
  const ruleRow = x => { const [t, r] = ruleName(x.g); return h('li', h('a', { href: '#/lesson/' + x.g }, h('b', h('span.id', x.g), ' ', r), h('span', t), counts(x))); };
  const qRow = x => {
    const body = h('div');
    const det = h('details', { ontoggle: async () => { if (det.open && !body.firstChild) { const [q] = await questions([x.id]); body.append(q ? solved(q) : h('p', 'এই প্রশ্নের সেটটা মুছে ফেলা হয়েছে।')); } } },
      h('summary', h('b', h('span.id', shortId(x.id))), h('span', ruleName(x.g).join(', ')), counts(x)), body);
    return h('li', det);
  };
  const views = [() => more(rules, ruleRow), () => more(qs, qRow)];
  const tab = (label, i) => h('button.tab', { type: 'button', 'aria-pressed': String(!i), onclick: e => { e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); list.replaceChildren(views[i]()); } }, label);
  list.append(views[0]());
  return h('section',
    own && h('h1', `${bn(rules.length)}টি নিয়মে ভুল হচ্ছে`),
    own && h('p', 'যেটা বেশিবার ভুল বা স্কিপ হয়েছে সেটা আগে। চাপলে নিয়মটা খুলবে।'),
    h('div.row', own && h('a.btn.main', { href: '#/practice' }, 'প্র্যাকটিস শুরু'),
      h('button.btn' + (own ? '' : '.main'), { type: 'button', onclick: async () => { if (await copy(C.weakReport(name, state, me.index))) toast('কপি হয়েছে। এবার Claude-এ পেস্ট করো।'); } }, 'দুর্বলতা কপি'),
      own && h('a.btn', { href: '#/code' }, 'কোড বসাও')),
    h('div.tabs', tab(`নিয়ম (${bn(rules.length)})`, 0), tab(`প্রশ্ন (${bn(qs.length)})`, 1)), list);
}

// ---------- lesson: the part of the sheet a question comes from ----------
export async function lesson(g) {
  if (!me.index.g[g]) return missing('শিটে এই নম্বর নেই।');
  const [topic, rule] = ruleName(g), qs = await sheetRule(g);
  let prev = '';
  const items = qs.map(q => {
    const same = q.n.join('|') === prev; prev = q.n.join('|') || prev;
    const c = me.state.g[q.id];
    return h('div' + (q.id === g ? '.here' : ''), { id: 'l-' + q.id }, c && C.misses(c) > 0 && counts(c), solved(same ? { ...q, n: [] } : q, undefined, { open: false }));
  });
  setTimeout(() => document.getElementById('l-' + g)?.scrollIntoView({ block: 'center' }), 30);
  return h('section.lesson', h('p.crumb', topic), h('h1', rule), h('p', `প্রিন্ট করা শিটে: ${where(g)}। এই নিয়মে মোট ${bn(qs.length)}টি প্রশ্ন।`),
    C.misses(me.state.g[g]) > 0 && h('div.row', h('a.btn.main', { href: '#/practice/' + qs.map(q => q.id).filter(x => C.misses(me.state.g[x]) > 0).slice(0, 40).join(',') }, 'এই নিয়ম প্র্যাকটিস করো')),
    items);
}

// ---------- history ----------
export function historyPage(state = me.state, own = true) {
  if (!state.h.length) return own ? missing('এখনো কোনো পরীক্ষা দেওয়া হয়নি।') : h('p', 'এখনো কোনো পরীক্ষা দেওয়া হয়নি।');
  const seen = {}, rows = state.h.map(x => ({ ...x, nth: (seen[x.key] = (seen[x.key] || 0) + 1) })).reverse();
  const s = C.summary(state);
  return h('section', own && h('h1', `${bn(s.attempts)}টি পরীক্ষা দেওয়া হয়েছে`),
    h('p.counts', h('b.r', `ঠিক ${bn(s.ok)}`), h('b.w', `ভুল ${bn(s.wrong)}`), h('b.s', `স্কিপ ${bn(s.skip)}`)),
    h('ul.rows', rows.map(x => h('li', h('a', { href: '#/result/' + x.id }, h('b', x.title, x.kind !== 'practice' && x.nth > 1 && ` (${bn(x.nth)} নম্বর বার)`),
      h('span', `${day(x.at)}, সময় ${clock(x.ms)}`), h('span.counts', h('b.w', `ভুল ${bn(x.wrong)}`), h('b.s', `স্কিপ ${bn(x.skip)}`), h('b.r', `ঠিক ${bn(x.ok)}/${bn(x.total)}`)))))));
}

// ---------- pasting a code from Claude ----------
export function codeBox({ uid, state, onDone }, api) {
  const area = h('textarea', { rows: 9, spellcheck: false, 'aria-label': 'Claude-এর দেওয়া কোড', placeholder: 'GX-SET\nনাম: To + ing প্র্যাকটিস\nপ্রশ্ন: 1B45, 2C12, G45x2' });
  const out = h('div', { 'aria-live': 'polite' });
  const check = () => {
    const p = C.parseSet(area.value, me.index), items = C.resolveSet(p, state, me.index), n = items.length + p.extra.length;
    out.replaceChildren(
      p.errors.length ? h('div.notice.bad', h('b', 'এগুলো বাদ যাবে:'), h('ul', p.errors.slice(0, 12).map(e => h('li', e)))) : '',
      n ? h('p', `${bn(n)}টি প্রশ্ন পাওয়া গেছে${p.extra.length ? `, এর মধ্যে নতুন ${bn(p.extra.length)}টি` : ''}।`) : h('p', 'কোনো প্রশ্নের নম্বর পাওয়া যায়নি। Claude-এর পুরো কোডটা কপি করে বসাও।'),
      n ? h('button.btn.main', { type: 'button', onclick: busy(async () => {
        const id = newId(), s = { title: p.title || `প্র্যাকটিস, ${day(Date.now())}`, items, extra: p.extra, at: Date.now() };
        await api.createSet(uid, id, s); area.value = ''; out.replaceChildren(); toast('পরীক্ষা তৈরি হয়েছে'); onDone({ id, ...s });
      }) }, 'পরীক্ষা তৈরি করো') : '');
  };
  return h('div.code', area, h('button.btn', { type: 'button', onclick: check }, 'কোড দেখে নাও'), out);
}
