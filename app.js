// Schul-CAS – freier CAS-Rechner im Browser. GPL-3.0-or-later.
import { startCas, cas, casMany, setModes, remember, cancel, on as onCas, isCancelled } from './cas.js';
import { asciiMath } from './util.js';
import { initGraph, redrawGraph } from './graph.js';
import { initStat, redrawStat } from './stat.js';
import { initGeo, redrawGeo } from './geo.js';
import { initTable, redrawTable } from './table.js';
import { initTask } from './task.js';

const $ = (s) => document.querySelector(s);
const historyEl = $('#history');
const input = $('#input');

let ready = false;
const modes = { decimal: false, complex: false, degree: false };
let editing = null; // Verlaufszeile, die gerade bearbeitet wird
let field = null; // Eingabefeld, in das die Bildschirmtastatur schreibt
let lastAns = null; // letztes Ergebnis (Giacs eigenes ans() zählt auch interne Hilfsaufrufe mit)

// ---------- Rechenkern ----------
// Giac läuft in einem Hintergrund-Thread (cas.js / cas-worker.js), damit die Oberfläche nie einfriert.
startCas().then(() => {
  ready = true;
  applyModes();
  $('#loading').hidden = true;
  input.disabled = false;
  input.focus();
  initGraph(cas, askFields);
  initStat();
  initGeo(cas);
  initTable(askFields);
  initTask(cas, askFields);
}).catch((e) => { $('#loading').textContent = 'Der Rechenkern konnte nicht gestartet werden: ' + (e.message || e); });

// Hinweis mit Abbrechen-Knopf, wenn eine Rechnung länger dauert
onCas('busy', (on) => { $('#busy').hidden = !on; });
onCas('restarted', () => redrawGraph());
$('#busy-cancel').addEventListener('click', () => { $('#busy').hidden = true; cancel(); });

function applyModes() {
  return setModes([`angle_radian:=${modes.degree ? 0 : 1}`, `complex_mode:=${modes.complex ? 1 : 0}`]);
}

const isError = (s) => /^(Error|Erreur|Syntax)/i.test(s) || s.includes('Error:');

async function toTex(res) {
  const t = await cas(`latex(quote(${res}))`);
  return isError(t) ? null : t.replace(/^"|"$/g, '');
}

// Häufige Tippfehler abfangen, bevor Giac sie still in "undef" oder "seq[]" verwandelt
function syntaxProblem(expr) {
  const plain = expr.replace(/"[^"]*"/g, '');
  const open = { '(': ')', '[': ']', '{': '}' }, stack = [];
  for (const ch of plain) {
    if (open[ch]) stack.push(open[ch]);
    else if (')]}'.includes(ch) && stack.pop() !== ch) return 'Klammerfehler: zu viele schließende Klammern';
  }
  if (stack.length) return `Klammerfehler: es fehlt ${stack.reverse().join(' ')}`;
  if (/[-+*/^=,<>]\s*$/.test(plain) && !/:=\s*$/.test(plain)) return 'Eingabe unvollständig: am Ende fehlt etwas';
  if (/:=\s*$/.test(plain)) return 'Eingabe unvollständig: nach := fehlt etwas';
  // Leere Stellen in Vorlagen, z. B. product(,k,1,n) – manche lassen Giac sonst endlos rechnen
  if (/\(\s*,|,\s*,|,\s*[)\]]|\[\s*,/.test(plain)) return 'Vorlage unvollständig: zwischen den Kommas fehlt noch etwas';
  if (/^\s*[*/^!=<>,]/.test(plain)) return 'Eingabe unvollständig: am Anfang fehlt etwas';
  return null;
}
const hasI = (s) => /(^|[^A-Za-z_\d])i(?![A-Za-z_\d(])/.test(s);

async function evaluate(expr, decimal = modes.decimal) {
  expr = asciiMath(expr);
  const bad = syntaxProblem(expr);
  if (bad) return { text: bad, error: true };
  // Giac würde "x=2" auf oberster Ebene als Zuweisung lesen; wie im ClassPad soll es eine Gleichung bleiben.
  if (/^\s*[A-Za-z_]\w*\s*=(?!=)/.test(expr)) expr = `[${expr}][0]`;
  if (lastAns !== null) expr = expr.replace(/\bans\(\)/g, `(${lastAns})`);
  const cmd = decimal ? `evalf(${expr})` : expr;
  const res = await cas(cmd);
  if (isCancelled(res)) return { text: 'Abgebrochen', error: true };
  if (isError(res)) return { text: res, error: true };
  if (res === 'seq[]' && !/seq|^\s*$/.test(expr)) return { text: 'Syntaxfehler: Eingabe bitte prüfen', error: true };
  if (!modes.complex && hasI(res) && !hasI(expr)) return { text: 'Nicht-reelles Ergebnis. Für komplexe Zahlen unten von „Reell“ auf „Cplx“ umschalten.', error: true };
  lastAns = res;
  if (/:=|\bassume\s*\(|\bpurge\s*\(|^\s*restart\s*$/.test(expr)) remember(expr); // nach Abbruch wiederherstellen
  return { text: res, tex: await toTex(res) };
}

// ---------- Verlauf ----------
function renderOut(out, result) {
  out.className = 'out' + (result.error ? ' error' : '');
  out.textContent = '';
  if (result.tex && window.katex) {
    try { katex.render(result.tex, out, { throwOnError: true }); return; } catch { /* Text */ }
  }
  out.textContent = result.text;
}

function addEntry(expr, result) {
  const row = document.createElement('div');
  row.className = 'entry';
  const inp = document.createElement('div');
  inp.className = 'in';
  const out = document.createElement('div');
  row.append(inp, out);
  row._out = out;
  setEntry(row, expr, result);
  inp.onclick = () => startEdit(row);
  out.onclick = () => { if (!row._result.error) insert(row._result.text); };
  historyEl.append(row);
  historyEl.scrollTop = historyEl.scrollHeight;
}

function setEntry(row, expr, result) {
  row._expr = expr;
  row._result = result;
  row._dec = modes.decimal;
  row._alt = null; // umgewandelte Darstellung (⇔)
  row.querySelector('.in').textContent = expr;
  renderOut(row._out, result);
}

function startEdit(row) {
  stopEdit();
  editing = row;
  row.classList.add('editing');
  $('#edit-flag').hidden = false;
  setInput(row._expr);
}

function stopEdit() {
  if (editing) editing.classList.remove('editing');
  editing = null;
  $('#edit-flag').hidden = true;
}

// Eingaben werden der Reihe nach gerechnet (EXE während einer laufenden Rechnung reiht sich ein)
let queue = Promise.resolve();
function run() {
  const expr = input.value.trim();
  if (!expr || !ready) return;
  const row = editing;
  input.value = '';
  queue = queue.then(() => runOne(expr, row));
  return queue;
}
async function runOne(expr, row) {
  let result;
  try { result = await evaluate(expr); } catch (e) { result = { text: 'Fehler: ' + e, error: true }; }
  if (row && editing === row) { setEntry(row, expr, result); stopEdit(); }
  else if (row) setEntry(row, expr, result);
  else addEntry(expr, result);
  document.dispatchEvent(new CustomEvent('cas:run', { detail: { expr, result: result.text, error: !!result.error } }));
  input.focus();
}
// ⇔: letztes Ergebnis zwischen exakt und dezimal umschalten
async function convertLast() {
  const row = historyEl.lastElementChild;
  if (!row || row._result.error || !ready) return;
  if (!row._alt) {
    // Eingabe im jeweils anderen Modus neu rechnen (exact() einer Dezimalzahl liefert sonst krumme Brüche)
    const keep = lastAns;
    const alt = await evaluate(row._expr, !row._dec);
    lastAns = keep;
    row._alt = alt.error ? row._result : alt;
    row._showAlt = false;
  }
  row._showAlt = !row._showAlt;
  renderOut(row._out, row._showAlt ? row._alt : row._result);
}

// ---------- Eingabe ----------
function setInput(text) {
  field = input;
  input.value = text;
  input.focus();
  input.setSelectionRange(text.length, text.length);
}

// Die Tastatur schreibt in das zuletzt benutzte Feld (Main-Eingabe oder z. B. y1= im Grafik-Modul)
document.addEventListener('focusin', (e) => {
  if (!e.target.classList?.contains('kbd')) return;
  field?.classList.remove('kb-target');
  field = e.target;
  field.classList.add('kb-target'); // sichtbar machen, wohin die Bildschirmtastatur schreibt
});
const tgt = () => (field && document.contains(field) && field.offsetParent !== null ? field : input);

// "|" markiert die Cursorposition nach dem Einfügen
function insert(text) {
  const f = tgt();
  const start = f.selectionStart ?? f.value.length;
  const end = f.selectionEnd ?? start;
  let caret = text.indexOf('|');
  if (caret < 0) caret = text.length; else text = text.replace('|', '');
  f.value = f.value.slice(0, start) + text + f.value.slice(end);
  f.focus();
  f.setSelectionRange(start + caret, start + caret);
  changed(f);
}
const changed = (f) => { if (f !== input) f.dispatchEvent(new Event('input')); };

function backspace() {
  const f = tgt();
  const s = f.selectionStart, e = f.selectionEnd;
  if (s !== e) { f.value = f.value.slice(0, s) + f.value.slice(e); f.setSelectionRange(s, s); }
  else if (s > 0) { f.value = f.value.slice(0, s - 1) + f.value.slice(s); f.setSelectionRange(s - 1, s - 1); }
  changed(f);
}

function moveCursor(d) {
  const f = tgt();
  const p = Math.max(0, Math.min(f.value.length, f.selectionStart + d));
  f.focus();
  f.setSelectionRange(p, p);
}

function clearInput() { const f = tgt(); f.value = ''; if (f === input) stopEdit(); changed(f); }

// EXE: in Main rechnen, sonst dem Feld Bescheid geben (z. B. Graph neu zeichnen)
function exe() {
  const f = tgt();
  if (f === input) run(); else f.dispatchEvent(new Event('exe'));
}

// ---------- Befehle für Aktion / Interaktiv / Werkzeugleiste ----------
// args: [Beschriftung, Vorgabe, optional?]
const V = ['Variable', 'x'];
const COMMANDS = {
  'Umformungen': [
    { label: 'simplify – vereinfachen', cmd: 'simplify' },
    { label: 'expand – ausmultiplizieren', cmd: 'expand' },
    { label: 'factor – faktorisieren', cmd: 'factor' },
    { label: 'propFrac – echter Bruch', cmd: 'propfrac' },
    { label: 'partfrac – Partialbrüche', cmd: 'partfrac' },
    { label: 'Zähler', cmd: 'numer' },
    { label: 'Nenner', cmd: 'denom' },
    { label: 'approx – dezimal', cmd: 'evalf' },
    { label: 'exact – exakt', cmd: 'exact' },
  ],
  'Analysis': [
    { label: 'diff – ableiten', cmd: 'diff', args: [V, ['Ordnung', '1']] },
    { label: '∫ – integrieren', cmd: 'integrate', args: [V, ['untere Grenze', '', true], ['obere Grenze', '', true]] },
    { label: 'lim – Grenzwert', cmd: 'limit', args: [V, ['gegen', 'inf']] },
    { label: 'Σ – Summe', cmd: 'sum', args: [['Laufvariable', 'k'], ['von', '1'], ['bis', 'n']] },
    { label: 'Π – Produkt', cmd: 'product', args: [['Laufvariable', 'k'], ['von', '1'], ['bis', 'n']] },
    { label: '∫ uneigentlich (bis ∞)', cmd: 'integrate', args: [V, ['untere Grenze', '0'], ['obere Grenze', 'inf']] },
    { label: 'Fläche zwischen zwei Graphen', args: [['zweite Funktion g(x)', ''], ['von', ''], ['bis', '']],
      build: (f, [g, a, b]) => `integrate(abs((${f})-(${g})),x,${a},${b})` },
    { label: 'Rotationsvolumen um die x-Achse', args: [['von', ''], ['bis', '']],
      build: (f, [a, b]) => `pi*integrate((${f})^2,x,${a},${b})` },
    { label: 'Tangente an der Stelle', args: [['Stelle x₀', '']],
      build: (f, [a]) => `simplify(subst(diff(${f},x),x=${a})*(x-(${a}))+subst(${f},x=${a}))` },
    { label: 'Normale an der Stelle', args: [['Stelle x₀', '']],
      build: (f, [a]) => `simplify(-1/subst(diff(${f},x),x=${a})*(x-(${a}))+subst(${f},x=${a}))` },
    { label: 'taylor – Taylorpolynom', cmd: 'taylor', args: [['Variable = Stelle', 'x=0'], ['Ordnung', '3']], tail: 'polynom' },
    { label: 'fMin – Minimalstelle', cmd: 'fMin', args: [V] },
    { label: 'fMax – Maximalstelle', cmd: 'fMax', args: [V] },
  ],
  'Gleichungen': [
    { label: 'solve – lösen', cmd: 'solve', args: [V] },
    { label: 'Nullstellen', cmd: 'zeros', args: [V] },
    { label: 'fsolve – numerisch lösen', cmd: 'fsolve', args: [V] },
    { label: 'csolve – komplex lösen', cmd: 'csolve', args: [V] },
    { label: 'LGS lösen (Liste von Gleichungen)', cmd: 'linsolve', args: [['Variablen', '[x,y]']] },
    { label: 'Bedingung annehmen (z. B. a>0)', cmd: 'assume' },
  ],
  'Matrix / Vektor': [
    { label: 'det – Determinante', cmd: 'det' },
    { label: 'inv – Inverse', cmd: 'inv' },
    { label: 'trn – transponieren', cmd: 'tran' },
    { label: 'rref – Stufenform', cmd: 'rref' },
    { label: 'Eigenwerte', cmd: 'eigenvals' },
    { label: 'Skalarprodukt', cmd: 'dot', args: [['zweiter Vektor', '']] },
    { label: 'Kreuzprodukt', cmd: 'cross', args: [['zweiter Vektor', '']] },
    { label: 'Betrag / Norm', cmd: 'l2norm' },
  ],
  'Statistik / W-keit': [
    { label: 'Mittelwert (Liste)', cmd: 'mean' },
    { label: 'Median (Liste)', cmd: 'median' },
    { label: 'Standardabweichung (Liste)', cmd: 'stddev' },
    { label: 'Binomial P(X=k): n', cmd: 'binomial', args: [['k', ''], ['p', '']] },
    { label: 'Binomial P(X≤k): n', cmd: 'binomial_cdf', args: [['p', ''], ['k', '']] },
    { label: 'Normalvert. P(a≤X≤b): μ', cmd: 'normal_cdf', args: [['σ', '1'], ['a', ''], ['b', '']], wrap: 'evalf' },
  ],
  'Zahlen': [
    { label: 'Primfaktoren', cmd: 'ifactor' },
    { label: 'ggT', cmd: 'gcd', args: [['zweite Zahl', '']] },
    { label: 'kgV', cmd: 'lcm', args: [['zweite Zahl', '']] },
    { label: 'Rest (mod)', cmd: 'irem', args: [['Teiler', '']] },
    { label: 'runden', cmd: 'round', args: [['Nachkommastellen', '2']] },
  ],
};

function buildCall(c, expr, values) {
  if (c.build) return c.build(expr, values);
  let a = [expr, ...values];
  while (a.length > 1 && a[a.length - 1] === '' && c.args[a.length - 2]?.[2]) a.pop(); // optionale leere Angaben weglassen
  if (c.tail) a.push(c.tail);
  const call = `${c.cmd}(${a.join(',')})`;
  return c.wrap ? `${c.wrap}(${call})` : call;
}

// Aktion: Vorlage einfügen
function actionInsert(c) {
  if (c.build) return interactive(c); // zusammengesetzte Befehle direkt per Dialog
  const defs = (c.args || []).filter((x) => !x[2]).map((x) => x[1]).concat(c.tail ? [c.tail] : []);
  insert(c.wrap ? `${c.wrap}(${c.cmd}(|${defs.map((d) => ',' + d).join('')}))` : `${c.cmd}(|${defs.map((d) => ',' + d).join('')})`);
}

// Interaktiv: auf Eingabe/Markierung bzw. letztes Ergebnis anwenden
async function interactive(c) {
  const s = input.selectionStart, e = input.selectionEnd;
  const hasSel = s !== e;
  const expr = (hasSel ? input.value.slice(s, e) : input.value).trim() || 'ans()';
  let values = [];
  if (c.args?.length) {
    values = await askParams(c, expr);
    if (!values) return;
  }
  const call = buildCall(c, expr, values);
  if (hasSel) {
    input.value = input.value.slice(0, s) + call + input.value.slice(e);
    input.setSelectionRange(s + call.length, s + call.length);
  } else {
    input.value = call;
    run();
  }
}

function askParams(c, expr) {
  return askFields(c.label, c.args.map(([lab, def, opt]) => [lab + (opt ? ' (optional)' : ''), def]), 'Ausdruck: ' + expr);
}

// Allgemeiner Eingabedialog. fields: [Beschriftung, Vorgabe, Auswahlliste?]
function askFields(title, fields, note) {
  return new Promise((resolve) => {
    const dlg = $('#param-dialog');
    $('#param-title').textContent = title;
    const box = $('#param-fields');
    box.innerHTML = '';
    if (note) {
      const p = document.createElement('p');
      p.className = 'small';
      p.textContent = note;
      box.append(p);
    }
    const els = fields.map(([lab, def, options]) => {
      const l = document.createElement('label');
      l.textContent = lab;
      let f;
      if (Array.isArray(options)) {
        f = document.createElement('select');
        for (const o of options) f.append(new Option(o, o, false, o === def));
      } else {
        f = document.createElement('input');
        f.value = def;
        f.autocapitalize = 'off';
        f.spellcheck = false;
      }
      l.append(f);
      box.append(l);
      return f;
    });
    dlg.onclose = () => resolve(dlg.returnValue === 'ok' ? els.map((f) => String(f.value).trim()) : null);
    dlg.returnValue = '';
    dlg.showModal();
    els[0]?.focus();
  });
}

function buildMenu(name, onPick) {
  const dd = document.querySelector(`[data-menu="${name}"] .dropdown`);
  for (const [group, cmds] of Object.entries(COMMANDS)) {
    const sub = document.createElement('div');
    sub.className = 'group';
    const h = document.createElement('button');
    h.className = 'grouphead';
    h.textContent = group;
    const list = document.createElement('div');
    list.className = 'items';
    for (const c of cmds) {
      const b = document.createElement('button');
      b.textContent = c.label;
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.onclick = () => { closeMenus(); onPick(c); };
      list.append(b);
    }
    h.addEventListener('pointerdown', (e) => e.preventDefault());
    h.onclick = () => sub.classList.toggle('open');
    sub.append(h, list);
    dd.append(sub);
  }
}
buildMenu('action', actionInsert);
buildMenu('interactive', interactive);

// Bearbeiten-Menü
const EDIT = [
  ['Eingabe löschen', clearInput],
  ['Letzte Zeile entfernen', () => { historyEl.lastElementChild?.remove(); stopEdit(); }],
  ['Alles löschen (neu beginnen)', () => {
    historyEl.innerHTML = ''; stopEdit(); lastAns = null;
    if (ready) { cas('restart'); remember('restart'); applyModes(); }
  }],
  ['Variablen anzeigen', () => { input.value = 'VARS'; run(); }],
  ['Ansicht: Modern / Taschenrechner', () => setSkin(document.body.dataset.skin === 'calc' ? '' : 'calc')],
];

// Zweite Optik im Stil eines Taschenrechners (nur Aussehen, gleiche Bedienung)
function setSkin(skin) {
  document.body.dataset.skin = skin;
  try { localStorage.setItem('schulcas-skin', skin); } catch { /* egal */ }
  redrawGraph(); redrawGeo();
}
try { document.body.dataset.skin = localStorage.getItem('schulcas-skin') || ''; } catch { /* egal */ }
$('#btn-skin').addEventListener('click', () => setSkin(document.body.dataset.skin === 'calc' ? '' : 'calc'));
for (const [label, fn] of EDIT) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { closeMenus(); fn(); };
  document.querySelector('[data-menu="edit"] .dropdown').append(b);
}

function closeMenus() { document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open')); }
document.querySelectorAll('.menu .menubtn').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  btn.onclick = (e) => {
    const m = btn.parentElement, was = m.classList.contains('open');
    closeMenus();
    if (!was) m.classList.add('open');
    e.stopPropagation();
  };
});
document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) closeMenus(); });

// Werkzeugleiste: wie Interaktiv
const findCmd = (name) => Object.values(COMMANDS).flat().find((c) => c.cmd === name && !c.build);
document.querySelectorAll('.toolbar [data-tool]').forEach((b) => {
  b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.onclick = () => interactive(findCmd(b.dataset.tool));
});
$('#tb-convert').addEventListener('pointerdown', (e) => e.preventDefault());
$('#tb-convert').onclick = () => { queue = queue.then(convertLast); };

// ---------- Tastatur ----------
// [Beschriftung, Einfügetext oder Aktion, CSS-Klasse]
const PADS = {
  math1: [
    ['x', 'x'], ['y', 'y'], ['z', 'z'], ['t', 't'], ['π', 'pi'], ['e', 'e'],
    ['x²', '^2'], ['xⁿ', '^'], ['√', 'sqrt(|)'], ['ⁿ√', 'surd(|,)'], ['a/b', '(|)/()'], ['x⁻¹', '^(-1)'],
    ['eˣ', 'exp(|)'], ['ln', 'ln(|)'], ['log', 'log10(|)'], ['logₐb', 'logb(|,)'], ['|x|', 'abs(|)'], ['i', 'i'],
    ['<', '<'], ['>', '>'], ['≤', '<='], ['≥', '>='], ['=', '='], [':=', ':='],
    ['{', '['], ['}', ']'], ['∞', 'inf'], ['ans', 'ans()'], ['◀', () => moveCursor(-1), 'fn'], ['▶', () => moveCursor(1), 'fn'],
  ],
  math2: [
    ['d/dx', 'diff(|,x)'], ['d²/dx²', 'diff(|,x,2)'], ['∫', 'integrate(|,x)'], ['∫ₐᵇ', 'integrate(|,x,,)'], ['lim', 'limit(|,x,)'], ['Σ', 'sum(|,k,1,n)'],
    ['Π', 'product(|,k,1,n)'], ['n!', '!'], ['nCr', 'comb(|,)'], ['nPr', 'perm(|,)'], ['f(x)', 'f(x)'], ['f(x):=', 'f(x):='],
    ['g(x):=', 'g(x):='], ['[2×2]', '[[|,],[,]]'], ['[3×3]', '[[|,,],[,,],[,,]]'], ['Vektor', '[|,,]'], ['det', 'det(|)'], ['Inv', 'inv(|)'],
    ['solve', 'solve(|,x)'], ['factor', 'factor(|)'], ['expand', 'expand(|)'], ['simplify', 'simplify(|)'], ['approx', 'evalf(|)'], ['exact', 'exact(|)'],
    ['∫ₐ^∞', 'integrate(|,x,,inf)'], ['V_rot', 'pi*integrate((|)^2,x,,)'], ['assume', 'assume(|)'], ['purge', 'purge(|)'], ['◀', () => moveCursor(-1), 'fn'], ['▶', () => moveCursor(1), 'fn'],
  ],
  math3: [
    ['Binom=', 'binomial(|,k,p)'], ['Binom≤', 'binomial_cdf(|,p,k)'], ['Normal', 'evalf(normal_cdf(|,σ,a,b))'], ['mean', 'mean(|)'], ['median', 'median(|)'], ['σ', 'stddev(|)'],
    ['Primf.', 'ifactor(|)'], ['round', 'round(|,2)'], ['floor', 'floor(|)'], ['ceil', 'ceil(|)'], ['rand', 'rand(|)'], ['sign', 'sign(|)'],
    ['Nullst.', 'zeros(|,x)'], ['fMin', 'fMin(|,x)'], ['fMax', 'fMax(|,x)'], ['taylor', 'taylor(|,x=0,3,polynom)'], ['LGS', 'linsolve([|],[x,y])'], ['Kreuz', 'cross(|,)'],
    ['a', 'a'], ['b', 'b'], ['c', 'c'], ['k', 'k'], ['n', 'n'], ['p', 'p'],
    ['ggT', 'gcd(|,)'], ['kgV', 'lcm(|,)'], ['mod', 'irem(|,)'], ['!=', '!='], ['◀', () => moveCursor(-1), 'fn'], ['▶', () => moveCursor(1), 'fn'],
  ],
  trig: [
    ['sin', 'sin(|)'], ['cos', 'cos(|)'], ['tan', 'tan(|)'], ['sin⁻¹', 'asin(|)'], ['cos⁻¹', 'acos(|)'], ['tan⁻¹', 'atan(|)'],
    ['sinh', 'sinh(|)'], ['cosh', 'cosh(|)'], ['tanh', 'tanh(|)'], ['sinh⁻¹', 'asinh(|)'], ['cosh⁻¹', 'acosh(|)'], ['tanh⁻¹', 'atanh(|)'],
    ['π', 'pi'], ['θ', 'θ'], ['°→rad', '*pi/180'], ['rad→°', '*180/pi'], ['tExpand', 'texpand(|)'], ['tCollect', 'tcollect(|)'],
    ['x', 'x'], ['t', 't'], ['^2', '^2'], ['√', 'sqrt(|)'], ['◀', () => moveCursor(-1), 'fn'], ['▶', () => moveCursor(1), 'fn'],
  ],
  abc: [
    ...'qwertzuiop'.split('').map((c) => [c, c]),
    ...'asdfghjkl'.split('').map((c) => [c, c]), ['_', '_'],
    ...'yxcvbnm'.split('').map((c) => [c, c]), ['"', '"'], ['␣', ' '], [':=', ':='],
  ],
  num: [
    ['(', '('], [')', ')'], [',', ','], ['⌫', backspace, 'fn'], ['AC', clearInput, 'fn'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*'], ['÷', '/'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['+', '+'], ['−', '-'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['^', '^'], ['x', 'x'],
    ['0', '0'], ['.', '.'], ['EE', 'E'], ['ans', 'ans()'], ['EXE', exe, 'exe'],
  ],
};

for (const [name, keys] of Object.entries(PADS)) {
  const pad = document.querySelector(`[data-pad="${name}"]`);
  pad.style.setProperty('--cols', name === 'abc' ? 10 : name === 'num' ? 5 : 6);
  for (const [label, action, cls] of keys) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // Fokus im Eingabefeld behalten
    b.addEventListener('click', () => (typeof action === 'function' ? action() : insert(action)));
    pad.append(b);
  }
}

document.querySelectorAll('.tabs [data-tab]').forEach((t) =>
  t.addEventListener('click', () => {
    document.querySelectorAll('.tabs [data-tab]').forEach((x) => x.classList.toggle('active', x === t));
    $('#keyboard').classList.toggle('num', t.dataset.tab === 'num');
    if (t.dataset.tab !== 'num') document.querySelectorAll('.left .pad').forEach((p) => (p.hidden = p.dataset.pad !== t.dataset.tab));
  })
);

// Systemtastatur (z. B. iPad) bei Bedarf statt der Bildschirmtasten
$('#btn-oskb').addEventListener('click', (e) => {
  const sys = document.body.dataset.kbd !== 'sys';
  document.body.dataset.kbd = sys ? 'sys' : '';
  document.querySelectorAll('input.kbd').forEach((f) => (f.inputMode = sys ? 'text' : 'none'));
  e.currentTarget.classList.toggle('active', sys);
  const f = tgt(); f.blur(); f.focus();
});

// Bildschirmtastatur ein-/ausblenden
$('#btn-kbd').addEventListener('click', (e) => {
  const kb = $('#keyboard');
  kb.hidden = !kb.hidden;
  e.currentTarget.classList.toggle('active', !kb.hidden);
  redrawGraph(); redrawStat(); redrawGeo(); redrawTable();
});

// ---------- Module (Main, Grafik) ----------
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== 'view-' + b.dataset.view));
  document.body.dataset.view = b.dataset.view;
  closeMenus();
  if (b.dataset.view === 'graph') redrawGraph();
  if (b.dataset.view === 'stat') redrawStat();
  if (b.dataset.view === 'geo') redrawGeo();
  if (b.dataset.view === 'table') redrawTable();
}));

// ---------- Modi (Statusleiste) ----------
function toggleMode(btn, key, on, off) {
  btn.addEventListener('click', () => {
    modes[key] = !modes[key];
    btn.textContent = modes[key] ? on : off;
    applyModes();
    redrawGraph();
  });
}
toggleMode($('#mode-num'), 'decimal', 'Dezimal', 'Standard');
toggleMode($('#mode-complex'), 'complex', 'Cplx', 'Reell');
toggleMode($('#mode-angle'), 'degree', 'Grad', 'Rad');

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); run(); }
  if (e.key === 'Escape') clearInput();
});
$('#btn-help').addEventListener('click', () => $('#help').showModal());

// ---------- Offline-Betrieb ----------
try {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e));
} catch (e) { console.warn('Service Worker nicht verfügbar:', e); }
