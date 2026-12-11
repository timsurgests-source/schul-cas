// Tabellenkalkulation für Daten und Simulationen. GPL-3.0-or-later.

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const STORE = 'schulcas-table-v1';
const COLS = 'ABCDEFGHIJKL'.split('');
const ROWS = 200;

const st = { cells: {}, sel: 'A1', chart: null };
function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* egal */ } }
function load() { try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) Object.assign(st, s); } catch { /* egal */ } }

// ---------- Formeln ----------
const flat = (a) => a.flat(Infinity);
const nums = (a) => flat(a).filter((v) => typeof v === 'number' && Number.isFinite(v));
const mean = (...a) => { const n = nums(a); return n.length ? n.reduce((s, v) => s + v, 0) / n.length : NaN; };
const variance = (n, sample) => { const m = mean(n); return n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - (sample ? 1 : 0)); };
const FN = {
  SUMME: (...a) => nums(a).reduce((s, v) => s + v, 0),
  MITTELWERT: mean,
  ANZAHL: (...a) => nums(a).length,
  MIN: (...a) => Math.min(...nums(a)),
  MAX: (...a) => Math.max(...nums(a)),
  MEDIAN: (...a) => { const s = nums(a).sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  STABW: (...a) => Math.sqrt(variance(nums(a), true)), // Stichprobe (n−1)
  STABWN: (...a) => Math.sqrt(variance(nums(a), false)), // Grundgesamtheit (n)
  VARIANZ: (...a) => variance(nums(a), true),
  ZUFALLSZAHL: () => Math.random(),
  ZUFALLSBEREICH: (a, b) => Math.floor(a + Math.random() * (Math.floor(b) - Math.ceil(a) + 1)),
  ZÄHLENWENN: (r, v) => flat([r]).filter((x) => x === v).length,
  WENN: (c, a, b = 0) => (c ? a : b),
  ABS: Math.abs, WURZEL: Math.sqrt, LN: Math.log, EXP: Math.exp, SIN: Math.sin, COS: Math.cos, TAN: Math.tan,
  RUNDEN: (x, n = 0) => Math.round(x * 10 ** n) / 10 ** n,
  GANZZAHL: Math.floor,
  PI: () => Math.PI,
  KOMBINATIONEN: (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); },
};
// englische Namen als Alias
Object.assign(FN, { SUM: FN.SUMME, AVERAGE: FN.MITTELWERT, MEAN: FN.MITTELWERT, COUNT: FN.ANZAHL, STDEV: FN.STABW, RAND: FN.ZUFALLSZAHL,
  RANDBETWEEN: FN.ZUFALLSBEREICH, COUNTIF: FN.ZÄHLENWENN, IF: FN.WENN, SQRT: FN.WURZEL, ROUND: FN.RUNDEN, INT: FN.GANZZAHL, COMBIN: FN.KOMBINATIONEN });

const REF = /^\$?([A-L])\$?(\d{1,3})$/;
const TOKEN = /\s*(\$?[A-L]\$?\d{1,3}(?::\$?[A-L]\$?\d{1,3})?(?![\wÄÖÜäöü(])|[A-Za-zÄÖÜäöü]+(?=\s*\()|\d+(?:\.\d+)?(?:E[-+]?\d+)?|"[^"]*"|<=|>=|<>|[-+*/^()<>=;,&])/giy;

// Formel in einen sicheren JS-Ausdruck übersetzen (nur erlaubte Bausteine)
function compile(src) {
  let js = '', m, pos = 0;
  TOKEN.lastIndex = 0;
  while (pos < src.length && (m = TOKEN.exec(src))) {
    pos = TOKEN.lastIndex;
    const t = m[1];
    if (/^\$?[A-L]\$?\d/i.test(t) && !/\($/.test(t)) {
      const [a, b] = t.toUpperCase().replace(/\$/g, '').split(':');
      js += b ? `R("${a}","${b}")` : `C("${a}")`;
    } else if (/^[A-Za-zÄÖÜäöü]+$/.test(t)) {
      const f = t.toUpperCase();
      if (!FN[f]) throw new Error(`unbekannte Funktion ${t}`);
      js += `F.${f}`;
    } else if (/^\d/.test(t)) js += t; // in Formeln: Dezimalpunkt, Komma/Semikolon trennt Argumente
    else if (t[0] === '"') js += JSON.stringify(t.slice(1, -1));
    else js += { '^': '**', '=': '===', '<>': '!==', ';': ',', '&': '+' }[t] ?? t;
  }
  if (src.slice(pos).trim()) throw new Error(`nicht lesbar: ${src.slice(pos).trim()}`);
  return new Function('C', 'R', 'F', `return (${js});`);
}

let cache = {}, computing = new Set();
function value(ref) {
  if (ref in cache) return cache[ref];
  const raw = st.cells[ref];
  let v;
  if (raw === undefined || raw === '') v = '';
  else if (raw[0] === '=') {
    if (computing.has(ref)) return '#ZIRKEL';
    computing.add(ref);
    try {
      const C = (r) => { const x = value(r); if (typeof x === 'string' && x[0] === '#') throw new Error(x); return x; };
      v = compile(raw.slice(1))(C, range, FN);
      if (typeof v === 'boolean') v = v ? 1 : 0;
      if (typeof v === 'number' && !Number.isFinite(v)) v = '#ZAHL';
    } catch (e) { v = String(e.message).startsWith('#') ? e.message : '#FEHLER'; }
    computing.delete(ref);
  } else {
    const n = Number(raw.trim().replace(',', '.'));
    v = raw.trim() !== '' && Number.isFinite(n) ? n : raw;
  }
  return (cache[ref] = v);
}
function range(a, b) {
  const [, c1, r1] = REF.exec(a), [, c2, r2] = REF.exec(b);
  const out = [];
  for (let r = Math.min(+r1, +r2); r <= Math.max(+r1, +r2); r++)
    for (let c = Math.min(COLS.indexOf(c1), COLS.indexOf(c2)); c <= Math.max(COLS.indexOf(c1), COLS.indexOf(c2)); c++) out.push(value(COLS[c] + r));
  return out;
}

// Relative Bezüge beim Ausfüllen verschieben ($ = fest)
function shift(formula, dr, dc) {
  return formula.replace(/(\$?)([A-L])(\$?)(\d{1,3})(?![\w(])/g, (all, fc, c, fr, r) => {
    const nc = fc ? c : COLS[COLS.indexOf(c) + dc] ?? c;
    const nr = fr ? r : String(+r + dr);
    return fc + nc + fr + nr;
  });
}

// ---------- Oberfläche ----------
let grid, bar, nameBox;
const fmt = (v) => (typeof v === 'number' ? String(+v.toPrecision(10)) : String(v));

function renderGrid() {
  cache = {};
  const tbody = el('tbody');
  let lastUsed = 20;
  for (const k of Object.keys(st.cells)) lastUsed = Math.max(lastUsed, +REF.exec(k)?.[2] || 0);
  const rows = Math.min(ROWS, lastUsed + 20);
  for (let r = 1; r <= rows; r++) {
    const tr = el('tr', {}, el('th', { textContent: r }));
    for (const c of COLS) {
      const ref = c + r, v = value(ref);
      const td = el('td', { textContent: fmt(v) });
      if (typeof v === 'number') td.className = 'num';
      if (String(v).startsWith('#')) td.className = 'err';
      if (ref === st.sel) td.classList.add('sel');
      td.dataset.ref = ref;
      tr.append(td);
    }
    tbody.append(tr);
  }
  grid.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, el('th'), ...COLS.map((c) => el('th', { textContent: c })))), tbody));
  drawChart();
}

function select(ref, focus = true) {
  st.sel = ref;
  grid.querySelectorAll('td.sel').forEach((t) => t.classList.remove('sel'));
  grid.querySelector(`td[data-ref="${ref}"]`)?.classList.add('sel');
  nameBox.textContent = ref;
  bar.value = st.cells[ref] ?? '';
  if (focus) bar.focus();
}

function commit(move = true) {
  const v = bar.value;
  if (v === '') delete st.cells[st.sel]; else st.cells[st.sel] = v;
  save();
  const [, c, r] = REF.exec(st.sel);
  if (move && +r < ROWS) st.sel = c + (+r + 1);
  renderGrid();
  select(st.sel);
}

// ---------- Diagramm ----------
let chartCanvas;
function drawChart() {
  const box = $('#t-chart');
  if (!st.chart) { box.hidden = true; return; }
  box.hidden = false;
  const ctx = chartCanvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1, W = chartCanvas.clientWidth, H = chartCanvas.clientHeight;
  if (!W || !H) return;
  chartCanvas.width = W * dpr; chartCanvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  let xs, ys;
  try {
    const rg = (t) => { const [a, b] = t.toUpperCase().replace(/\$/g, '').split(':'); return b ? range(a, b) : [value(a)]; };
    ys = rg(st.chart.y);
    xs = st.chart.x ? rg(st.chart.x) : ys.map((_, i) => i + 1);
  } catch { ctx.fillStyle = '#b00020'; ctx.fillText('Bereich nicht lesbar', 10, 20); return; }
  const pts = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => typeof y === 'number' && (typeof x === 'number' || st.chart.type === 'Säulen'));
  if (!pts.length) return;
  const L = 46, R = 12, T = 26, B = 30;
  const bars = st.chart.type === 'Säulen';
  const xv = bars ? pts.map((_, i) => i) : pts.map((p) => p[0]);
  const x0 = Math.min(...xv) - (bars ? 0.6 : 0), x1 = Math.max(...xv) + (bars ? 0.6 : 0);
  const y0 = Math.min(0, ...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1])) * 1.1 || 1;
  const X = (x) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (y) => H - B - ((y - y0) / (y1 - y0 || 1)) * (H - T - B);
  ctx.font = '12px -apple-system, sans-serif'; ctx.strokeStyle = '#e6ebf2'; ctx.fillStyle = '#444'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  const step = (() => { const raw = (y1 - y0) / 5, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw); })();
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(W - R, Y(y)); ctx.stroke(); ctx.fillText(+y.toPrecision(4) + '', L - 4, Y(y)); }
  ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(W - R, Y(0)); ctx.stroke();
  ctx.fillStyle = '#7f9cc4'; ctx.strokeStyle = '#1f5fbf'; ctx.lineWidth = 2;
  if (bars) {
    const bw = (W - L - R) / (x1 - x0) * 0.8;
    pts.forEach((p, i) => ctx.fillRect(X(i) - bw / 2, Y(p[1]), bw, Y(0) - Y(p[1])));
    ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const every = Math.ceil(pts.length / ((W - L - R) / 36));
    pts.forEach((p, i) => { if (i % every === 0) ctx.fillText(fmt(p[0]), X(i), H - B + 4); });
  } else {
    if (st.chart.type === 'Linie') { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.stroke(); }
    ctx.fillStyle = '#1f5fbf';
    for (const p of pts) { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 3.5, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const s2 = (() => { const raw = (x1 - x0) / 6, p = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) || 1; })();
    for (let x = Math.ceil(x0 / s2) * s2; x <= x1; x += s2) ctx.fillText(+x.toPrecision(4) + '', X(x), H - B + 4);
  }
  ctx.fillStyle = '#222'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '13px -apple-system, sans-serif';
  ctx.fillText(`${st.chart.type}: ${st.chart.x ? st.chart.x + ' → ' : ''}${st.chart.y}`, L, 6);
}

export function initTable(askFields) {
  load();
  grid = $('#t-grid'); bar = $('#t-input'); nameBox = $('#t-name'); chartCanvas = $('#t-canvas');
  grid.addEventListener('click', (e) => { const td = e.target.closest('td[data-ref]'); if (td) select(td.dataset.ref); });
  bar.addEventListener('exe', () => commit());
  bar.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  new ResizeObserver(() => drawChart()).observe(chartCanvas);

  const tb = $('#view-table .toolbar');
  const btn = (label, fn, title = '') => { const b = el('button', { textContent: label, title }); b.addEventListener('pointerdown', (e) => e.preventDefault()); b.onclick = fn; tb.append(b); };
  btn('Neu berechnen', () => renderGrid(), 'Zufallszahlen neu ziehen');
  btn('Ausfüllen ↓', async () => {
    const [, c, r] = REF.exec(st.sel);
    const raw = st.cells[st.sel];
    if (raw === undefined) return;
    const v = await askFields(`${st.sel} nach unten ausfüllen`, [['bis Zeile', String(+r + 9)]], 'Bezüge wie A1 verschieben sich mit, $A$1 bleibt fest. Eine Zahl wird hochgezählt, wenn darüber eine Zahl mit festem Abstand steht.');
    if (!v) return;
    const to = Math.min(ROWS, Math.round(+v[0]));
    const above = st.cells[c + (+r - 1)];
    const stepNum = raw[0] !== '=' && Number.isFinite(+raw) && above !== undefined && Number.isFinite(+above) ? +raw - +above : null;
    for (let k = +r + 1; k <= to; k++) {
      st.cells[c + k] = raw[0] === '=' ? shift(raw, k - +r, 0) : stepNum !== null ? String(+(+raw + stepNum * (k - +r)).toPrecision(12)) : raw;
    }
    save(); renderGrid(); select(st.sel, false);
  });
  btn('Diagramm', async () => {
    const c = st.chart || { type: 'Säulen', x: 'A1:A10', y: 'B1:B10' };
    const v = await askFields('Diagramm', [['Art', c.type, ['Säulen', 'Punkte', 'Linie']], ['x-Werte / Beschriftung (leer = 1, 2, 3 …)', c.x], ['y-Werte', c.y]]);
    if (!v) return;
    st.chart = { type: v[0], x: v[1], y: v[2] };
    save(); drawChart();
  });
  btn('Diagramm aus', () => { st.chart = null; save(); drawChart(); });
  btn('Spalte leeren', () => { const c = st.sel[0]; for (const k of Object.keys(st.cells)) if (k[0] === c) delete st.cells[k]; save(); renderGrid(); });
  btn('Alles leeren', () => { st.cells = {}; st.chart = null; save(); renderGrid(); select('A1', false); });
  renderGrid();
  select(st.sel, false);
}
export const redrawTable = () => drawChart();
