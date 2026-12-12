import { asciiMath } from './util.js';
import { isCancelled, isBlocked } from './cas.js';
// Grafik-Modul: Funktionsgraphen, Scharen mit Schiebereglern, Wertetabelle, Analyse. GPL-3.0-or-later.

const COLORS = ['#1f5fbf', '#c0392b', '#2f7d4f', '#8e44ad', '#d35400', '#16808a'];
const CONST_NAMES = new Set(['x', 'e', 'pi', 'i', 'inf']);
const STORE = 'schulcas-graph-v1';

let ce; // cas() aus cas.js: rechnet im Hintergrund, liefert ein Promise
const st = {
  funcs: [{ expr: 'x^2', on: true }, { expr: '', on: true }, { expr: '', on: true }],
  params: {}, // name -> {val,min,max,step}
  view: { xmin: -10, xmax: 10, ymin: -7, ymax: 7 },
  table: { start: -3, end: 3, step: 1 },
  show: 'graph',
};
let marks = []; // Analysepunkte [{x,y,label}]
let trace = null;
const stopped = new Set(); // Funktionen, deren Rechnung abgebrochen wurde: nicht erneut zeichnen, bis sie geändert werden

// Rechnet für die Funktion expr; wurde genau dieser Befehl abgebrochen, wird die Funktion ausgesetzt.
async function ceFor(expr, cmd) {
  const r = await ce(cmd);
  if (isCancelled(r) && isBlocked(cmd)) { stopped.add(expr); markStopped(); }
  return r;
}
function markStopped() {
  document.querySelectorAll('#g-funcs .g-func').forEach((row, i) => {
    const off = stopped.has(st.funcs[i]?.expr);
    row.classList.toggle('g-stopped', off);
    row.title = off ? 'Rechnung abgebrochen – Funktion ändern, um sie wieder zu zeichnen' : '';
  });
}

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* egal */ } }
function load() {
  try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) Object.assign(st, s); } catch { /* egal */ }
}

// ---------- Rechnen ----------
const parseList = (s) => {
  const m = /\[(.*)\]/s.exec(s);
  if (!m) return [];
  return m[1].split(',').map((t) => (/^-?[\d.]+(e[-+]?\d+)?$/i.test(t.trim()) ? parseFloat(t) : NaN));
};

function withParams(expr) {
  const names = Object.keys(st.params).filter((n) => new RegExp(`\\b${n}\\b`).test(expr));
  if (!names.length) return `(${expr})`;
  return `subst(${expr},[${names}],[${names.map((n) => st.params[n].val)}])`;
}

async function sample(expr, a, b, n) {
  const h = (b - a) / n;
  return parseList(await ceFor(expr, `evalf(seq(${withParams(expr)},x,${a},${b},${h}))`));
}

function activeFuncs() {
  return st.funcs.map((f, i) => ({ ...f, i, color: COLORS[i % COLORS.length] })).filter((f) => f.on && f.expr.trim() && !stopped.has(f.expr));
}

async function detectParams() {
  const found = new Set();
  for (const f of activeFuncs()) {
    const r = await ceFor(f.expr, `lname(${f.expr})`);
    for (const n of (/\[(.*)\]/.exec(r)?.[1] || '').split(',')) {
      const name = n.trim();
      if (name && !CONST_NAMES.has(name) && /^[A-Za-z]\w*$/.test(name)) found.add(name);
    }
  }
  for (const n of Object.keys(st.params)) if (!found.has(n)) delete st.params[n];
  for (const n of found) if (!st.params[n]) st.params[n] = { val: 1, min: -5, max: 5, step: 0.1 };
}

// ---------- Zeichnen ----------
let canvas, ctx;

function niceStep(range, px) {
  const raw = range / Math.max(2, px / 70);
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
}
const fmt = (v) => (Math.abs(v) < 1e-10 ? '0' : +v.toPrecision(6) + '');

// Zeichnen wartet auf den Rechenkern; Aufrufe während einer laufenden Runde werden zu einer weiteren zusammengefasst.
let drawing = false, drawAgain = false;
async function draw() {
  if (drawing) { drawAgain = true; return; }
  drawing = true;
  try { do { drawAgain = false; await drawOnce(); } while (drawAgain); } finally { drawing = false; }
}

async function drawOnce() {
  if (!canvas || !ce) return;
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  const { xmin, xmax, ymin, ymax } = st.view;
  const n = Math.min(800, Math.round(W / 1.5));
  const fs = activeFuncs();
  const curves = await Promise.all(fs.map((f) => sample(f.expr, xmin, xmax, n)));
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const X = (x) => ((x - xmin) / (xmax - xmin)) * W;
  const Y = (y) => H - ((y - ymin) / (ymax - ymin)) * H;

  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  // Gitter + Achsen
  const sx = niceStep(xmax - xmin, W), sy = niceStep(ymax - ymin, H);
  ctx.lineWidth = 1; ctx.strokeStyle = '#e6ebf2'; ctx.beginPath();
  for (let x = Math.ceil(xmin / sx) * sx; x <= xmax; x += sx) { ctx.moveTo(X(x), 0); ctx.lineTo(X(x), H); }
  for (let y = Math.ceil(ymin / sy) * sy; y <= ymax; y += sy) { ctx.moveTo(0, Y(y)); ctx.lineTo(W, Y(y)); }
  ctx.stroke();
  const ax = Math.min(Math.max(Y(0), 0), H), ay = Math.min(Math.max(X(0), 0), W);
  ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(0, ax); ctx.lineTo(W, ax); ctx.moveTo(ay, 0); ctx.lineTo(ay, H); ctx.stroke();
  ctx.fillStyle = '#444'; ctx.font = '12px -apple-system, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let x = Math.ceil(xmin / sx) * sx; x <= xmax; x += sx) if (Math.abs(x) > sx / 2 && X(x) > 14 && X(x) < W - 14) ctx.fillText(fmt(x), X(x), Math.min(ax + 4, H - 16));
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let y = Math.ceil(ymin / sy) * sy; y <= ymax; y += sy) if (Math.abs(y) > sy / 2 && Y(y) > 8 && Y(y) < H - 8) ctx.fillText(fmt(y), Math.max(ay - 4, 30), Y(y));

  // Graphen
  fs.forEach((f, fi) => {
    const ys = curves[fi];
    ctx.strokeStyle = f.color; ctx.lineWidth = 2.2; ctx.beginPath();
    let pen = false, prev = null;
    ys.forEach((y, k) => {
      const px = (k / n) * W, py = Y(y);
      const ok = Number.isFinite(y) && Math.abs(py) < 1e5;
      const jump = prev !== null && Math.abs(py - prev) > H * 1.5; // Polstelle
      if (!ok || jump) pen = false;
      if (ok) { if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py); pen = true; prev = py; } else prev = null;
    });
    ctx.stroke();
  });
  // Markierte Punkte
  for (const m of [...marks, ...(trace ? [trace] : [])]) {
    ctx.fillStyle = m.color || '#111';
    ctx.beginPath(); ctx.arc(X(m.x), Y(m.y), 4.5, 0, 7); ctx.fill();
    ctx.font = '13px -apple-system, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    const t = `(${fmt(+m.x.toPrecision(4))} | ${fmt(+m.y.toPrecision(4))})`;
    const tx = Math.min(X(m.x) + 6, W - ctx.measureText(t).width - 4);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(tx - 2, Y(m.y) - 20, ctx.measureText(t).width + 4, 16);
    ctx.fillStyle = '#111'; ctx.fillText(t, tx, Y(m.y) - 5);
  }
}

// ---------- Interaktion: Verschieben, Zoomen, Antippen ----------
function zoom(factor, cx = 0.5, cy = 0.5) {
  const v = st.view;
  const x0 = v.xmin + (v.xmax - v.xmin) * cx, y0 = v.ymax - (v.ymax - v.ymin) * cy;
  v.xmin = x0 - (x0 - v.xmin) * factor; v.xmax = x0 + (v.xmax - x0) * factor;
  v.ymin = y0 - (y0 - v.ymin) * factor; v.ymax = y0 + (v.ymax - y0) * factor;
  draw(); save();
}

function setupPointer() {
  const pts = new Map();
  let moved = false, startDist = 0, startView = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; startDist = Math.hypot(a.x - b.x, a.y - b.y); startView = { ...st.view }; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
    const W = canvas.clientWidth, H = canvas.clientHeight, v = st.view;
    if (pts.size === 1) {
      const kx = (v.xmax - v.xmin) / W, ky = (v.ymax - v.ymin) / H;
      v.xmin -= dx * kx; v.xmax -= dx * kx; v.ymin += dy * ky; v.ymax += dy * ky;
      p.x = e.clientX; p.y = e.clientY;
      draw();
    } else if (pts.size === 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...pts.values()];
      const f = startDist / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const r = canvas.getBoundingClientRect();
      const cx = ((a.x + b.x) / 2 - r.left) / W, cy = ((a.y + b.y) / 2 - r.top) / H;
      Object.assign(st.view, startView);
      zoom(f, cx, cy);
    }
  });
  const up = (e) => {
    if (!moved && pts.size === 1) tapAt(e);
    pts.delete(e.pointerId);
    save();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  }, { passive: false });
}

// Antippen: nächstgelegenen Graphpunkt anzeigen (Trace)
async function tapAt(e) {
  const r = canvas.getBoundingClientRect(), v = st.view;
  const x = v.xmin + ((e.clientX - r.left) / r.width) * (v.xmax - v.xmin);
  const yTap = v.ymax - ((e.clientY - r.top) / r.height) * (v.ymax - v.ymin);
  let best = null;
  for (const f of activeFuncs()) {
    const y = parseFloat(await ce(`evalf(subst(${withParams(f.expr)},x=${x}))`));
    if (Number.isFinite(y) && (!best || Math.abs(y - yTap) < Math.abs(best.y - yTap))) best = { x, y, color: f.color };
  }
  trace = best && Math.abs(best.y - yTap) < (v.ymax - v.ymin) * 0.15 ? best : null;
  draw();
}

// ---------- Analyse (wie G-Lösung) ----------
async function roots(expr) {
  const { xmin, xmax } = st.view;
  return parseList(await ce(`fsolve(${expr}=0,x=${xmin}..${xmax})`)).filter(Number.isFinite);
}
const valAt = async (expr, x) => parseFloat(await ce(`evalf(subst(${expr},x=${x}))`));

async function analyse(kind, fi, gi) {
  const fs = activeFuncs();
  const f = fs.find((q) => q.i === fi);
  if (!f) return 'Bitte eine eingeschaltete Funktion wählen.';
  const F = withParams(f.expr);
  let pts = [];
  if (kind === 'zero') pts = (await roots(F)).map((x) => ({ x, y: 0 }));
  if (kind === 'ext') {
    for (const x of await roots(`diff(${F},x)`)) {
      const d2 = await valAt(`diff(${F},x,2)`, x);
      const label = d2 > 1e-9 ? 'Tiefpunkt' : d2 < -1e-9 ? 'Hochpunkt' : null;
      if (label) pts.push({ x, y: await valAt(F, x), label });
    }
  }
  if (kind === 'wp') {
    for (const x of await roots(`diff(${F},x,2)`)) {
      if (Math.abs(await valAt(`diff(${F},x,3)`, x)) > 1e-9) pts.push({ x, y: await valAt(F, x), label: 'Wendepunkt' });
    }
  }
  if (kind === 'cut') {
    const g = fs.find((q) => q.i === gi);
    if (!g || g === f) return 'Bitte zwei verschiedene Funktionen wählen.';
    for (const x of await roots(`${F}-(${withParams(g.expr)})`)) pts.push({ x, y: await valAt(F, x), label: 'Schnittpunkt' });
  }
  if (kind === 'int') {
    const a = prompt2.a, b = prompt2.b;
    const v = await ce(`evalf(integrate(${F},x,${a},${b}))`);
    return `∫ von ${a} bis ${b} = ${v}`;
  }
  marks = pts.map((p) => ({ ...p, color: f.color }));
  draw();
  if (!pts.length) return 'Im sichtbaren Bereich nichts gefunden.';
  return pts.map((p) => `${p.label ? p.label + ' ' : ''}(${fmt(+p.x.toPrecision(6))} | ${fmt(+p.y.toPrecision(6))})`).join('\n');
}
const prompt2 = { a: 0, b: 1 };

// ---------- Wertetabelle ----------
async function renderTable() {
  const box = $('#g-table');
  const fs = activeFuncs();
  const { start, end, step } = st.table;
  const head = el('tr', {}, el('th', { textContent: 'x' }), ...fs.map((f) => el('th', { textContent: `y${f.i + 1}`, style: `color:${f.color}` })));
  const n = Math.min(200, Math.floor((end - start) / step + 1e-9));
  const cols = await Promise.all(fs.map((f) => (n >= 0 ? sample(f.expr, start, start + n * step, Math.max(n, 1)) : [])));
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const x = start + k * step;
    rows.push(el('tr', {}, el('td', { textContent: fmt(+x.toPrecision(10)) }),
      ...cols.map((c) => el('td', { textContent: Number.isFinite(c[k]) ? fmt(+c[k].toPrecision(6)) : '–' }))));
  }
  box.replaceChildren(el('table', {}, el('thead', {}, head), el('tbody', {}, ...rows)));
}

// ---------- Oberfläche ----------
async function refresh() {
  markStopped();
  await detectParams();
  renderParams();
  marks = []; trace = null;
  if (st.show === 'table') renderTable(); else draw();
  save();
  document.dispatchEvent(new CustomEvent('cas:graph', { detail: activeFuncs().map((f) => `y${f.i + 1}=${f.expr}`).join('; ') }));
}

function renderFuncs() {
  const box = $('#g-funcs');
  box.replaceChildren(...st.funcs.map((f, i) => {
    const cb = el('input', { type: 'checkbox', checked: f.on, title: 'anzeigen' });
    cb.style.accentColor = COLORS[i % COLORS.length];
    cb.onchange = () => { f.on = cb.checked; refresh(); };
    const inp = el('input', { type: 'text', value: f.expr, className: 'kbd', placeholder: 'z. B. a*x^2+b', spellcheck: false, autocapitalize: 'off', autocomplete: 'off' });
    inp.inputMode = document.body.dataset.kbd === 'sys' ? 'text' : 'none';
    inp.addEventListener('change', () => { f.expr = asciiMath(inp.value.trim()); refresh(); });
    inp.addEventListener('exe', () => { f.expr = asciiMath(inp.value.trim()); refresh(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.dispatchEvent(new Event('exe')); } });
    const del = el('button', { textContent: '✕', title: 'Zeile löschen', className: 'g-del' });
    del.onclick = () => { st.funcs.splice(i, 1); if (!st.funcs.length) st.funcs.push({ expr: '', on: true }); renderFuncs(); refresh(); };
    return el('div', { className: 'g-func' + (stopped.has(f.expr) ? ' g-stopped' : '') }, cb, el('span', { className: 'g-name', textContent: `y${i + 1}=`, style: `color:${COLORS[i % COLORS.length]}` }), inp, del);
  }));
  const add = el('button', { textContent: '+ Funktion', className: 'g-add' });
  add.onclick = () => { st.funcs.push({ expr: '', on: true }); renderFuncs(); };
  box.append(add);
}

function renderParams() {
  const box = $('#g-params');
  const names = Object.keys(st.params).sort();
  box.hidden = !names.length;
  box.replaceChildren(...names.map((n) => {
    const p = st.params[n];
    const out = el('output', { textContent: fmt(p.val) });
    const r = el('input', { type: 'range', min: p.min, max: p.max, step: p.step, value: p.val });
    r.oninput = () => { p.val = +r.value; out.textContent = fmt(p.val); marks = []; trace = null; st.show === 'table' ? renderTable() : draw(); };
    r.onchange = save;
    const set = el('button', { textContent: '⚙', title: 'Bereich einstellen', className: 'g-set' });
    set.onclick = async () => {
      const v = await askFields(`Schieberegler ${n}`, [['Minimum', p.min], ['Maximum', p.max], ['Schrittweite', p.step], ['Wert', p.val]]);
      if (!v) return;
      [p.min, p.max, p.step, p.val] = v.map(Number);
      renderParams(); refresh();
    };
    return el('div', { className: 'g-param' }, el('b', { textContent: n + ' =' }), r, out, set);
  }));
}

let askFields; // aus app.js (Dialog)

export function initGraph(caseval, ask) {
  ce = caseval; askFields = ask;
  load();
  const root = $('#view-graph');
  canvas = $('#g-canvas'); ctx = canvas.getContext('2d');
  renderFuncs(); setupPointer();
  new ResizeObserver(() => draw()).observe(canvas);

  const tb = (sel, fn) => { const b = $(sel, root); b.addEventListener('pointerdown', (e) => e.preventDefault()); b.onclick = fn; };
  tb('[data-g="zin"]', () => zoom(1 / 1.5));
  tb('[data-g="zout"]', () => zoom(1.5));
  tb('[data-g="std"]', () => { st.view = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 }; draw(); save(); });
  tb('[data-g="win"]', async () => {
    const v = await askFields('Fenster', [['x min', st.view.xmin], ['x max', st.view.xmax], ['y min', st.view.ymin], ['y max', st.view.ymax]]);
    if (!v || v.some((t) => !Number.isFinite(+t))) return;
    const [a, b, c, d] = v.map(Number);
    if (a < b && c < d) { st.view = { xmin: a, xmax: b, ymin: c, ymax: d }; draw(); save(); }
  });
  tb('[data-g="toggle"]', () => {
    st.show = st.show === 'graph' ? 'table' : 'graph';
    applyShow();
  });
  tb('[data-g="tabset"]', async () => {
    const v = await askFields('Wertetabelle', [['Start', st.table.start], ['Ende', st.table.end], ['Schrittweite', st.table.step]]);
    if (!v) return;
    const [a, b, c] = v.map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && c > 0) { st.table = { start: a, end: b, step: c }; st.show = 'table'; applyShow(); }
  });
  tb('[data-g="analyse"]', async () => {
    const fs = activeFuncs();
    if (!fs.length) return;
    const kinds = { Nullstellen: 'zero', Extrempunkte: 'ext', Wendepunkte: 'wp', Schnittpunkte: 'cut', Integral: 'int' };
    const v = await askFields('Analyse', [
      ['Art', 'Nullstellen', Object.keys(kinds)],
      ['Funktion', 'y' + (fs[0].i + 1), fs.map((f) => 'y' + (f.i + 1))],
      ['zweite Funktion (nur Schnittpunkte)', 'y' + ((fs[1] ?? fs[0]).i + 1), fs.map((f) => 'y' + (f.i + 1))],
      ['untere Grenze (nur Integral)', prompt2.a], ['obere Grenze (nur Integral)', prompt2.b],
    ]);
    if (!v) return;
    prompt2.a = v[3]; prompt2.b = v[4];
    st.show = 'graph'; applyShow();
    $('#g-result').textContent = 'Rechnet …';
    $('#g-result').hidden = false;
    $('#g-result').textContent = await analyse(kinds[v[0]], +v[1].slice(1) - 1, +v[2].slice(1) - 1);
    $('#g-result').hidden = false;
  });

  function applyShow() {
    $('#g-canvas').hidden = st.show !== 'graph';
    $('#g-table').hidden = st.show !== 'table';
    $('[data-g="toggle"]', root).textContent = st.show === 'graph' ? 'Tabelle' : 'Graph';
    $('#g-result').hidden = true;
    refresh();
  }
  applyShow();
}

export const redrawGraph = () => draw();
