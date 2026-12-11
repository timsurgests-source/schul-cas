// Schul-CAS – freier CAS-Rechner im Browser. GPL-3.0-or-later.
import Giac from './giac/giac.js';

const $ = (s) => document.querySelector(s);
const historyEl = $('#history');
const input = $('#input');
const statusEl = $('#status');

let caseval = null;
const modes = { decimal: false, complex: false, degree: false };

// ---------- Rechenkern ----------
function onGiacReady() {
  caseval = Giac.cwrap('caseval', 'string', ['string']);
  applyModes();
  statusEl.hidden = true;
  input.disabled = false;
  $('#btn-exe').disabled = false;
  input.focus();
}
if (Giac.calledRun) onGiacReady();
else Giac.onRuntimeInitialized = onGiacReady;

function applyModes() {
  if (!caseval) return;
  caseval(`angle_radian:=${modes.degree ? 0 : 1}`);
  caseval(`complex_mode:=${modes.complex ? 1 : 0}`);
}

function isError(s) {
  return /^(Error|Erreur|Syntax|.*error)/i.test(s) || s.includes('Error:');
}

function evaluate(expr) {
  // Giac würde "x=2" auf oberster Ebene als Zuweisung lesen; wie im ClassPad soll es eine Gleichung bleiben.
  if (/^\s*[A-Za-z_]\w*\s*=(?!=)/.test(expr)) expr = `[${expr}][0]`;
  let res;
  try {
    res = caseval(modes.decimal ? `evalf(${expr})` : expr);
  } catch (e) {
    return { text: 'Fehler: ' + e, error: true };
  }
  if (isError(res)) return { text: res, error: true };
  let tex = null;
  try {
    const t = caseval(`latex(quote(${res}))`);
    if (!isError(t)) tex = t.replace(/^"|"$/g, '');
  } catch (e) { /* Ausgabe dann als Text */ }
  return { text: res, tex };
}

// ---------- Verlauf ----------
function addEntry(expr, result) {
  const row = document.createElement('div');
  row.className = 'entry';
  const inp = document.createElement('div');
  inp.className = 'in';
  inp.textContent = expr;
  inp.title = 'Antippen, um die Eingabe zu übernehmen';
  inp.onclick = () => setInput(expr);
  const out = document.createElement('div');
  out.className = 'out' + (result.error ? ' error' : '');
  if (result.tex && window.katex) {
    try {
      katex.render(result.tex, out, { throwOnError: true, displayMode: false });
    } catch { out.textContent = result.text; }
  } else {
    out.textContent = result.text;
  }
  out.title = 'Antippen, um das Ergebnis einzufügen';
  if (!result.error) out.onclick = () => insert(result.text);
  row.append(inp, out);
  historyEl.append(row);
  historyEl.scrollTop = historyEl.scrollHeight;
}

function run() {
  const expr = input.value.trim();
  if (!expr || !caseval) return;
  addEntry(expr, evaluate(expr));
  input.value = '';
  input.focus();
}

// ---------- Eingabe ----------
function setInput(text) {
  input.value = text;
  input.focus();
  input.setSelectionRange(text.length, text.length);
}

// "|" markiert die Cursorposition nach dem Einfügen
function insert(text) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  let caret = text.indexOf('|');
  if (caret < 0) caret = text.length; else text = text.replace('|', '');
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  input.focus();
  input.setSelectionRange(start + caret, start + caret);
}

function backspace() {
  const s = input.selectionStart, e = input.selectionEnd;
  if (s !== e) input.value = input.value.slice(0, s) + input.value.slice(e);
  else if (s > 0) { input.value = input.value.slice(0, s - 1) + input.value.slice(s); input.setSelectionRange(s - 1, s - 1); return; }
  input.setSelectionRange(s, s);
}

function moveCursor(d) {
  const p = Math.max(0, Math.min(input.value.length, input.selectionStart + d));
  input.focus();
  input.setSelectionRange(p, p);
}

// ---------- Tastatur ----------
// [Beschriftung, Einfügetext oder Aktion, CSS-Klasse]
const PADS = {
  zahl: [
    ['x', 'x'], ['y', 'y'], ['(', '('], [')', ')'], [',', ','], ['⌫', backspace, 'fn'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['xⁿ', '^'], ['AC', () => (input.value = ''), 'fn'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['x²', '^2'], ['◀', () => moveCursor(-1), 'fn'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-'], ['√', 'sqrt(|)'], ['▶', () => moveCursor(1), 'fn'],
    ['0', '0'], ['.', '.'], ['EE', 'E'], ['+', '+'], ['=', '='], ['ans', 'ans()'],
  ],
  math: [
    ['sin', 'sin(|)'], ['cos', 'cos(|)'], ['tan', 'tan(|)'], ['π', 'pi'], ['e', 'e'], ['i', 'i'],
    ['sin⁻¹', 'asin(|)'], ['cos⁻¹', 'acos(|)'], ['tan⁻¹', 'atan(|)'], ['ln', 'ln(|)'], ['log', 'log10(|)'], ['eˣ', 'exp(|)'],
    ['ⁿ√', 'surd(|,n)'], ['|x|', 'abs(|)'], ['n!', '!'], ['nCr', 'comb(|,)'], ['nPr', 'perm(|,)'], ['∞', 'inf'],
    ['<', '<'], ['>', '>'], ['≤', '<='], ['≥', '>='], ['≠', '!='], [':=', ':='],
    ['{ }', '[|]'], ['Matrix', '[[|,],[,]]'], ['det', 'det(|)'], ['Inv', 'inv(|)'], ['ggT', 'gcd(|,)'], ['kgV', 'lcm(|,)'],
  ],
  cas: [
    ['solve', 'solve(|,x)'], ['factor', 'factor(|)'], ['expand', 'expand(|)'], ['simplify', 'simplify(|)'], ['approx', 'evalf(|)'], ['exakt', 'exact(|)'],
    ['d/dx', 'diff(|,x)'], ['∫dx', 'integrate(|,x)'], ['∫ₐᵇ', 'integrate(|,x,a,b)'], ['lim', 'limit(|,x,)'], ['Σ', 'sum(|,k,1,n)'], ['Π', 'product(|,k,1,n)'],
    ['f(x):=', 'f(x):='], ['f(', 'f(|)'], ['g(x):=', 'g(x):='], ['Extremst.', 'solve(diff(|,x)=0,x)'], ['Wendest.', 'solve(diff(|,x,2)=0,x)'], ['f\'\'', 'diff(|,x,2)'],
    ['LGS', 'linsolve([|],[x,y])'], ['Bruch', 'propfrac(|)'], ['Partial', 'partfrac(|)'], ['Nullst.', 'solve(|=0,x)'], ['Zähler', 'numer(|)'], ['Nenner', 'denom(|)'],
    ['NormCD', 'evalf(normal_cdf(|,σ,a,b))'], ['BinomPD', 'binomial(|,k,p)'], ['BinomCD', 'binomial_cdf(|,p,k)'], ['purge', 'purge(|)'], ['Vektor', '[|,,]'], ['Kreuz', 'cross(|,)'],
  ],
  abc: [
    ...'qwertzuiop'.split('').map((c) => [c, c]),
    ...'asdfghjkl'.split('').map((c) => [c, c]), ['_', '_'],
    ...'yxcvbnm'.split('').map((c) => [c, c]), ['"', '"'], ['␣', ' '], ['⌫', backspace, 'fn'],
  ],
};

for (const [name, keys] of Object.entries(PADS)) {
  const pad = document.querySelector(`[data-pad="${name}"]`);
  pad.style.setProperty('--cols', name === 'abc' ? 10 : 6);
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
    document.querySelectorAll('.pad').forEach((p) => (p.hidden = p.dataset.pad !== t.dataset.tab));
  })
);

// Systemtastatur (z. B. iPad) bei Bedarf statt der Bildschirmtasten
$('#btn-oskb').addEventListener('click', (e) => {
  const sys = input.inputMode === 'none';
  input.inputMode = sys ? 'text' : 'none';
  e.currentTarget.classList.toggle('active', sys);
  input.blur(); input.focus();
});

// ---------- Modi & Aktionen ----------
function toggleMode(btn, key, on, off) {
  btn.addEventListener('click', () => {
    modes[key] = !modes[key];
    btn.textContent = modes[key] ? on : off;
    btn.classList.toggle('active', modes[key]);
    applyModes();
  });
}
toggleMode($('#mode-num'), 'decimal', 'Dezimal', 'Exakt');
toggleMode($('#mode-complex'), 'complex', 'Komplex', 'Reell');
toggleMode($('#mode-angle'), 'degree', 'Grad', 'Rad');

$('#btn-exe').addEventListener('click', run);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); run(); }
});
$('#btn-clear').addEventListener('click', () => {
  historyEl.innerHTML = '';
  if (caseval) { caseval('restart'); applyModes(); }
});
$('#btn-help').addEventListener('click', () => $('#help').showModal());

// ---------- Offline-Betrieb ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e));
}
