// Aufgaben: Lehrkraft erstellt, Schüler bearbeiten geführt, Abgabe-Code zum Nachvollziehen. Ohne Server. GPL-3.0-or-later.
import qrcode from './lib/qrcode.mjs';
import { asciiMath } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const MAXLEN = 3900; // Forms-Langtext: 4.000 Zeichen
const MINE = 'schulcas-tasks-v1';
const WORK = 'schulcas-work-';
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll */ } } };

let ce, ask;

// ---------- Kodierung: JSON → deflate → base64url ----------
const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function streamBytes(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') return 'z' + b64(await streamBytes(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64(raw);
}
async function unpack(s) {
  s = s.trim();
  const bytes = unb64(s.slice(1));
  const raw = s[0] === 'z' ? await streamBytes(bytes, new DecompressionStream('deflate-raw')) : bytes;
  return JSON.parse(new TextDecoder().decode(raw));
}
const newId = () => Math.random().toString(36).slice(2, 8);

// ---------- Antworten prüfen (Giac) ----------
function splitTop(s, list) {
  const out = []; let depth = 0, cur = '';
  const seps = list ? /^(;|,|\s+oder\s+|\s+und\s+)/i : /^;/;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    const m = depth === 0 && seps.exec(s.slice(i));
    if (m) { out.push(cur); cur = ''; i += m[0].length - 1; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((t) => t.trim()).filter(Boolean);
}
const stripLabel = (s) => s.replace(/^\s*[A-Za-z]\w*'*(\([^()]*\))?\s*=(?!=)\s*/, '');
const isList = (s) => /^\s*[{[]/.test(s) || splitTop(s.replace(/^\s*[{[]|[}\]]\s*$/g, ''), true).length > 1;
const listItems = (s) => splitTop(s.replace(/^\s*[{[]|[}\]]\s*$/g, ''), true).map(stripLabel);
const num = (s) => { const v = parseFloat(s); return /^-?[\d.]+(e[-+]?\d+)?$/i.test(String(s).trim()) ? v : NaN; };

async function sameValue(a, b, tol) {
  if (!a || !b) return false;
  // Ohne Toleranz zählt eine korrekt gerundete Dezimalzahl (z. B. 0.333 für 1/3)
  const dm = /^\s*-?\d+\.(\d+)\s*$/.exec(a);
  if (!tol && dm) tol = 0.5 * 10 ** -dm[1].length + 1e-12;
  try {
    if (await ce(`simplify((${a})-(${b}))`) === '0') return true;
    const d = num(await ce(`evalf((${a})-(${b}))`));
    if (Number.isFinite(d)) return Math.abs(d) <= (tol || 1e-9) * (tol ? 1 : 1 + Math.abs(num(await ce(`evalf(${b})`)) || 0));
    // mit Variablen: an Probestellen vergleichen
    const vars = (/\[(.*)\]/.exec(await ce(`lname((${a})-(${b}))`))?.[1] || '').split(',').map((t) => t.trim()).filter(Boolean);
    if (!vars.length) return false;
    for (const pt of [[0.731], [1.37], [-2.113]]) {
      const vals = vars.map((_, i) => pt[0] + 0.41 * i);
      const dd = num(await ce(`evalf(subst((${a})-(${b}),[${vars}],[${vals}]))`));
      const ref = num(await ce(`evalf(subst(${b},[${vars}],[${vals}]))`));
      if (!Number.isFinite(dd) || Math.abs(dd) > 1e-8 * (1 + Math.abs(ref || 0))) return false;
    }
    return true;
  } catch { return false; }
}
async function sameEquation(a, b) { // gleiche Gleichung bis auf Vielfache
  const [l1, r1] = a.split(/=(?!=)/), [l2, r2] = b.split(/=(?!=)/);
  try {
    const q = await ce(`simplify(((${l1})-(${r1}))/((${l2})-(${r2})))`);
    return q !== '0' && !/[a-z]/i.test((await ce(`lname(${q})`)).replace(/[[\]]/g, '')) && !/undef|inf/.test(q);
  } catch { return false; }
}
export async function check(expected, answer, tol) {
  if (!answer?.trim()) return false;
  expected = asciiMath(expected); answer = asciiMath(answer);
  tol = parseFloat(String(tol || '').replace(',', '.')) || 0;
  if (isList(expected)) {
    const want = listItems(expected), got = listItems(answer);
    if (want.length !== got.length) return false;
    const used = new Set();
    for (const w of want) {
      let hit = -1;
      for (let k = 0; k < got.length && hit < 0; k++) if (!used.has(k) && await sameValue(got[k], w, tol)) hit = k;
      if (hit < 0) return false;
      used.add(hit);
    }
    return true;
  }
  const dec = (s) => s.replace(/(\d),(\d)/g, '$1.$2');
  let e = dec(expected), g = dec(answer);
  const eqE = /[^<>!:]=(?!=)/.test(e) && stripLabel(e).includes('=');
  if (!eqE) { e = stripLabel(e); g = stripLabel(g); }
  if (eqE) return g.includes('=') && await sameEquation(stripLabel(e), stripLabel(g));
  return sameValue(g, e, tol);
}

// ---------- Schülermodus ----------
let task = null, work = null;

function saveWork() { if (task) ls.set(WORK + task.id, work); }
function log(k, data) {
  if (!task || work.done) return;
  work.log.push({ t: Math.round((Date.now() - work.start) / 1000), k, s: work.cur, ...data });
  saveWork();
}
const cut = (s, n) => (s && s.length > n ? s.slice(0, n) + '…' : s);

export async function openTask(code) {
  const t = await unpack(code);
  if (!t?.steps) throw new Error('Kein gültiger Aufgaben-Link');
  task = t;
  work = ls.get(WORK + t.id, null) || { start: Date.now(), cur: 0, ans: {}, tips: {}, log: [], done: false };
  saveWork();
  document.querySelector('[data-view="main"]')?.click();
  renderPanel();
}

function renderPanel() {
  const box = $('#task-panel');
  if (!task) { box.hidden = true; return; }
  box.hidden = false;
  const s = task.steps[work.cur];
  const a = work.ans[work.cur];
  const nTips = work.tips[work.cur] || 0;
  const showFb = task.fb === 'now' || work.done;
  const answer = el('input', { className: 'kbd', value: a?.v ?? '', placeholder: 'Ergebnis eingeben', spellcheck: false, autocomplete: 'off' });
  answer.inputMode = document.body.dataset.kbd === 'sys' ? 'text' : 'none';
  answer.disabled = work.done;
  let checking = false;
  const submit = async () => {
    const v = answer.value.trim();
    if (!v || checking) return;
    checking = true;
    const ok = await check(s.a, v, s.tol);
    checking = false;
    work.ans[work.cur] = { v, ok, n: (a?.n || 0) + 1 };
    log('a', { v: cut(v, 200), ok });
    if (task.fb !== 'now' && work.cur < task.steps.length - 1) work.cur++;
    renderPanel();
  };
  answer.addEventListener('exe', submit);
  answer.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  const btn = (label, fn, cls = '') => { const b = el('button', { textContent: label, className: cls }); b.addEventListener('pointerdown', (e) => e.preventDefault()); b.onclick = fn; return b; };
  const nav = (d) => { work.cur = Math.max(0, Math.min(task.steps.length - 1, work.cur + d)); saveWork(); renderPanel(); };

  const fb = a && showFb ? el('div', { className: 'tp-fb ' + (a.ok ? 'ok' : 'no'), textContent: a.ok ? '✓ richtig' : '✗ noch nicht richtig' }) : a ? el('div', { className: 'tp-fb', textContent: 'Antwort gespeichert' }) : '';
  const tips = (s.tips || []).slice(0, nTips).map((t, i) => el('div', { className: 'tp-tip', textContent: `Tipp ${i + 1}: ${t}` }));
  const collapsed = box.classList.contains('collapsed');
  box.replaceChildren(
    el('div', { className: 'tp-head' },
      el('b', { textContent: task.title || 'Aufgabe' }),
      el('span', { className: 'tp-count', textContent: `Schritt ${work.cur + 1}/${task.steps.length}` }),
      btn(collapsed ? '▾' : '▴', () => { box.classList.toggle('collapsed'); renderPanel(); }, 'tp-small'),
      btn('Beenden', async () => { const v = await ask('Aufgabe schließen?', [['Fortschritt bleibt gespeichert. Mit dem Link geht es später weiter.', 'Ja', ['Ja', 'Nein']]]); if (v?.[0] === 'Ja') { task = null; renderPanel(); } }, 'tp-small')),
    ...(collapsed ? [] : [
      task.text ? el('div', { className: 'tp-text', textContent: task.text }) : '',
      el('div', { className: 'tp-step' }, btn('◀', () => nav(-1), 'tp-small'), el('span', { textContent: s.q }), btn('▶', () => nav(1), 'tp-small')),
      el('div', { className: 'tp-row' }, answer,
        btn(task.fb === 'now' ? 'Prüfen' : 'Speichern', submit, 'tp-main'),
        btn(`Tipp${s.tips?.length ? ` (${s.tips.length - nTips})` : ''}`, () => {
          if (nTips >= (s.tips?.length || 0)) return;
          work.tips[work.cur] = nTips + 1; log('h', { v: String(nTips + 1) }); renderPanel();
        }),
        btn('Überspringen', () => { log('skip', {}); nav(1); })),
      fb, ...tips,
      work.done ? btn('Abgabe-Code erneut anzeigen', () => showSubmission()) : btn('Abgeben', () => finish(), 'tp-submit'),
    ]));
}

async function finish() {
  const open = task.steps.filter((_, i) => !work.ans[i]).length;
  const v = await ask('Abgeben', [['Dein Name', work.name || '']], open ? `${open} Schritt(e) ohne Antwort. Nach dem Abgeben kannst du nichts mehr ändern.` : 'Nach dem Abgeben kannst du nichts mehr ändern.');
  if (!v || !v[0]) return;
  work.name = v[0]; work.done = true; work.end = Date.now();
  saveWork(); renderPanel();
  showSubmission();
}

async function submissionCodes() {
  const res = task.steps.map((_, i) => ({ v: work.ans[i]?.v ?? null, ok: work.ans[i]?.ok ?? false, n: work.ans[i]?.n ?? 0, h: work.tips[i] || 0 }));
  const body = { v: 1, id: task.id, title: task.title, name: work.name, start: work.start, end: work.end, res, log: work.log };
  let packed = await pack(body);
  if (packed.length > MAXLEN * 3) { // sehr lang: Ergebnisse im Verlauf kürzen
    body.log = work.log.map((e) => ({ ...e, r: cut(e.r, 40) }));
    packed = await pack(body);
  }
  if (packed.length <= MAXLEN - 4) return ['SC1.' + packed];
  const size = MAXLEN - 12, parts = Math.ceil(packed.length / size);
  return Array.from({ length: parts }, (_, i) => `SC1.${i + 1}/${parts}.` + packed.slice(i * size, (i + 1) * size));
}

async function showSubmission() {
  const codes = await submissionCodes();
  const dlg = $('#task-dialog');
  const summary = resultTable(task, work.ans, work.tips);
  dlg.querySelector('.td-body').replaceChildren(
    el('h3', { textContent: 'Abgabe' }),
    el('p', { textContent: codes.length > 1 ? `Dein Abgabe-Code hat ${codes.length} Teile. Kopiere jeden Teil in ein eigenes Feld (oder nacheinander in dasselbe Feld).` : 'Kopiere diesen Code und füge ihn in Forms oder Teams ein.' }),
    ...codes.map((c, i) => {
      const ta = el('textarea', { value: c, readOnly: true, rows: 3, className: 'td-code' });
      const cp = el('button', { textContent: codes.length > 1 ? `Teil ${i + 1} kopieren` : 'Code kopieren', className: 'td-copy' });
      cp.onclick = async () => { try { await navigator.clipboard.writeText(c); cp.textContent = 'Kopiert ✓'; } catch { ta.select(); } };
      return el('div', {}, ta, cp, el('span', { className: 'small', textContent: ` ${c.length} Zeichen` }));
    }),
    el('h4', { textContent: 'Dein Ergebnis' }), summary);
  dlg.showModal();
}

function resultTable(t, ans, tips) {
  return el('table', { className: 'td-table' },
    el('tr', {}, ...['#', 'Aufgabe', 'Antwort', '', 'Tipps'].map((h) => el('th', { textContent: h }))),
    ...t.steps.map((s, i) => {
      const a = ans[i];
      return el('tr', {}, el('td', { textContent: i + 1 }), el('td', { textContent: s.q }), el('td', { textContent: a?.v ?? '–' }),
        el('td', { className: a ? (a.ok ? 'ok' : 'no') : '', textContent: a ? (a.ok ? '✓' : '✗') : '–' }), el('td', { textContent: tips[i] || 0 }));
    }));
}

// ---------- Lehrkraft: Editor ----------
let draft = null;
const mine = () => ls.get(MINE, []);
function storeDraft() {
  const list = mine().filter((t) => t.id !== draft.id);
  list.unshift(draft);
  ls.set(MINE, list.slice(0, 50));
}
const emptyTask = () => ({ id: newId(), title: '', text: '', fb: 'end', steps: [{ q: '', a: '', tol: '', tips: [] }] });

function field(label, value, onInput, { area = false, ph = '', kbd = false } = {}) {
  const f = el(area ? 'textarea' : 'input', { value: value ?? '', placeholder: ph, spellcheck: !kbd, autocomplete: 'off' });
  if (area) f.rows = 2;
  if (kbd) { f.className = 'kbd'; f.inputMode = document.body.dataset.kbd === 'sys' ? 'text' : 'none'; }
  f.addEventListener('input', () => { onInput(f.value); storeDraft(); });
  return el('label', { className: 's-field wide' }, el('span', { textContent: label }), f);
}

function renderEditor() {
  const box = $('#ta-main');
  const fbSel = el('select');
  for (const [v, l] of [['end', 'Rückmeldung erst am Ende'], ['now', 'Rückmeldung sofort (✓/✗)']]) fbSel.append(new Option(l, v, false, draft.fb === v));
  fbSel.onchange = () => { draft.fb = fbSel.value; storeDraft(); };
  const steps = draft.steps.map((s, i) => {
    const del = el('button', { textContent: '✕', className: 'g-del', title: 'Schritt löschen' });
    del.onclick = () => { draft.steps.splice(i, 1); if (!draft.steps.length) draft.steps.push({ q: '', a: '', tol: '', tips: [] }); storeDraft(); renderEditor(); };
    const test = el('span', { className: 'ta-test' });
    const tryIt = el('button', { textContent: 'Antwort testen', className: 'ta-try' });
    tryIt.onclick = async () => {
      const v = await ask(`Schritt ${i + 1} testen`, [['Schülerantwort', '']], `Erwartet: ${s.a}`);
      if (v) test.textContent = (await check(s.a, v[0], s.tol)) ? `„${v[0]}“ ✓ wird als richtig erkannt` : `„${v[0]}“ ✗ wird als falsch gewertet`;
    };
    return el('div', { className: 'd-obj' },
      el('div', { className: 'd-head' }, el('b', { textContent: `Schritt ${i + 1}` }), del),
      el('div', { className: 'ta-grid' },
        field('Anweisung', s.q, (v) => (s.q = v), { area: true, ph: 'z. B. Bilde die erste Ableitung.' }),
        field('Erwartetes Ergebnis', s.a, (v) => (s.a = v), { kbd: true, ph: 'z. B. 3x^2-3  oder  x=-1; x=1' }),
        field('Toleranz bei Dezimalzahlen (optional)', s.tol, (v) => (s.tol = v), { ph: 'z. B. 0.01' }),
        field('Tipps (einer pro Zeile)', (s.tips || []).join('\n'), (v) => (s.tips = v.split('\n').map((t) => t.trim()).filter(Boolean)), { area: true, ph: 'Tipp 1\nTipp 2' })),
      el('div', {}, tryIt, test));
  });
  const addStep = el('button', { textContent: '+ Schritt', className: 'g-add' });
  addStep.onclick = () => { draft.steps.push({ q: '', a: '', tol: '', tips: [] }); storeDraft(); renderEditor(); };
  box.replaceChildren(
    el('div', { className: 'ta-grid' },
      field('Titel', draft.title, (v) => (draft.title = v), { ph: 'z. B. Extrempunkte' }),
      field('Aufgabentext', draft.text, (v) => (draft.text = v), { area: true, ph: 'Untersuche f(x)=x^3-3x auf Extrempunkte.' }),
      el('label', { className: 's-field wide' }, el('span', { textContent: 'Rückmeldung für Schüler' }), fbSel)),
    el('h4', { textContent: 'Schritte' }), ...steps, addStep,
    el('p', { className: 'small', textContent: 'Mehrere Lösungen mit ; oder „oder“ trennen (Reihenfolge egal). Gleichwertige Terme wie 3(x^2-1) zählen als richtig. Die Aufgabe wird nur auf diesem Gerät gespeichert, bis du sie teilst.' }));
}

async function shareDraft() {
  if (!draft.steps.some((s) => s.q && s.a)) return ask('Teilen', [], 'Bitte mindestens einen Schritt mit Anweisung und erwartetem Ergebnis ausfüllen.');
  const code = await pack({ ...draft, steps: draft.steps.filter((s) => s.q) });
  const link = `${location.origin}${location.pathname}#a=${code}`;
  const qr = qrcode(0, 'L');
  qr.addData(link); qr.make();
  const n = qr.getModuleCount(), px = Math.max(3, Math.floor(360 / (n + 8)));
  const cv = el('canvas', { width: (n + 8) * px, height: (n + 8) * px, className: 'td-qr' });
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect((k + 4) * px, (r + 4) * px, px, px);
  const ta = el('textarea', { value: link, readOnly: true, rows: 3, className: 'td-code' });
  const cp = el('button', { textContent: 'Link kopieren', className: 'td-copy' });
  cp.onclick = async () => { try { await navigator.clipboard.writeText(link); cp.textContent = 'Kopiert ✓'; } catch { ta.select(); } };
  const big = el('button', { textContent: 'QR groß anzeigen', className: 'td-copy' });
  big.onclick = () => cv.classList.toggle('big');
  const dlg = $('#task-dialog');
  dlg.querySelector('.td-body').replaceChildren(el('h3', { textContent: `Aufgabe teilen: ${draft.title || 'ohne Titel'}` }),
    el('p', { className: 'small', textContent: 'Schüler öffnen den Link (z. B. über Teams) oder scannen den QR-Code. Die Aufgabe steckt komplett im Link, es wird nichts hochgeladen.' }),
    ta, cp, big, el('div', {}, cv));
  dlg.showModal();
}

// ---------- Import / Export (Textformat) ----------
// # Titel / Text: … / Rückmeldung: Ende|sofort / Schritt: … / Ergebnis: … / Toleranz: … / Tipp: …
export function parseTasks(src) {
  const tasks = [];
  let t = null, step = null;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line === '---') continue;
    if (line.startsWith('#')) { t = { ...emptyTask(), title: line.replace(/^#+\s*/, ''), steps: [] }; tasks.push(t); step = null; continue; }
    const m = /^([A-Za-zÄÖÜäöü]+)\s*:\s*(.*)$/.exec(line);
    if (!t) { t = { ...emptyTask(), steps: [] }; tasks.push(t); }
    const key = m?.[1].toLowerCase(), val = m?.[2].trim() ?? line;
    if (key === 'text' || key === 'aufgabe') t.text = t.text ? t.text + '\n' + val : val;
    else if (key === 'rückmeldung' || key === 'rueckmeldung') t.fb = /sofort/i.test(val) ? 'now' : 'end';
    else if (key === 'schritt') { step = { q: val, a: '', tol: '', tips: [] }; t.steps.push(step); }
    else if (key === 'ergebnis' && step) step.a = val;
    else if (key === 'toleranz' && step) step.tol = val;
    else if (key === 'tipp' && step) step.tips.push(val);
    else if (step && !m) step.q += '\n' + line; // Fortsetzung der Anweisung
    else if (!m) t.text = t.text ? t.text + '\n' + line : line;
  }
  return tasks.filter((x) => x.steps.length);
}
export function taskToText(t) {
  const lines = [`# ${t.title || 'Aufgabe'}`];
  if (t.text) lines.push(...t.text.split('\n').map((l, i) => (i ? l : 'Text: ' + l)));
  lines.push(`Rückmeldung: ${t.fb === 'now' ? 'sofort' : 'Ende'}`);
  for (const s of t.steps) {
    lines.push(`Schritt: ${s.q.replace(/\n/g, ' ')}`, `Ergebnis: ${s.a}`);
    if (s.tol) lines.push(`Toleranz: ${s.tol}`);
    for (const tip of s.tips || []) lines.push(`Tipp: ${tip}`);
  }
  return lines.join('\n');
}

function importDialog() {
  const dlg = $('#task-dialog');
  const ta = el('textarea', { rows: 12, className: 'td-code', placeholder: '# Extrempunkte\nText: Untersuche f(x)=x^3-3x auf Extrempunkte.\nRückmeldung: Ende\nSchritt: Bilde die erste Ableitung.\nErgebnis: 3x^2-3\nTipp: Potenzregel\nSchritt: Löse f\'(x)=0.\nErgebnis: x=-1; x=1' });
  const msg = el('p', { className: 'small' });
  const go = el('button', { textContent: 'Importieren', className: 'td-copy' });
  go.onclick = async () => {
    const found = parseTasks(ta.value.replace(/\S*#a=[A-Za-z0-9_-]+/g, ''));
    for (const m of ta.value.matchAll(/#a=([A-Za-z0-9_-]+)/g)) {
      try { const t = await unpack(m[1]); if (t?.steps) found.push(t); } catch { /* übergehen */ }
    }
    if (!found.length) { msg.textContent = 'Keine Aufgabe erkannt. Jede Aufgabe braucht mindestens eine Zeile „Schritt: …“.'; return; }
    const list = mine().filter((x) => !found.some((f) => f.id === x.id));
    ls.set(MINE, [...found, ...list].slice(0, 100));
    draft = found[0]; renderEditor();
    msg.textContent = `${found.length} Aufgabe(n) importiert: ${found.map((f) => f.title || 'ohne Titel').join(', ')}. Sie stehen unter „Meine Aufgaben“.`;
  };
  dlg.querySelector('.td-body').replaceChildren(el('h3', { textContent: 'Aufgaben importieren' }),
    el('p', { className: 'small', textContent: 'Text im Format unten einfügen (mehrere Aufgaben untereinander, jede beginnt mit #) oder Aufgaben-Links.' }),
    ta, go, msg);
  dlg.showModal();
}
function exportDialog() {
  const text = mine().map(taskToText).join('\n\n');
  const dlg = $('#task-dialog');
  const ta = el('textarea', { rows: 14, className: 'td-code', value: text, readOnly: true });
  const cp = el('button', { textContent: 'Alles kopieren', className: 'td-copy' });
  cp.onclick = async () => { try { await navigator.clipboard.writeText(text); cp.textContent = 'Kopiert ✓'; } catch { ta.select(); } };
  dlg.querySelector('.td-body').replaceChildren(el('h3', { textContent: `Meine Aufgaben exportieren (${mine().length})` }),
    el('p', { className: 'small', textContent: 'Als Sicherung oder zum Übertragen auf ein anderes Gerät: kopieren und dort unter „Importieren“ einfügen.' }), ta, cp);
  dlg.showModal();
}

// ---------- Lehrkraft: Abgabe ansehen ----------
async function readSubmission(text) {
  const parts = [...text.matchAll(/SC1\.(?:(\d+)\/(\d+)\.)?([A-Za-z0-9_-]+)/g)];
  if (!parts.length) throw new Error('Kein Abgabe-Code gefunden (beginnt mit SC1.)');
  let packed;
  if (!parts[0][1]) packed = parts[0][3];
  else {
    const total = +parts[0][2], got = {};
    for (const p of parts) got[+p[1]] = p[3];
    const missing = Array.from({ length: total }, (_, i) => i + 1).filter((i) => !got[i]);
    if (missing.length) throw new Error(`Es fehlen Teil(e) ${missing.join(', ')} von ${total}.`);
    packed = Array.from({ length: total }, (_, i) => got[i + 1]).join('');
  }
  return unpack(packed);
}

const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
async function texOf(r) { const t = await ce(`latex(quote(${r}))`); return /Error|undef/.test(t) ? null : t.replace(/^"|"$/g, ''); }

function renderReplay(sub) {
  const box = $('#ta-main');
  const t = mine().find((x) => x.id === sub.id);
  const steps = t?.steps || sub.res.map((_, i) => ({ q: `Schritt ${i + 1}` }));
  const right = sub.res.filter((r) => r.ok).length, tips = sub.res.reduce((s, r) => s + r.h, 0);
  const dur = sub.end ? Math.round((sub.end - sub.start) / 60000) : '?';
  let shown = 0;
  const list = el('div', { className: 'rp-list' });
  const items = sub.log.map((e) => {
    const step = `S${e.s + 1}`;
    let body;
    if (e.k === 'in') {
      const out = el('div', { className: 'rp-out' });
      out.textContent = e.r ?? '';
      if (e.r && !e.err && window.katex) texOf(e.r).then((tex) => { if (tex) try { katex.render(tex, out); } catch { /* Text bleibt */ } });
      body = [el('code', { textContent: e.v }), out];
    } else if (e.k === 'a') body = [el('b', { textContent: `Antwort: ${e.v} ` }), el('span', { className: e.ok ? 'ok' : 'no', textContent: e.ok ? '✓' : '✗' })];
    else if (e.k === 'h') body = [el('span', { textContent: `💡 Tipp ${e.v} angesehen` })];
    else if (e.k === 'skip') body = [el('span', { textContent: '⏭ Schritt übersprungen' })];
    else if (e.k === 'g') body = [el('span', { textContent: `Grafik: ${e.v}` })];
    else body = [el('span', { textContent: e.k })];
    return el('div', { className: 'rp-item k-' + e.k }, el('span', { className: 'rp-time', textContent: `${mmss(e.t)} ${step}` }), el('div', {}, ...body));
  });
  const counter = el('span', { className: 'small' });
  const show = (n) => { shown = Math.max(0, Math.min(items.length, n)); list.replaceChildren(...items.slice(0, shown)); counter.textContent = ` ${shown}/${items.length}`; list.lastElementChild?.scrollIntoView({ block: 'nearest' }); };
  const b = (l, fn) => { const x = el('button', { textContent: l }); x.onclick = fn; return x; };
  box.replaceChildren(
    el('h3', { textContent: `${sub.name} – ${sub.title || 'Aufgabe'}` }),
    el('p', { textContent: `${right} von ${sub.res.length} Schritten richtig · ${tips} Tipps · Dauer ca. ${dur} min · ${new Date(sub.start).toLocaleString('de-DE')}` }),
    t ? '' : el('p', { className: 'small', textContent: 'Hinweis: Diese Aufgabe ist auf diesem Gerät nicht gespeichert, daher fehlen die Anweisungen.' }),
    resultTable({ steps }, sub.res, sub.res.map((r) => r.h)),
    el('h4', { textContent: 'Rechenweg abspielen' }),
    el('div', { className: 'rp-ctrl' }, b('⏮ Von vorn', () => show(0)), b('◀', () => show(shown - 1)), b('▶ Weiter', () => show(shown + 1)), b('Alles zeigen', () => show(items.length)), counter),
    list);
  show(0);
}

// ---------- Aufbau ----------
export function initTask(caseval, askFields) {
  ce = caseval; ask = askFields;
  document.addEventListener('cas:run', (e) => log('in', { v: cut(e.detail.expr, 300), r: cut(e.detail.result, 300), ...(e.detail.error ? { err: 1 } : {}) }));
  document.addEventListener('cas:graph', (e) => log('g', { v: cut(e.detail, 200) }));

  const tb = $('#view-task .toolbar');
  const btn = (label, fn) => { const b = el('button', { textContent: label }); b.onclick = fn; tb.append(b); return b; };
  const pick = () => {
    const list = mine();
    if (!list.length) return;
    ask('Meine Aufgaben', [['Aufgabe', list[0].title || list[0].id, list.map((t) => t.title || t.id)]]).then((v) => {
      if (!v) return;
      draft = list.find((t) => (t.title || t.id) === v[0]); renderEditor();
    });
  };
  btn('Neue Aufgabe', () => { draft = emptyTask(); storeDraft(); renderEditor(); });
  btn('Meine Aufgaben', pick);
  btn('Teilen (Link & QR)', shareDraft);
  btn('Importieren', importDialog);
  btn('Exportieren', exportDialog);
  btn('Selbst testen', async () => { await openTask(await pack({ ...draft, id: draft.id + '-t' + newId() })); });
  btn('Abgabe ansehen', async () => {
    const v = await ask('Abgabe ansehen', [['Abgabe-Code (bei mehreren Teilen alle hintereinander einfügen)', '']]);
    if (!v) return;
    try { renderReplay(await readSubmission(v[0])); } catch (e) { ask('Abgabe ansehen', [], 'Fehler: ' + e.message); }
  });
  btn('Aufgabe öffnen', async () => {
    const v = await ask('Aufgabe öffnen', [['Link oder Code der Aufgabe', '']]);
    if (!v) return;
    try { await openTask(v[0].replace(/^.*#a=/, '')); } catch (e) { ask('Aufgabe öffnen', [], 'Fehler: ' + e.message); }
  });
  draft = mine()[0] || emptyTask();
  renderEditor();

  // Link mit Aufgabe geöffnet?
  const m = /#a=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname);
    openTask(m[1]).catch((e) => ask('Aufgabe öffnen', [], 'Der Link ist beschädigt: ' + e.message));
  }
}
