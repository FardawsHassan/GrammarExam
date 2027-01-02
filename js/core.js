// Pure logic: no Firebase, no DOM. Everything here can run in Node for tests.

export const LETTERS = ['a', 'b', 'c', 'd'];
export const examKey = (step, set, exam) => `${step}${set}-${exam}`;
const isSheetId = id => /^G\d+$/.test(id);

// ---------- content preparation (admin upload) ----------

const SHEET_CHUNK = 100;
export const sheetDocId = g => `sheet_${Math.floor((+g.slice(1) - 1) / SHEET_CHUNK)}`;

/** Turns the two raw JSON files into the documents the site reads. Throws on bad data. */
export function buildContent(sheetsJson, examsJson, version) {
  const sheet = sheetsJson.questions.filter(q => q.part === 'Grammar');
  const exams = examsJson.questions;
  const problems = [];
  const seen = new Set();
  for (const q of [...sheet, ...exams]) {
    if (seen.has(q.id)) problems.push(`${q.id}: number দুইবার আছে`);
    seen.add(q.id);
    if (q.options[LETTERS.indexOf(q.answer)] !== q.answer_text) problems.push(`${q.id}: answer কোনো option-এর সঙ্গে মেলে না`);
  }
  const rules = [], ruleNo = new Map(), g = {};
  for (const q of sheet) {
    const k = q.topic + '|' + q.rule;
    if (!ruleNo.has(k)) { ruleNo.set(k, rules.length); rules.push([q.topic, q.rule]); }
    g[q.id] = { r: ruleNo.get(k), s: q.step, p: 0, e: [] };
  }
  const list = new Map();
  for (const q of exams) {
    const ref = g[q.sheet_ref];
    if (!ref) { problems.push(`${q.id}: sheet-এ ${q.sheet_ref} নেই`); continue; }
    ref.p = q.sheet_page; ref.e.push(q.id);
    const key = examKey(q.step, q.set, q.exam);
    if (!list.has(key)) list.set(key, { key, step: q.step, set: q.set, exam: q.exam, qs: [] });
    list.get(key).qs.push({ id: q.id, q: q.question, o: q.options, a: q.answer, w: q.why, n: q.rule_note, g: q.sheet_ref, s: q.source });
  }
  if (problems.length) throw new Error(problems.slice(0, 8).join('\n'));

  const docs = {}, where = {};
  for (const x of list.values()) {
    docs['exam_' + x.key] = x.qs;
    // Question numbers inside one exam run consecutively, so a range is enough.
    const nums = x.qs.map(q => +q.id.slice(2));
    where[x.key] = [Math.min(...nums), Math.max(...nums)];
  }
  for (const q of sheet) {
    (docs[sheetDocId(q.id)] ||= []).push({
      id: q.id, q: q.question, o: q.options, a: q.answer, w: q.why,
      n: q.note ? q.note.split(' | ') : [], g: q.id, s: q.source,
    });
  }
  docs.index = {
    rules, g, where,
    exams: [...list.values()].map(x => ({ key: x.key, step: x.step, set: x.set, exam: x.exam, n: x.qs.length })),
  };
  return { version, docs, counts: { sheet: sheet.length, exam: exams.length, exams: list.size } };
}

/** Which content document holds a question. */
export function docFor(id, index) {
  if (isSheetId(id)) return index.g[id] ? sheetDocId(id) : null;
  const m = /^(\d)([A-Z])(\d+)$/.exec(id);
  if (!m) return null;
  for (const [key, [from, to]] of Object.entries(index.where))
    if (key.startsWith(m[1] + m[2] + '-') && +m[3] >= from && +m[3] <= to) return 'exam_' + key;
  return null;
}

// ---------- marking and counts ----------

export const emptyState = () => ({ v: 1, g: {}, q: {}, h: [] });

/** picks: {questionId: 'a'..'d'}. A question without a pick is a skip, and a skip counts like a mistake. */
export function mark(questions, picks) {
  let ok = 0, wrong = 0, skip = 0;
  const items = questions.map(q => {
    const pick = picks[q.id] || '';
    const res = !pick ? 's' : pick === q.a ? 'r' : 'w';
    if (res === 'r') ok++; else if (res === 'w') wrong++; else skip++;
    return { id: q.id, g: q.g, pick, res };
  });
  return { items, ok, wrong, skip, total: questions.length };
}

/** Adds one finished attempt to a user's running counts. Applying the same attempt twice changes nothing. */
export function applyAttempt(state, att) {
  const st = structuredClone(state || emptyState());
  if (st.h.some(h => h.id === att.id)) return st;
  for (const it of att.items) {
    const g = (st.g[it.g] ||= { w: 0, s: 0, r: 0, t: 0 });
    g[it.res]++; g.t = att.at;
    const q = (st.q[it.id] ||= { w: 0, s: 0, r: 0, t: 0, g: it.g });
    q[it.res]++; q.t = att.at;
  }
  st.h.push({ id: att.id, kind: att.kind, key: att.key, title: att.title, ok: att.ok, wrong: att.wrong, skip: att.skip, total: att.total, ms: att.ms, at: att.at });
  return st;
}

export const misses = c => c ? c.w + c.s : 0;

/** Rule numbers with at least one mistake or skip, most missed first. */
export function weakList(state) {
  return Object.entries(state.g).filter(([, c]) => misses(c) > 0)
    .map(([g, c]) => ({ g, ...c }))
    .sort((a, b) => misses(b) - misses(a) || a.r - b.r || b.t - a.t);
}

export function weakQuestions(state) {
  return Object.entries(state.q).filter(([, c]) => misses(c) > 0)
    .map(([id, c]) => ({ id, ...c }))
    .sort((a, b) => misses(b) - misses(a) || b.t - a.t);
}

export function summary(state) {
  const s = { attempts: state.h.length, ok: 0, wrong: 0, skip: 0, weak: weakList(state).length, last: 0 };
  for (const h of state.h) { s.ok += h.ok; s.wrong += h.wrong; s.skip += h.skip; s.last = Math.max(s.last, h.at); }
  return s;
}

/** Finished exams that still count: not the ones a reader cleared by resetting their set. */
export const live = state => state.h.filter(h => !h.old);
export const timesTaken = (state, key) => live(state).filter(h => h.key === key).length;
/** Takes the given attempts of a set (like "1A") out of the counts. They stay in the history, marked old. */
export function applyReset(state, name, atts, at) {
  const st = structuredClone(state || emptyState());
  for (const att of atts) {
    const row = st.h.find(h => h.id === att.id);
    if (!row || row.old) continue;
    row.old = true;
    for (const it of att.items)
      for (const [box, id] of [[st.g, it.g], [st.q, it.id]]) {
        const c = box[id];
        if (!c) continue;
        c[it.res] = Math.max(0, c[it.res] - 1);
        if (!(c.w + c.s + c.r)) delete box[id];
      }
  }
  (st.z ||= {})[name] = at;
  return st;
}
/** Titles saved before the exam got its present name. */
export const newTitle = t => (t || '').replace('Personal exam', 'Personalized exam');

// ---------- choosing practice questions ----------

/** Best unused question for a rule number: unseen on the same number, then unseen on the same rule, then the least recently seen. */
export function pickFor(g, state, index, used, sameRule) {
  const seen = id => state.q[id];
  const free = ids => ids.filter(id => !used.has(id));
  const own = free([g, ...index.g[g].e]);
  const setNo = id => 'ABC'.indexOf(id[1]); // set A holds the best question of each rule
  const fresh = own.filter(id => !seen(id)).sort((a, b) => (isSheetId(b) - isSheetId(a)) || setNo(a) - setNo(b));
  if (fresh.length) return fresh[0];
  if (sameRule) {
    const near = free(sameRule(index.g[g].r)).filter(id => !seen(id));
    if (near.length) return near[0];
  }
  return own.sort((a, b) => (seen(a)?.t || 0) - (seen(b)?.t || 0))[0] || null;
}

export function ruleMembers(index) {
  const by = {};
  for (const [g, x] of Object.entries(index.g)) (by[x.r] ||= []).push(g);
  return r => by[r] || [];
}

/** Practice list. Numbers missed most and answered right least come first; two rounds so one number is not asked twice in a row. */
export function buildPractice(state, index, { only, size = 20 } = {}) {
  let list = weakList(state).sort((a, b) => (misses(b) - b.r) - (misses(a) - a.r) || misses(b) - misses(a) || a.t - b.t).map(x => x.g);
  if (only) { const want = new Set(only); list = list.filter(g => want.has(g)); }
  list = list.filter(g => index.g[g]);
  const used = new Set(), out = [], same = ruleMembers(index);
  const targets = list.slice(0, Math.max(Math.ceil(size / 2), Math.min(list.length, only ? size : 0)));
  for (let round = 0; round < 2 && out.length < size; round++)
    for (const g of targets) {
      if (out.length >= size) break;
      const id = pickFor(g, state, index, used, same);
      if (id) { used.add(id); out.push(id); }
    }
  return out;
}

// ---------- the personalized exam after Set A ----------

export const hash = text => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.codePointAt(0), 16777619); return n >>> 0; };
/** The same seed always gives the same order, so two devices build the same exam. */
export function shuffle(list, seed) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const j = ((t ^ (t >>> 14)) >>> 0) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** The exams on the sheet's own questions, called set "G": each sheet shuffled as a whole like Set A, and split into as many exams as Set A has.
    The seed is fixed, so the order is the same every time and for everyone; changing it would move questions between exams. No upload needed. */
export function sheetExams(index) {
  return [1, 2, 3, 4].flatMap(step => {
    const gs = shuffle(Object.keys(index.g).filter(g => index.g[g].s === step).sort((a, b) => a.slice(1) - b.slice(1)), step);
    const parts = index.exams.filter(x => x.step === step && x.set === 'A').length;
    return Array.from({ length: parts }, (_, i) => {
      const ids = gs.slice(Math.round(i * gs.length / parts), Math.round((i + 1) * gs.length / parts));
      return { key: examKey(step, 'G', i + 1), step, set: 'G', exam: i + 1, n: ids.length, ids };
    });
  });
}
/** The questions one missed sheet number gets. from: what was finished, Set "A" or the sheet's own exams ("G").
    Round 1 after that, round 2 for the numbers missed again in round 1. No question comes twice, and none from another number. */
export function personalIds(g, index, from, round) {
  const one = set => index.g[g].e.find(id => id[1] === set), a = one('A'), b = one('B'), c = one('C');
  const plan = from === 'A' ? [[b, c || g], [a, c && g]] : [[a, b], [c, g]];
  return plan[round - 1].filter(Boolean);
}
/** The personalized exam for the missed sheet numbers, in parts of about `size` questions, shuffled,
    with each number's questions kept in one part. */
export function buildPersonal(missed, index, seed, { from = 'A', round = 1, size = 100 } = {}) {
  const groups = [...new Set(missed)].filter(g => index.g[g]).map(g => personalIds(g, index, from, round)).filter(x => x.length);
  const mixed = shuffle(groups, seed), parts = Math.ceil(mixed.flat().length / (size * 1.1));
  return Array.from({ length: parts }, (_, i) => shuffle(mixed.filter((_, k) => k % parts === i).flat(), seed + i + 1));
}

// ---------- an exam on chosen topics ----------

/** The grammar topics in sheet order with their sheet numbers. steps: the chosen sheets, none means every sheet. */
export function topicList(index, steps = []) {
  const by = new Map();
  for (const [g, x] of Object.entries(index.g)) {
    if (steps.length && !steps.includes(x.s)) continue;
    const t = index.rules[x.r][0];
    if (!by.has(t)) by.set(t, { topic: t, gs: [], n: 0 });
    const row = by.get(t); row.gs.push(g); row.n += 1 + x.e.length;
  }
  return [...by.values()];
}
/** A topic counts as finished once every number of it in the chosen sheets, or at least in Sheets 1 and 2, has been asked. */
export function topicDone(state, index, topic, gs) {
  const asked = list => list.length > 0 && list.every(g => state.g[g]);
  return asked(gs) || asked(Object.keys(index.g).filter(g => index.g[g].s <= 2 && index.rules[index.g[g].r][0] === topic));
}
/** Questions of the given sheet numbers that were missed or skipped before, the least repaired first. */
export function weakOf(state, gs) {
  const want = new Set(gs), left = c => misses(c) - c.r;
  return weakQuestions(state).filter(x => want.has(x.g) && !x.id.includes('/')).sort((a, b) => left(b) - left(a)).map(x => x.id);
}
/** Questions for the given sheet numbers, spread over as many numbers as possible. The least asked come first.
    Set A is used after C and B, so a topic exam does not spoil the main exams. */
export function buildTopic(state, index, gs, size, seed) {
  const times = id => { const c = state.q[id]; return c ? c.w + c.s + c.r : 0; };
  const order = id => (isSheetId(id) ? 3 : 'CBA'.indexOf(id[1]));
  const asked = ids => ids.reduce((n, id) => n + times(id), 0);
  const rows = shuffle(gs, seed).map(g => [...index.g[g].e, g].sort((a, b) => times(a) - times(b) || order(a) - order(b)))
    .sort((a, b) => asked(a) - asked(b));
  const out = [];
  for (let i = 0; out.length < size && rows.some(r => r[i]); i++)
    for (const r of rows) if (r[i] && out.length < size) out.push(r[i]);
  return shuffle(out, seed + 1);
}

// ---------- the text copied to Claude, and the code pasted back ----------

export function weakReport(name, state, index, max = 60) {
  const s = summary(state), list = weakList(state);
  const answered = s.ok + s.wrong + s.skip;
  const L = [`[GX দুর্বলতা] ${name}`,
    `পরীক্ষা ${s.attempts}টি, প্রশ্ন ${answered}টি: ঠিক ${s.ok}, ভুল ${s.wrong}, স্কিপ ${s.skip}`,
    `দুর্বল নম্বর ${list.length}টি${list.length > max ? `, নিচে সবচেয়ে বেশি ভুল ${max}টি` : ''}`, ''];
  const byG = {};
  for (const [id, c] of Object.entries(state.q)) (byG[c.g] ||= []).push([id, c]);
  for (const x of list.slice(0, max)) {
    const [topic, rule] = index.rules[index.g[x.g]?.r] || ['', ''];
    const missed = (byG[x.g] || []).filter(([, c]) => misses(c)).map(([id, c]) => id + (misses(c) > 1 ? `x${misses(c)}` : ''));
    const right = (byG[x.g] || []).filter(([, c]) => !misses(c)).map(([id]) => id);
    L.push(`${x.g} | ${topic} > ${rule} | ভুল ${x.w}, স্কিপ ${x.s}, ঠিক ${x.r} | ভুল হয়েছে: ${missed.join(', ')}${right.length ? ` | ঠিক হয়েছে: ${right.join(', ')}` : ''}`);
  }
  L.push('', ...CLAUDE_GUIDE);
  return L.join('\n');
}

// ---------- one user's complete history, for the admin ----------

/** Every answer ever given, by sheet number: {g, w, s, r, q: {questionId: [{res, pick, at}]}}. Most missed first. */
export function historyLog(atts) {
  const by = {};
  for (const a of atts) for (const it of a.items) {
    const x = (by[it.g] ||= { g: it.g, w: 0, s: 0, r: 0, q: {} });
    x[it.res]++; (x.q[it.id] ||= []).push({ res: it.res, pick: it.pick, at: a.at });
  }
  return Object.values(by).sort((a, b) => misses(b) - misses(a) || a.r - b.r || +a.g.slice(1) - +b.g.slice(1));
}
/** The whole history as text for Claude. atts: oldest first, titles ready. extra: the questions written for this user, by id. */
export function historyReport(name, atts, index, extra = new Map()) {
  const sum = k => atts.reduce((n, a) => n + a[k], 0);
  const date = t => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(t);
  const L = [`[GX হিস্টোরি] ${name}`,
    `পরীক্ষা ${atts.length}টি, প্রশ্ন ${sum('total')}টি: ঠিক ${sum('ok')}, ভুল ${sum('wrong')}, স্কিপ ${sum('skip')}। reset করা সেটের ফলও এতে আছে।`, '',
    '== পরীক্ষা, পুরোনো থেকে নতুন ==',
    ...atts.map((a, i) => `${i + 1}. ${date(a.at)} | ${a.title} | ঠিক ${a.ok}/${a.total}, ভুল ${a.wrong}, স্কিপ ${a.skip} | ${Math.round(a.ms / 60000)} মিনিট${a.old ? ' | reset করা' : ''}`), '',
    '== প্রতিটি প্রশ্ন, নিয়ম ধরে, সবচেয়ে বেশি ভুল আগে ==',
    'চিহ্ন: R = ঠিক, S = স্কিপ, a/b/c/d = ভুল করে ওটা বেছেছিল। একই প্রশ্ন কয়েকবার দিলে পরপর লেখা: 1A12:b,S,R'];
  const groups = new Map(), own = new Map(); // own: questions written for this user, called X1, X2...
  for (const x of historyLog(atts)) {
    const r = index.g[x.g]?.r ?? -1;
    if (!groups.has(r)) groups.set(r, { w: 0, s: 0, r: 0, rows: [] });
    const y = groups.get(r); y.w += x.w; y.s += x.s; y.r += x.r;
    y.rows.push(`${x.g} | ` + Object.entries(x.q).map(([id, list]) => {
      if (id.includes('/') && !own.has(id)) own.set(id, 'X' + (own.size + 1));
      return `${own.get(id) || id}:${list.map(o => (o.res === 'r' ? 'R' : o.res === 's' ? 'S' : o.pick)).join(',')}`;
    }).join(' '));
  }
  for (const [r, y] of [...groups].sort((a, b) => misses(b[1]) - misses(a[1])))
    L.push('', `# ${(index.rules[r] || ['?', '?']).join(' > ')} | ভুল ${y.w}, স্কিপ ${y.s}, ঠিক ${y.r}`, ...y.rows);
  if (own.size) {
    L.push('', '== আলাদা করে বানানো প্রশ্ন ==');
    for (const [id, x] of own) { const q = extra.get(id); L.push(q ? `${x} (${q.g}) ${q.q}\n${q.o.map((o, i) => (LETTERS[i] === q.a ? '*' : '') + o).join(' | ')}` : `${x}: প্রশ্নটা মুছে ফেলা হয়েছে`); }
  }
  L.push('', '--- Claude-এর জন্য ---',
    'উপরে একজন ইউজারের পুরো হিস্টোরি। G = শিটের নিয়মের নম্বর, 1A12-এর মতো নম্বর = পরীক্ষার প্রশ্ন। প্রজেক্টের english-mcq/00-guide.md ও zip থেকে প্রশ্নগুলো পাবে।',
    '১) বিশ্লেষণ করো: কোন topic ও নিয়ম সবচেয়ে দুর্বল, কোন ভুল option বারবার বাছছে আর কেন, কোনটা স্কিপ করছে, আগের চেয়ে ভালো না খারাপ হচ্ছে।',
    ...CLAUDE_GUIDE.slice(3));
  return L.join('\n');
}

export const CLAUDE_GUIDE = [
  '--- Claude-এর জন্য ---',
  'উপরে একজন ইউজারের ভুলের হিসাব। G = শিটের নিয়মের নম্বর, 1A12-এর মতো নম্বর = পরীক্ষার প্রশ্ন। প্রজেক্টের english-mcq/00-guide.md ও zip থেকে প্রশ্নগুলো পাবে।',
  '১) আগে ৪-৫ লাইনে বলো কোন নিয়মগুলো সবচেয়ে দুর্বল আর কেন ভুল হচ্ছে।',
  '২) তারপর প্র্যাকটিসের প্রশ্ন বেছে নিচের ফরম্যাটে একটা code block দাও। আগে পুরোনো প্রশ্ন থেকে (যেগুলো উপরের তালিকায় নেই), আমি চাইলে নতুন বানিয়ে।',
  'GX-SET',
  'নাম: সেটের ছোট নাম',
  'প্রশ্ন: 1B45, 2C12, G45, G210x2',
  'N1 (G45) নতুন প্রশ্নের বাক্য ____ এভাবে।',
  'option | *সঠিক option | option | option',
  '= কেন ঠিক',
  '> নিয়মের নোট (না দিলেও চলে)',
  'G45x2 মানে ওই নিয়ম থেকে সাইট নিজে ২টি প্রশ্ন বেছে নেবে। N প্রশ্নে সব সময় ৪টি option আর একটাতেই * থাকবে।',
];

/** Reads a GX-SET code. Returns {title, ids, auto, extra, errors}. */
export function parseSet(text, index) {
  const bn = '০১২৩৪৫৬৭৮৯';
  const out = { title: '', ids: [], auto: [], extra: [], errors: [] };
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^```/.test(l) && !/^GX-SET$/i.test(l));
  let cur = null;
  const close = () => {
    if (cur && !cur.o) out.errors.push(`${cur.id}: option-এর লাইন নেই`);
    else if (cur && !cur.bad) { delete cur.bad; out.extra.push(cur); }
    cur = null;
  };
  for (const line of lines) {
    let m;
    if ((m = /^(?:নাম|title)\s*[:：]\s*(.+)$/i.exec(line))) { out.title = m[1].slice(0, 80); continue; }
    if ((m = /^N(\d+)\s*\((G\d+)\)\s*(.+)$/.exec(line))) {
      close();
      cur = { id: 'N' + m[1], g: m[2], q: m[3], o: null, a: '', w: '', n: [], s: 'নতুন' };
      if (!index.g[m[2]]) { out.errors.push(`${cur.id}: ${m[2]} sheet-এ নেই`); cur.bad = true; }
      if (out.extra.some(x => x.id === cur.id)) { out.errors.push(`${cur.id}: একই number দুইবার`); cur.bad = true; }
      continue;
    }
    if (cur) {
      if (line.startsWith('=')) cur.w = line.slice(1).trim();
      else if (line.startsWith('>')) cur.n.push(line.slice(1).trim());
      else if (!cur.o && line.includes('|')) {
        const parts = line.split('|').map(s => s.trim());
        const right = parts.findIndex(p => p.startsWith('*'));
        cur.o = parts.map(p => p.replace(/^\*/, '').trim());
        if (parts.length !== 4 || right < 0 || parts.filter(p => p.startsWith('*')).length !== 1 || cur.o.some(p => !p)) {
          out.errors.push(`${cur.id}: ৪টি option আর ঠিক একটা * লাগবে`); cur.bad = true;
        } else cur.a = LETTERS[right];
      } else out.errors.push(`${cur.id}: এই লাইনটা বোঝা যায়নি: ${line.slice(0, 40)}`);
      continue;
    }
    const plain = line.replace(/[০-৯]/g, d => bn.indexOf(d));
    for (const t of plain.matchAll(/\b(G\d+)(?:\s*[x×]\s*(\d+))?|\b(\d[A-Z]\d+)\b/gi)) {
      if (t[1]) {
        const g = t[1].toUpperCase();
        if (index.g[g]) out.auto.push([g, Math.min(+(t[2] || 1), 10)]); else out.errors.push(`${g} sheet-এ নেই`);
      } else {
        const id = t[3].toUpperCase();
        if (!docFor(id, index)) out.errors.push(`${id} নামে কোনো question নেই`);
        else if (!out.ids.includes(id)) out.ids.push(id);
      }
    }
  }
  close();
  return out;
}

/** Fixes the final question list of a parsed set for one user. */
export function resolveSet(parsed, state, index) {
  const used = new Set(parsed.ids), items = [...parsed.ids], same = ruleMembers(index);
  for (const [g, n] of parsed.auto)
    for (let i = 0; i < n; i++) {
      const id = pickFor(g, state, index, used, same);
      if (id) { used.add(id); items.push(id); }
    }
  return items;
}
