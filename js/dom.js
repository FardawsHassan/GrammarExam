// Small DOM helpers. Text always goes in as text, never as HTML.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false));
  return el;
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const clock = ms => { const s = Math.floor(ms / 1000), p = x => String(x).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); };
export const day = t => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(t);
export const pct = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%';
export const newId = () => crypto.randomUUID ? crypto.randomUUID().slice(0, 18) : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

let timer;
export function toast(text, bad) {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, 4000);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const a = h('textarea', { value: text, style: 'position:fixed;opacity:0' });
    document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove();
    if (!ok) { toast('Copy হয়নি, আবার চেষ্টা করো', true); return false; }
  }
  return true;
}
export function ask(title, body, yes, no = 'Cancel') {
  return new Promise(done => {
    const d = h('dialog', { onclose: () => { d.remove(); done(d.returnValue === 'yes'); } },
      h('form', { method: 'dialog' }, h('h2', title), body && h('p', body),
        h('div.row', h('button.btn.main', { value: 'yes' }, yes), h('button.btn', { value: 'no' }, no))));
    document.body.append(d); d.showModal();
  });
}
/** Text size and colours, kept on this device. extra: more buttons for the last row. */
export function lookDialog(...extra) {
  const look = document.documentElement.dataset;
  const pick = (key, label, options) => h('fieldset.pick', h('legend', label), h('div', options.map(([value, text]) => h('label',
    h('input', { type: 'radio', name: key, value, checked: (look[key] || '') === value, onchange: () => {
      if (value) look[key] = value; else delete look[key];
      try { localStorage.setItem('gx:look', JSON.stringify({ ...look })); } catch { /* storage blocked: lasts until reload */ }
    } }), h('span', text)))));
  const d = h('dialog', { onclose: () => d.remove() }, h('form', { method: 'dialog' }, h('h2', 'Settings'),
    pick('size', 'Text size', [['s', 'Small'], ['', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']]),
    pick('theme', 'Theme', [['', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']]),
    h('div.row', h('button.btn.main', 'Done'), ...extra)));
  document.body.append(d); d.showModal();
}
/** Disables a button while its work runs and shows any error. */
export const busy = fn => async e => {
  const b = e.currentTarget; if (b.disabled) return; b.disabled = true;
  try { await fn(e); } catch (x) { toast(explain(x), true); } finally { b.disabled = false; }
};
export function explain(e) {
  const c = e?.code || '';
  if (c.includes('permission-denied')) return 'এই কাজের permission নেই। Admin-কে জানাও।';
  if (c.includes('unauthorized-domain')) return 'Firebase-এ এই site-এর domain approve করা হয়নি।';
  if (c.includes('popup-blocked')) return 'Browser login window আটকে দিয়েছে। Pop-up চালু করে আবার চাপো।';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return 'Login শেষ হয়নি। আবার চাপো।';
  if (c.includes('resource-exhausted')) return 'আজকের Firebase limit শেষ। কাল আবার চলবে।';
  if (c.includes('unavailable') || c.includes('network') || !navigator.onLine) return 'Internet পাওয়া যাচ্ছে না। Connection দেখে আবার চেষ্টা করো।';
  return e?.message || 'কাজটা হয়নি। আবার চেষ্টা করো।';
}
