import { me, content, questions, setItems, sheetRule, draft, unsent, finish, flush, attempt, personalOf, makePersonal, duePersonal, resetSet, fullHistory, VIEW_NOTE } from './store.js?v=850d415c18';
import * as C from './core.js?v=850d415c18';
import { h, plural, clock, day, pct, newId, toast, copy, ask, busy, explain, lookDialog } from './dom.js?v=850d415c18';

const go = path => { location.hash = '#/' + path; };
const ruleName = g => { const x = me.index.g[g]; return x ? me.index.rules[x.r] : ['', '']; };
const where = g => { const x = me.index.g[g]; return x ? `${g}, Sheet ${x.s}, page ${x.p}` : g; };
const setName = set => (set === 'G' ? 'Sheet exam' : 'Set ' + set);
const examTitle = x => `Sheet ${x.step}, ${setName(x.set)}${x.set === 'G' ? '' : ', Exam'} ${x.exam}`;
const PRACTICE = 'Practice your weak areas';
/** Built from the key, so attempts saved under an older wording show today's names too. */
export const titleOf = a => { const x = a.kind === 'exam' && me.index.exams.find(e => e.key === a.key); return x ? examTitle(x) : a.kind === 'practice' ? PRACTICE : C.newTitle(a.title); };
/** True, with a note, when the admin is only looking at the site as a user. */
const onlyLooking = () => me.viewing && (toast(VIEW_NOTE), true);
const shortId = id => id.split('/').pop();
export const counts = c => h('span.counts', [['w', 'ভুল'], ['s', 'স্কিপ'], ['r', 'ঠিক']].map(([k, t]) => c[k] > 0 && h('b.' + k, `${t} ${c[k]}`)));

/** A long list, 40 rows at a time. */
const pages = (rows, make, n = 40) => {
  const ul = h('ul.rows'), btn = h('button.btn', { type: 'button' }, 'Show more'); let i = 0;
  const add = () => { ul.append(...rows.slice(i, i += n).map(make)); if (i >= rows.length) btn.remove(); };
  btn.onclick = add; const wrap = h('div', ul, btn); add(); return wrap;
};
/** Marks the clicked tab as the open one. */
const press = e => e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));

// ---------- home ----------
export function home() {
  const st = me.state;
  const best = key => { const a = C.live(st).filter(x => x.key === key); return a.length ? Math.max(...a.map(x => x.ok / x.total)) : null; };
  const again = () => window.dispatchEvent(new Event('hashchange'));
  /** A started exam shows how far it is; opening it goes on from there. */
  const status = (key, size, n) => { const k = Object.keys(draft.get(key)?.picks || {}).length; return k ? `${k}/${size} done` : n ? `${plural(n, 'time')}, ${pct(best(key), 1)}` : `${size} Qs`; };
  const cell = x => {
    const n = C.timesTaken(st, x.key);
    return h('a.cell' + (n ? '.done' : ''), { href: '#/exam/' + x.key, 'aria-label': `${examTitle(x)}, ${plural(x.n, 'question')}, ${n ? 'taken ' + plural(n, 'time') : 'not taken yet'}` },
      h('i.bub', x.exam), h('span', status(x.key, x.n, n)));
  };
  const setNote = { A: 'Full sheet', B: 'Full sheet again', C: 'Extra questions', G: 'The sheet\'s own questions' };
  const line = (step, set) => {
    const list = me.index.exams.filter(x => x.step === step && x.set === set), all = list.every(x => C.timesTaken(st, x.key));
    const name = `Sheet ${step}, ${setName(set)}`, used = list.some(x => C.timesTaken(st, x.key) || draft.get(x.key));
    const reset = busy(async () => {
      if (onlyLooking()) return;
      if (!await ask(`Reset ${name}?`, `এই set-এর সব exam আবার নতুনের মতো হয়ে যাবে, আর এর ভুলগুলো Weak areas থেকে বাদ যাবে।${'AG'.includes(set) ? ` ${setName(set)} থেকে তৈরি Personalized exam-ও মুছে যাবে।` : ''} পুরোনো result History-তে থাকবে।`, 'Reset')) return;
      await resetSet(step, set); toast(`${name} reset`); again();
    });
    return h('div.line' + (all ? '.done' : ''), h('div.set', h('b', setName(set)), h('small', all ? 'Completed' : setNote[set]),
      used && h('button.link.reset', { type: 'button', 'aria-label': `Reset ${name}`, onclick: reset }, 'Reset')), h('div.cells', list.map(cell)));
  };
  const personal = (step, from) => {
    const p = personalOf(step, from), src = setName(from), taken = s => C.timesTaken(st, 'set:' + s.id);
    const make = (label, stage) => h('button.btn.small', { type: 'button', onclick: busy(async () => { await makePersonal(step, from, stage); again(); }) }, label);
    const part = s => {
      const key = 'set:' + s.id, n = taken(s), size = setItems(s).length;
      return h('a.cell' + (n ? '.done' : ''), { href: '#/set/' + s.id, 'aria-label': `${s.title}, ${plural(size, 'question')}, ${n ? 'taken ' + plural(n, 'time') : 'not taken yet'}` },
        h('i.bub', s.auto.part), h('span', status(key, size, n)));
    };
    const all = p.sets.length > 0 && !p.due && [...p.sets, ...p.again].every(taken), two = p.again.length > 0;
    return h('div.line.personal' + (all ? '.done' : p.sets.length ? '' : '.later'), h('div.set', h('b', 'Personalized exam'), p.sets.length > 0 && h('small', all ? 'Completed' : 'Your weak rules')),
      p.sets.length ? h('div', two && h('small.round', 'Round 1'), h('div.cells', p.sets.map(part)), two && h('small.round', 'Round 2'), two && h('div.cells', p.again.map(part)),
        p.due === 2 && make('Create Round 2', 2), p.old && p.missed > 0 && h('p', `${src} আবার দিয়েছ। `, make('Make a new one', 1)))
        : !p.ready ? h('p', `${src} শেষ হলে ভুলগুলো নিয়ে exam আসবে (${p.done}/${p.total} done)`)
          : !p.missed ? h('p', `${src}-তে কোনো ভুল নেই।`) : make('Create personalized exam', 1));
  };
  const given = me.sets.filter(s => !s.auto);
  const steps = ['Most important', 'Important', 'Medium', 'If you have time'];
  return h('section',
    unsent().length > 0 && h('p.notice', `${plural(unsent().length, 'result')} এখনো online-এ save হয়নি, এই device-এ আছে। `,
      h('button.link', { onclick: busy(async () => { toast(await flush() ? 'Result saved' : 'এখনো internet পাওয়া যাচ্ছে না', false); window.dispatchEvent(new Event('hashchange')); }) }, 'Try again')),
    h('div.block.bytopic', h('div', h('h2', 'Exam by topic'), h('p', 'Voice, Narration, Article… যে topic চাও, শুধু সেটার exam দাও।')), h('a.btn', { href: '#/topics' }, 'Choose topics')),
    given.length > 0 && h('div.block', h('h2', 'Made for you'), h('ul.rows', given.map(s => {
      const n = C.timesTaken(st, 'set:' + s.id);
      return h('li', h('a', { href: '#/set/' + s.id }, h('b', s.title), h('span', `${plural(setItems(s).length, 'question')}, ${n ? 'taken ' + plural(n, 'time') : 'new'}`)));
    }))),
    [1, 2, 3, 4].map(step => h('div.block.step.p' + step, h('h2', `Sheet ${step}`, h('small', steps[step - 1])),
      line(step, 'A'), personal(step, 'A'),
      // Opens by itself only while a personalized exam inside it is waiting.
      h('details.more', { open: [...personalOf(step, 'G').sets, ...personalOf(step, 'G').again].some(s => !C.timesTaken(st, 'set:' + s.id)) },
        h('summary', 'More practice: Sheet exam, Set B, Set C'), line(step, 'G'), personal(step, 'G'), line(step, 'B'), line(step, 'C')))));
}

// ---------- a question with its answer explained ----------
/** Notes pack several examples into one line with " · "; each one gets its own line here. */
const noteLines = n => n.map(x => { const p = x.split(' · '); return p.length > 1 ? h('ul', p.map(t => h('li', t))) : h('p', x); });
const lookBtn = () => h('button.btn.small', { type: 'button', title: 'Text size and theme', 'aria-label': 'Text size and theme', onclick: () => lookDialog() }, 'Aa');
export function solved(q, pick, { no, open, state = me.state } = {}) {
  const res = pick === undefined ? null : !pick ? 's' : pick === q.a ? 'r' : 'w';
  const c = state.q[q.id];
  return h('article.q.solved' + (res ? '.' + res : ''), { id: 'q-' + q.id },
    h('header', h('span.no', no ? no : q.id), res && h('span.tag.' + res, { w: 'ভুল', s: 'স্কিপ', r: 'ঠিক' }[res]),
      no && h('span.id', shortId(q.id)), q.s && q.s !== 'নতুন' && h('span.src', q.s),
      C.misses(c) > 1 && h('span.src', `মোট ভুল/স্কিপ ${C.misses(c)} বার`)),
    h('p.text', q.q),
    h('ol.opts', q.o.map((o, i) => {
      const L = C.LETTERS[i], right = L === q.a, mine = L === pick;
      return h('li' + (right ? '.right' : '') + (mine && !right ? '.mine' : ''), h('i.bub', L), h('span', o),
        right ? h('em', mine ? 'Your answer, correct' : 'Correct') : mine && h('em', 'Your answer'));
    })),
    q.w && h('p.why', h('b', 'Explanation: '), q.w),
    q.n?.length > 0 && h('details.note', { open: res !== 'r' }, h('summary', 'Remember the rule'), noteLines(q.n)),
    open !== false && h('a.sheet', { href: '#/lesson/' + q.g }, `See in sheet: ${where(q.g)}`));
}

// ---------- taking an exam ----------
/** keep: anything else the draft must hold to open this exam again. */
function runner({ key, kind, title, qs, back, keep }) {
  const d = draft.get(key) || { picks: {}, ms: 0, at: Date.now() };
  const picks = d.picks;
  let last = Date.now(), over = false;
  const save = () => { if (!over && !me.viewing) draft.set(key, { ...keep, picks, ms: d.ms, at: Date.now() }); };
  const time = h('span.time', clock(d.ms)), done = h('span'), prog = h('i');
  const tick = setInterval(() => {
    if (!root.isConnected) { clearInterval(tick); return; }
    const now = Date.now(); if (!document.hidden) d.ms += Math.min(now - last, 2000); last = now;
    time.textContent = clock(d.ms); if (Object.keys(picks).length && now % 10000 < 1000) save();
  }, 1000);
  const map = h('div.map', qs.map((q, i) => h('button.bub', { type: 'button', 'aria-label': `Question ${i + 1}`, onclick: () => { root.classList.remove('mapopen'); document.getElementById('q-' + q.id).scrollIntoView({ block: 'start' }); } }, i + 1)));
  const sync = () => {
    const n = Object.keys(picks).length;
    done.textContent = `${n}/${qs.length}`; prog.style.width = n / qs.length * 100 + '%';
    qs.forEach((q, i) => map.children[i].classList.toggle('on', !!picks[q.id]));
  };
  const submit = busy(async () => {
    if (onlyLooking()) return;
    const left = qs.length - Object.keys(picks).length;
    if (!await ask('Submit exam?', left ? `${left}টা question-এর answer দাওনি। এগুলো স্কিপ হিসেবে Weak areas-এ যাবে।` : 'সব question-এর answer দেওয়া হয়েছে।', 'Submit')) return;
    over = true; clearInterval(tick);
    const att = { id: newId(), kind, key, title, ms: d.ms, at: Date.now(), ...C.mark(qs, picks) };
    draft.del(key);
    const sent = await finish(att);
    if (!sent) toast('Internet নেই। Result এই device-এ রাখা আছে, পরে নিজে save হবে।');
    location.replace('#/result/' + att.id);
  });
  const root = h('section.exam',
    h('div.bar', h('a.back', { href: '#/' + (back || ''), 'aria-label': 'Exit, your answers are kept' }, 'Exit'), h('b', title), time,
      h('button.btn.small.mapbtn', { type: 'button', onclick: () => root.classList.toggle('mapopen') }, done), lookBtn(), h('button.btn.main.small', { type: 'button', onclick: submit }, 'Submit'), h('div.prog', { 'aria-hidden': 'true' }, prog)),
    h('div.paper',
      h('div.list', h('p.crumb.phone', title), qs.map((q, i) => h('fieldset.q', { id: 'q-' + q.id },
        h('legend', h('span.no', i + 1), h('span.id', shortId(q.id)), q.s && q.s !== 'নতুন' && h('span.src', q.s)),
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
      h('button.btn.main', { type: 'button', onclick: submit }, 'Submit exam')),
      h('aside', h('h2', 'Answer sheet'), map)));
  sync();
  return root;
}
export async function exam(key) {
  const x = me.index.exams.find(e => e.key === key);
  if (!x) return missing('এই নামে কোনো exam নেই।');
  return runner({ key, kind: 'exam', title: examTitle(x), qs: x.ids ? await questions(x.ids) : await content('exam_' + key) });
}
export async function set(id) {
  const s = me.sets.find(x => x.id === id);
  if (!s) return missing('এই set-টা আর নেই।');
  return runner({ key: 'set:' + id, kind: 'set', title: s.title, qs: await questions(setItems(s)) });
}
/** A topic exam lives in its draft; once finished, its questions come from the saved result. */
export async function topic(id) {
  const key = 'topic:' + id, d = draft.get(key), row = !d && me.state.h.findLast(x => x.key === key), a = row && await attempt(row.id);
  if (!d && !a) return missing('এই exam-টা আর নেই।');
  const ids = d ? d.ids : a.items.map(i => i.id), title = d ? d.title : a.title;
  return runner({ key, kind: 'topic', title, qs: await questions(ids), back: 'topics', keep: { ids, title } });
}
export const missing = text => h('section.empty', h('h1', text), h('a.btn', { href: '#/' }, 'Go to Exams'));

// ---------- choosing topics for an exam ----------
export function topicsPage() {
  const chosen = new Set(), sheets = new Set(), weak = {}; // no sheet chosen means all of them
  for (const x of C.weakList(me.state)) (weak[ruleName(x.g)[0]] ||= []).push(x.g);
  let size = 20, only = false, topics = [];
  const list = h('div.topicpick'), start = h('button.btn.main', { type: 'button' }), clear = h('button.link', { type: 'button', onclick: () => { chosen.clear(); draw(); } }, 'Clear');
  const picked = () => topics.filter(t => chosen.has(t.topic)), numbers = () => picked().flatMap(t => t.gs);
  const chip = (type, name, text, checked, onchange) => h('label', h('input', { type, name, checked, onchange }), h('span', text));
  const sheetBox = h('div'), kind = h('fieldset.pick');
  const drawSheets = focus => {
    sheetBox.replaceChildren(
      chip('checkbox', 't-all', 'All', !sheets.size, () => { sheets.clear(); drawSheets(0); draw(); }),
      ...[1, 2, 3, 4].map(n => chip('checkbox', 't-step', 'Sheet ' + n, sheets.has(n), () => {
        if (!sheets.delete(n)) sheets.add(n);
        if (sheets.size === 4) sheets.clear();
        drawSheets(n); draw();
      })));
    if (focus !== undefined) sheetBox.querySelectorAll('input')[focus].focus();
  };
  const sync = () => {
    // "Only weak" is offered once a chosen topic has been finished.
    const rows = picked(), offer = rows.some(t => t.done), missed = offer ? C.weakOf(me.state, numbers()) : [];
    if (!missed.length) only = false;
    kind.hidden = !offer;
    kind.replaceChildren(h('legend', 'Question type'), h('div', chip('radio', 't-kind', 'All questions', !only, () => { only = false; sync(); }),
      missed.length ? chip('radio', 't-kind', `Only weak (${missed.length})`, only, () => { only = true; sync(); }) : h('small', 'এখানে কোনো ভুল বা স্কিপ নেই।')));
    const n = Math.min(size, only ? missed.length : rows.reduce((x, t) => x + t.n, 0));
    start.disabled = !n; start.textContent = n ? `Start exam (${plural(n, 'question')})` : 'Choose a topic';
    clear.hidden = !rows.length;
  };
  const draw = () => {
    topics = C.topicList(me.index, [...sheets]).map(t => ({ ...t, done: C.topicDone(me.state, me.index, t.topic, t.gs), bad: (weak[t.topic] || []).filter(g => t.gs.includes(g)).length }));
    list.replaceChildren(...topics.map(t => h('label',
      h('input', { type: 'checkbox', checked: chosen.has(t.topic), onchange: e => { chosen[e.target.checked ? 'add' : 'delete'](t.topic); sync(); } }),
      h('span', h('b', t.topic), h('small', plural(t.n, 'question'))),
      h('span.counts', t.done && h('b.r', 'Completed'), t.bad > 0 && h('b.w', `ভুল ${t.bad}`)))));
    sync();
  };
  start.onclick = () => {
    const id = newId(), names = picked().map(t => t.topic);
    const ids = only ? C.shuffle(C.weakOf(me.state, numbers()).slice(0, size), C.hash(id)) : C.buildTopic(me.state, me.index, numbers(), size, C.hash(id));
    draft.all().forEach(d => { if (d.key.startsWith('topic:') && !Object.keys(d.picks).length) draft.del(d.key); });
    draft.set('topic:' + id, { ids, picks: {}, ms: 0, at: Date.now(), title: `Topic exam${only ? ' (only weak)' : ''}: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}` });
    go('topic/' + id);
  };
  drawSheets(); draw();
  const open = draft.all().filter(d => d.key.startsWith('topic:') && Object.keys(d.picks).length);
  return h('section.topics-page', h('h1', 'Exam by topic'), h('p.hint', 'এক বা একাধিক topic বেছে নাও। যে question আগে দাওনি, সেগুলো আগে আসবে।'),
    open.length > 0 && h('div.block', h('h2', 'In progress'), h('ul.rows', open.map(d => h('li', h('a', { href: '#/' + d.key.replace(':', '/') }, h('b', d.title), h('span', `${Object.keys(d.picks).length}/${d.ids.length} done`)))))),
    h('div.block', h('fieldset.pick', h('legend', 'Sheet'), sheetBox),
      h('fieldset.pick', h('legend', 'Questions'), h('div', [10, 20, 30, 50, 100, 150, 200, 250, 300, Infinity].map(n => chip('radio', 't-size', n === Infinity ? 'All' : String(n), n === size, () => { size = n; sync(); })))),
      kind),
    list, h('div.startbar', start, clear));
}

// ---------- practice: one question at a time, answer shown at once ----------
export async function practice(only) {
  const saved = !only && draft.get('practice');
  const d = saved || { ids: C.buildPractice(me.state, me.index, { only: only?.split(','), size: only ? 40 : 20 }), picks: {}, pos: 0, ms: 0, at: Date.now() };
  if (!d.ids.length) return missing('এখনো কোনো ভুল জমা হয়নি। আগে একটা exam দাও।');
  const qs = await questions(d.ids);
  let t = Date.now();
  const save = () => !me.viewing && draft.set('practice', { ...d, at: Date.now() });
  const box = h('div'), count = h('span');
  const end = busy(async () => {
    if (onlyLooking()) { go(''); return; }
    // Only questions that were actually shown are counted.
    const shown = qs.slice(0, d.pos);
    draft.del('practice');
    if (!shown.length) { go(''); return; }
    const att = { id: newId(), kind: 'practice', key: 'practice', title: PRACTICE, ms: d.ms, at: Date.now(), ...C.mark(shown, d.picks) };
    if (!await finish(att)) toast('Internet নেই। Result এই device-এ রাখা আছে, পরে নিজে save হবে।');
    location.replace('#/result/' + att.id);
  });
  const show = () => {
    const q = qs[d.pos];
    count.textContent = `${d.pos + 1}/${qs.length}`;
    t = Date.now();
    const answer = pick => {
      d.ms += Math.min(Date.now() - t, 180000);
      if (pick) d.picks[q.id] = pick;
      d.pos++; save();
      const next = h('button.btn.main', { type: 'button', onclick: d.pos < qs.length ? show : end }, d.pos < qs.length ? 'Next' : 'See result');
      box.replaceChildren(solved(q, pick, { no: d.pos }), next);
      next.focus({ preventScroll: true });
    };
    const [topic, rule] = ruleName(q.g);
    box.replaceChildren(h('article.q', h('header', h('span.no', d.pos + 1), h('span.id', shortId(q.id)), h('span.src', `${topic}, ${rule}`)),
      h('p.text', q.q),
      h('div.opts', q.o.map((o, k) => h('button.opt', { type: 'button', onclick: () => answer(C.LETTERS[k]) }, h('i.bub', C.LETTERS[k]), h('span', o))))),
      h('button.btn', { type: 'button', onclick: () => answer('') }, 'Show answer'));
    window.scrollTo(0, 0);
  };
  if (d.pos >= qs.length) d.pos = qs.length - 1;
  show();
  return h('section.practice', h('div.bar', h('a.back', { href: '#/' }, 'Exit'), h('b', PRACTICE), count,
    lookBtn(), h('button.btn.small', { type: 'button', onclick: end }, 'Finish')), box);
}

// ---------- result ----------
export async function result(id) {
  const a = await attempt(id);
  if (!a) return missing('এই result পাওয়া যায়নি।');
  const qs = await questions(a.items.map(i => i.id));
  const by = new Map(a.items.map(i => [i.id, i]));
  const list = h('div.list'), has = r => qs.filter(q => by.get(q.id).res === r), wrong = has('w'), skip = has('s');
  const nth = new Map(a.items.map((it, i) => [it.id, i + 1]));
  const fill = some => list.replaceChildren(...some.map(q => solved(q, by.get(q.id).pick, { no: nth.get(q.id) })));
  const first = wrong.length ? wrong : skip.length ? skip : qs;
  const tab = (label, some) => some.length > 0 && h('button.tab', { type: 'button', 'aria-pressed': String(some === first), onclick: e => { press(e); fill(some); } }, label);
  const topics = {};
  for (const it of a.items) { const t = (topics[ruleName(it.g)[0]] ||= { n: 0, bad: 0 }); t.n++; if (it.res !== 'r') t.bad++; }
  const worst = Object.entries(topics).filter(([, t]) => t.bad).sort((x, y) => y[1].bad - x[1].bad).slice(0, 5);
  const again = a.kind === 'exam' ? 'exam/' + a.key : /^(set|topic):/.test(a.key) ? a.key.replace(':', '/') : null;
  const n = again ? C.timesTaken(me.state, a.key) : 0;
  const tabs = h('div.tabs', tab(`ভুল (${wrong.length})`, wrong), tab(`স্কিপ (${skip.length})`, skip), tab(`All (${qs.length})`, qs));
  fill(first);
  // After the last exam of Set A or of the sheet, and after each personalized exam, offer the next personalized one.
  const src = a.kind === 'exam' ? me.index.exams.find(e => e.key === a.key) : a.kind === 'set' && me.sets.find(s => 'set:' + s.id === a.key)?.auto;
  const from = src && (a.kind === 'exam' ? src.set : src.from || 'A'), follows = from === 'A' || from === 'G';
  if (follows) await duePersonal();
  const p = follows && personalOf(src.step, from), next = p && [...p.sets, ...p.again].find(s => !C.timesTaken(me.state, 'set:' + s.id));
  const wrongG = [...new Set(a.items.filter(i => i.res !== 'r').map(i => i.g))];
  return h('section.result',
    h('div.score',
      h('p.crumb', titleOf(a), n > 1 && ` (taken ${n} times)`),
      h('h1', `Score: ${a.ok}/${a.total}`),
      h('div.meter', { 'aria-hidden': 'true' }, [['r', a.ok], ['w', a.wrong], ['s', a.skip]].map(([k, x]) => x > 0 && h('i.' + k, { style: `flex:${x}` }))),
      h('div.stats', h('b.r', `ঠিক ${a.ok}`), h('b.w', `ভুল ${a.wrong}`), h('b.s', `স্কিপ ${a.skip}`), h('span', `Time ${clock(a.ms)}`), h('span', day(a.at))),
      h('div.row', next && h('a.btn.main', { href: '#/set/' + next.id }, `Start personalized exam${next.auto.stage === 2 ? ', Round 2' : ''}`), wrongG.length > 0 && h('a.btn' + (next ? '' : '.main'), { href: '#/practice/' + wrongG.slice(0, 40).join(',') }, 'Practice these mistakes'), again && h('a.btn', { href: '#/' + again }, 'Retake exam'))),
    worst.length > 0 && h('div.block', h('h2', 'Weakest topics'), h('ul.topics', worst.map(([t, x]) => h('li', h('b', t), h('i', { style: `--w:${x.bad / x.n * 100}%` }), h('span', `${x.bad} of ${x.n}`))))),
    tabs, list);
}

// ---------- mistakes ----------
/** One missed question written out: each wrong answer given in red, a skip in amber, the right answer in green.
    asked: its answers, oldest first. id: false where the number already stands above it. */
function missed(id, asked, { given = 'Answer given', number = true } = {}) {
  const box = h('div.miss'), picks = {}, skips = asked.filter(x => x.res === 's').length;
  for (const x of asked) if (x.res === 'w') picks[x.pick] = (picks[x.pick] || 0) + 1;
  questions([id]).then(([q]) => {
    if (!q) { box.append(h('p', 'এই question-এর set-টা delete করা হয়েছে।')); return; }
    const line = (k, label, L, n) => h('p.ans.' + k, h('b', label), h('span', L ? `${L}) ${q.o[C.LETTERS.indexOf(L)]}` : 'No answer', n > 1 && ` (${n} বার)`));
    box.append(h('p.ask', number && h('span.id', shortId(id)), number && ' ', q.q),
      ...Object.entries(picks).map(([L, n]) => line('w', given, L, n)), ...(skips ? [line('s', 'স্কিপ', '', skips)] : []),
      line('r', 'Correct answer', q.a));
  }).catch(e => box.append(h('p', explain(e))));
  return box;
}
const isMissed = asked => asked.some(x => x.res !== 'r');
/** atts: for the admin's page about a user, all results of that user. Without it, the reader's own page. */
export async function weakPage(state = me.state, name = me.user.name, atts) {
  const own = !atts, rules = C.weakList(state), qs = C.weakQuestions(state);
  if (!rules.length) return own ? missing('এখনো কোনো ভুল জমা হয়নি। আগে একটা exam দাও।') : h('p', 'এই user-এর এখনো কোনো ভুল নেই।');
  const log = new Map(C.historyLog((atts || await fullHistory({ h: C.live(state) })).filter(a => !a.old)).map(x => [x.g, x.q])), asked = Object.assign({}, ...log.values());
  const list = h('div'), given = own ? 'Your answer' : undefined;
  const ruleRow = x => {
    const [t, r] = ruleName(x.g), some = Object.entries(log.get(x.g) || {}).filter(([, a]) => isMissed(a));
    return h('li', h('a', { href: '#/lesson/' + x.g }, h('b', h('span.id', x.g), ' ', r), h('span', t), counts(x)), some.map(([id, a]) => missed(id, a, { given })));
  };
  // The question stands written out below its number; opening it shows the full question with its explanation instead.
  const qRow = x => {
    const body = h('div'), a = asked[x.id] || [];
    const det = h('details', { ontoggle: async () => { if (det.open && !body.firstChild) { const [q] = await questions([x.id]); body.append(q ? solved(q, a.findLast(o => o.res !== 'r')?.pick, { state }) : h('p', 'এই question-এর set-টা delete করা হয়েছে।')); } } },
      h('summary', h('b', h('span.id', shortId(x.id))), h('span', ruleName(x.g).join(', ')), counts(x)), body);
    return h('li', det, missed(x.id, a, { given, number: false }));
  };
  const tabOf = (label, rows, make) => [`${label} (${rows.length})`, () => pages(rows, make, 10), rows.length];
  const all = (own ? [tabOf('Rules', rules, ruleRow), tabOf('Questions', qs, qRow)]
    : [tabOf('Questions', qs, qRow), tabOf('ভুল', qs.filter(x => x.w), qRow), tabOf('স্কিপ', qs.filter(x => x.s), qRow), tabOf('Rules', rules, ruleRow)]).filter(x => x[2]);
  const tab = (label, i) => h('button.tab', { type: 'button', 'aria-pressed': String(!i), onclick: e => { press(e); list.replaceChildren(all[i][1]()); } }, label);
  list.append(all[0][1]());
  return h('section',
    own && h('h1', plural(rules.length, 'weak rule')),
    own && h('p', 'যেটা বেশিবার ভুল বা স্কিপ হয়েছে সেটা আগে। চাপলে rule-টা খুলবে।'),
    h('div.row', own && h('a.btn.main', { href: '#/practice' }, 'Start practice'),
      h('button.btn' + (own ? '' : '.main'), { type: 'button', onclick: async () => { if (await copy(C.weakReport(name, state, me.index))) toast('Copied. এবার Claude-এ paste করো।'); } }, 'Copy weak areas'),
      own && h('a.btn', { href: '#/code' }, 'Paste code')),
    h('div.tabs', all.map(([label], i) => tab(label, i))), list);
}

// ---------- lesson: the part of the sheet a question comes from ----------
export async function lesson(g) {
  if (!me.index.g[g]) return missing('Sheet-এ এই number নেই।');
  const [topic, rule] = ruleName(g), qs = await sheetRule(g);
  let prev = '';
  const items = qs.map(q => {
    const same = q.n.join('|') === prev; prev = q.n.join('|') || prev;
    const c = me.state.g[q.id];
    return h('div' + (q.id === g ? '.here' : ''), { id: 'l-' + q.id }, c && C.misses(c) > 0 && counts(c), solved(same ? { ...q, n: [] } : q, undefined, { open: false }));
  });
  setTimeout(() => document.getElementById('l-' + g)?.scrollIntoView({ block: 'center' }), 30);
  return h('section.lesson', h('p.crumb', topic), h('h1', rule), h('p', `Printed sheet: ${where(g)}. ${plural(qs.length, 'question')} on this rule.`),
    C.misses(me.state.g[g]) > 0 && h('div.row', h('a.btn.main', { href: '#/practice/' + qs.map(q => q.id).filter(x => C.misses(me.state.g[x]) > 0).slice(0, 40).join(',') }, 'Practice this rule')),
    items);
}

// ---------- history ----------
export function historyPage(state = me.state, own = true) {
  if (!state.h.length) return own ? missing('এখনো কোনো exam দেওয়া হয়নি।') : h('p', 'এখনো কোনো exam দেওয়া হয়নি।');
  const seen = {}, rows = state.h.map(x => ({ ...x, nth: (seen[x.key + !!x.old] = (seen[x.key + !!x.old] || 0) + 1) })).reverse();
  const s = C.summary(state);
  return h('section', own && h('h1', `${plural(s.attempts, 'exam')} taken`),
    own && h('p.counts', h('b.r', `ঠিক ${s.ok}`), h('b.w', `ভুল ${s.wrong}`), h('b.s', `স্কিপ ${s.skip}`)),
    h('ul.rows', rows.map(x => h('li', h('a', { href: '#/result/' + x.id }, h('b', titleOf(x), x.kind !== 'practice' && x.nth > 1 && ` (attempt ${x.nth})`),
      h('span', `${day(x.at)}, time ${clock(x.ms)}${x.old ? ', reset' : ''}`), h('span.counts', h('b.w', `ভুল ${x.wrong}`), h('b.s', `স্কিপ ${x.skip}`), h('b.r', `ঠিক ${x.ok}/${x.total}`)))))));
}

// ---------- everything one user ever answered (admin) ----------
export async function fullHistoryView(state, name, results) {
  if (!state.h.length) return h('p', 'এখনো কোনো exam দেওয়া হয়নি।');
  const atts = results.map(a => ({ ...a, title: titleOf(a) })), log = C.historyLog(atts);
  const sum = k => atts.reduce((n, a) => n + a[k], 0), asked = log.reduce((n, x) => n + Object.keys(x.q).length, 0);
  const own = [...new Set(atts.flatMap(a => a.items.map(i => i.id)))].filter(id => id.includes('/'));
  const text = C.historyReport(name, atts, me.index, new Map((await questions(own)).map(q => [q.id, q])));
  const mark = o => h('b.' + o.res, { title: day(o.at) }, { w: `ভুল ${o.pick}`, s: 'স্কিপ', r: 'ঠিক' }[o.res]);
  const row = x => {
    const [t, r] = ruleName(x.g), body = h('div');
    const det = h('details', { ontoggle: async () => {
      if (!det.open || body.firstChild) return;
      const ids = Object.keys(x.q), qs = new Map((await questions(ids)).map(q => [q.id, q]));
      body.append(...ids.map(id => h('div.asked', x.q[id].length > 1 && h('p', `${x.q[id].length} times: `, h('span.counts', x.q[id].map(mark))),
        qs.has(id) ? solved(qs.get(id), x.q[id].at(-1).pick, { state }) : h('p', 'এই question-এর set-টা delete করা হয়েছে।'))));
    } }, h('summary', h('b', h('span.id', x.g), ' ', r), h('span', t), counts(x)), body);
    // The missed ones stand written out below the rule; opening it shows every question of the rule instead.
    return h('li', det, Object.keys(x.q).filter(id => isMissed(x.q[id])).map(id => missed(id, x.q[id])));
  };
  const box = h('div'), views = { exams: () => historyPage(state, false), questions: () => pages(log, row) };
  const tab = (key, label) => h('button.tab', { type: 'button', 'aria-pressed': String(key === 'exams'), onclick: e => { press(e); box.replaceChildren(views[key]()); } }, label);
  box.append(views.exams());
  return h('div.full', h('p.counts', h('b.r', `ঠিক ${sum('ok')}`), h('b.w', `ভুল ${sum('wrong')}`), h('b.s', `স্কিপ ${sum('skip')}`)),
    h('div.row', h('button.btn.main', { type: 'button', onclick: async () => { if (await copy(text)) toast('Copied. এবার Claude-এ paste করো।'); } }, 'Copy full history')),
    h('div.tabs', tab('exams', `Exams (${atts.length})`), tab('questions', `Questions (${asked})`)), box);
}

// ---------- pasting a code from Claude ----------
export function codeBox({ uid, state, onDone }, api) {
  const area = h('textarea', { rows: 9, spellcheck: false, 'aria-label': 'Code from Claude', placeholder: 'GX-SET\nনাম: To + ing Practice\nপ্রশ্ন: 1B45, 2C12, G45x2' });
  const out = h('div', { 'aria-live': 'polite' });
  const check = () => {
    const p = C.parseSet(area.value, me.index), items = C.resolveSet(p, state, me.index), n = items.length + p.extra.length;
    out.replaceChildren(
      p.errors.length ? h('div.notice.bad', h('b', 'এগুলো বাদ যাবে:'), h('ul', p.errors.slice(0, 12).map(e => h('li', e)))) : '',
      n ? h('p', `${plural(n, 'question')} found${p.extra.length ? `, ${p.extra.length} new` : ''}.`) : h('p', 'কোনো question number পাওয়া যায়নি। Claude-এর পুরো code-টা copy করে paste করো।'),
      n ? h('button.btn.main', { type: 'button', onclick: busy(async () => {
        const id = newId(), s = { title: p.title || `Practice, ${day(Date.now())}`, items, extra: p.extra, at: Date.now() };
        await api.createSet(uid, id, s); area.value = ''; out.replaceChildren(); toast('Exam created'); onDone({ id, ...s });
      }) }, 'Create exam') : '');
  };
  return h('div.code', area, h('button.btn', { type: 'button', onclick: check }, 'Check code'), out);
}
