// Admin page: write new questions (or add existing ones by number) and assign them to one or more users.
import * as api from './backend.js?v=c8965d8709';
import { me, sheetRule, questions } from './store.js?v=c8965d8709';
import * as C from './core.js?v=c8965d8709';
import { h, plural, day, newId, toast, busy } from './dom.js?v=c8965d8709';
import { solved } from './views.js?v=c8965d8709';

const KEY = 'gx:maker';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

export async function makerPage(uid) {
  const users = (await api.listUsers()).filter(u => u.approved);
  const state = (uid && await api.loadState(uid)) || C.emptyState();
  const d = load() || { title: '', ids: [], extra: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ } };
  let editing = -1;

  // ---- choosing the rule ----
  const rules = me.index.rules, first = {};
  for (const [g, x] of Object.entries(me.index.g)) first[x.r] ??= g;
  const topics = [...new Set(rules.map(r => r[0]))];
  const topic = h('select', { id: 'm-topic' }, topics.map(t => h('option', { value: t }, t)));
  const rule = h('select', { id: 'm-rule' }), num = h('select', { id: 'm-g' }), sample = h('details', h('summary', 'Show the sheet question'));
  let turn = 0;
  const drawRules = () => rule.replaceChildren(...rules.map((r, i) => r[0] === topic.value && h('option', { value: i }, r[1])).filter(Boolean));
  const drawNums = async want => {
    const mine = ++turn, qs = await sheetRule(first[rule.value]);
    if (mine !== turn) return;
    const missed = q => C.misses(state.g[q.id]);
    num.replaceChildren(...qs.map(q => h('option', { value: q.id }, `${q.id}${missed(q) ? ` (ভুল/স্কিপ ${missed(q)} বার)` : ''}: ${q.q.slice(0, 70)}`)));
    num.value = want || [...qs].sort((a, b) => missed(b) - missed(a))[0].id;
    drawSample();
  };
  const drawSample = async () => { const [q] = await questions([num.value]); sample.replaceChildren(sample.firstChild, solved(q, undefined, { open: false })); };
  const setG = async g => { const r = me.index.g[g].r; topic.value = rules[r][0]; drawRules(); rule.value = r; await drawNums(g); };
  topic.onchange = () => { drawRules(); drawNums(); }; rule.onchange = () => drawNums(); num.onchange = drawSample;
  drawRules(); await drawNums();
  const weak = C.weakList(state).slice(0, 8);

  // ---- the question form ----
  const text = h('textarea', { rows: 3, id: 'm-q', placeholder: 'She is used to ____ early.' });
  const opts = C.LETTERS.map(L => h('input', { type: 'text', 'aria-label': `option ${L}` }));
  const right = C.LETTERS.map(L => h('input', { type: 'radio', name: 'm-right', value: L, 'aria-label': `Correct answer ${L}` }));
  const why = h('textarea', { rows: 2, id: 'm-why' }), note = h('textarea', { rows: 2, id: 'm-note' });
  const err = h('p.error', { role: 'alert' });
  for (const x of [text, ...opts, ...right]) x.addEventListener('input', () => { err.textContent = ''; });
  const clear = () => { editing = -1; for (const x of [text, why, note, ...opts]) x.value = ''; right.forEach(r => { r.checked = false; }); err.textContent = ''; add.textContent = 'Add question'; };
  const add = h('button.btn', { type: 'button', onclick: () => {
    const o = opts.map(x => x.value.trim()), a = right.find(r => r.checked)?.value;
    err.textContent = !text.value.trim() ? 'Question-টা লেখো।' : o.some(x => !x) ? 'চারটা option-ই লেখো।' : new Set(o).size < 4 ? 'দুটো option একই হয়ে গেছে।' : !a ? 'সঠিক option-এর গোল ঘরটা ভরাট করো।' : '';
    if (err.textContent) return;
    const q = { g: num.value, q: text.value.trim(), o, a, w: why.value.trim(), n: note.value.split('\n').map(s => s.trim()).filter(Boolean), s: 'নতুন' };
    if (editing >= 0) d.extra[editing] = q; else d.extra.push(q);
    save(); clear(); draw(); text.focus();
  } }, 'Add question');

  // ---- existing questions by number ----
  const old = h('input', { type: 'text', id: 'm-old', placeholder: '1B45, 2C12, G45x2' }), oldMsg = h('p.error', { role: 'alert' });
  const addOld = h('button.btn', { type: 'button', onclick: () => {
    const p = C.parseSet(old.value, me.index);
    p.ids = p.ids.filter(id => !d.ids.includes(id));
    const items = C.resolveSet(p, { ...state, q: { ...state.q, ...Object.fromEntries(d.ids.map(id => [id, { w: 0, s: 0, r: 0, t: Infinity }])) } }, me.index).filter(id => !d.ids.includes(id));
    oldMsg.textContent = p.errors.join(', ') || (items.length ? '' : 'নতুন কোনো question number পাওয়া যায়নি।');
    d.ids.push(...items); if (items.length) old.value = '';
    save(); draw();
  } }, 'Add');

  // ---- the set so far, and who gets it ----
  const list = h('div'), title = h('input', { type: 'text', id: 'm-title', value: d.title, placeholder: 'যেমন: To + ing Practice', oninput: () => { d.title = title.value; save(); } });
  const boxes = users.map(u => h('input', { type: 'checkbox', value: u.uid, checked: u.uid === uid }));
  const head = h('h2');
  let drawn = 0;
  async function draw() {
    const mine = ++drawn, qs = await questions(d.ids); if (mine !== drawn) return;
    head.textContent = `Questions in this set (${d.ids.length + d.extra.length})`;
    const row = (label, q, edit, drop) => h('li', h('details', h('summary', h('b', label), h('span', q.q.slice(0, 80))), solved(q, undefined, { open: false }),
      h('div.row', edit && h('button.btn.small', { type: 'button', onclick: edit }, 'Edit'), h('button.btn.small', { type: 'button', onclick: drop }, 'Remove'))));
    list.replaceChildren(d.ids.length + d.extra.length ? h('ul.rows',
      d.extra.map((q, i) => row(`New ${i + 1} (${q.g})`, { ...q, id: 'N' + (i + 1) }, async () => {
        editing = i; text.value = q.q; q.o.forEach((o, k) => { opts[k].value = o; }); right.forEach(r => { r.checked = r.value === q.a; });
        why.value = q.w; note.value = q.n.join('\n'); add.textContent = 'Save changes'; await setG(q.g); text.focus();
      }, () => { d.extra.splice(i, 1); clear(); save(); draw(); })),
      qs.map(q => row(q.id, q, null, () => { d.ids = d.ids.filter(x => x !== q.id); save(); draw(); })))
      : h('p', 'No questions added yet.'));
  }
  const send = h('button.btn.main', { type: 'button', onclick: busy(async () => {
    const to = boxes.filter(b => b.checked).map(b => b.value), n = d.ids.length + d.extra.length;
    if (!n) return toast('আগে অন্তত একটা question add করো', true);
    if (!to.length) return toast('অন্তত একজন user select করো', true);
    if (text.value.trim()) return toast('লেখা question-টা এখনো add হয়নি। আগে "Add question" চাপো, না লাগলে মুছে দাও।', true);
    const set = { title: d.title.trim() || `Practice, ${day(Date.now())}`, items: d.ids, extra: d.extra.map((q, i) => ({ ...q, id: 'N' + (i + 1) })), at: Date.now() };
    for (const who of to) {
      const id = newId(); await api.createSet(who, id, set);
      if (who === me.user.uid) me.sets.unshift({ id, ...set });
      boxes.find(b => b.value === who).checked = false; // so a retry after an error does not send it twice
    }
    localStorage.removeItem(KEY);
    toast(`${plural(n, 'question')} assigned to ${plural(to.length, 'user')}`);
    location.hash = uid ? '#/admin/' + uid : '#/admin';
  }) }, 'Assign');
  draw();

  const field = (id, label, ...x) => h('div.field', h('label', { htmlFor: id }, label), ...x);
  return h('section.maker', h('p.crumb', h('a', { href: '#/admin' + (uid ? '/' + uid : '') }, uid ? users.find(u => u.uid === uid)?.name || 'User' : 'Admin')),
    h('h1', 'Create set'), field('m-title', 'Set name', title),
    h('div.block', h('h2', 'Write a new question'),
      weak.length > 0 && h('div', h('p', 'এই user-এর সবচেয়ে weak rules, চাপলে নিচে বসে যাবে:'),
        h('div.row', weak.map(x => h('button.btn.small', { type: 'button', onclick: () => setG(x.g) }, `${x.g} ${rules[me.index.g[x.g].r][1]}`)))),
      h('div.pair', field('m-topic', 'Topic', topic), field('m-rule', 'Rule', rule)),
      field('m-g', 'Sheet question number (G)', num), sample,
      field('m-q', 'Question', text),
      h('fieldset.field', h('legend', '4 options (সঠিকটার গোল ঘর ভরাট করো)'), h('div.pair', C.LETTERS.map((L, i) => h('div.opt4', h('label', right[i], h('i.bub', L)), opts[i])))),
      field('m-why', 'Explanation (optional)', why), field('m-note', 'Rule note (optional)', note), err, add),
    h('div.block', h('h2', 'Add existing questions'), field('m-old', 'Question number লেখো। G45x2 মানে ওই rule থেকে 2টা।', old), oldMsg, addOld),
    h('div.block', head, list),
    h('div.block', h('h2', 'Assign to'), h('div.who', users.map((u, i) => h('label', boxes[i], h('span', u.name, h('small', u.email))))), send));
}
