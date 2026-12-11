// Stochastik-Modul: Kennzahlen, Binomial- und Normalverteilung, Simulation, Konfidenzintervalle. GPL-3.0-or-later.

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const STORE = 'schulcas-stat-v1';
const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) + '' : '–');
const r6 = (v) => (Number.isFinite(v) ? +v.toPrecision(6) + '' : '–');
const num = (s) => parseFloat(String(s).replace(',', '.'));
// Listen: durch Leerzeichen/Semikolon getrennt (Komma dann als Dezimalkomma) oder nur durch Kommas getrennt
const parseNums = (s) => {
  s = String(s).trim().replace(/^\[|\]$/g, '');
  const parts = /[\s;]/.test(s) ? s.split(/[\s;]+/) : s.split(',');
  return parts.filter(Boolean).map(num).filter(Number.isFinite);
};

// ---------- Mathematik ----------
function erf(x) { // Abramowitz/Stegun 7.1.26, Fehler < 1.5e-7
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const normCdf = (x, mu, sg) => (x === Infinity ? 1 : x === -Infinity ? 0 : 0.5 * (1 + erf((x - mu) / (sg * Math.SQRT2))));
const normPdf = (x, mu, sg) => Math.exp(-0.5 * ((x - mu) / sg) ** 2) / (sg * Math.sqrt(2 * Math.PI));
function invNorm(p, mu, sg) {
  let lo = mu - 12 * sg, hi = mu + 12 * sg;
  for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; if (normCdf(m, mu, sg) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
function lgamma(z) { // Lanczos
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1; let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function binomPmf(n, p, k) {
  if (k < 0 || k > n) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

function quantileHalf(sorted) {
  const n = sorted.length, m = Math.floor(n / 2);
  return n % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

// ---------- Diagramm ----------
let canvas, ctx;
function setupCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.font = '12px -apple-system, sans-serif';
  return { W, H };
}
function niceStep(range, count) {
  const raw = range / count, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
}
// bars: [{x, y, hi}] ; overlay: optionale Vergleichswerte [{x,y}]
function barChart(bars, { title = '', overlay = null, xLabel = '' } = {}) {
  const { W, H } = setupCanvas();
  if (!bars.length) return;
  const L = 50, R = 12, T = 28, B = 34;
  const xs = bars.map((b) => b.x), x0 = Math.min(...xs) - 0.5, x1 = Math.max(...xs) + 0.5;
  const ymax = Math.max(...bars.map((b) => b.y), ...(overlay || []).map((o) => o.y)) * 1.1 || 1;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = (y) => H - B - (y / ymax) * (H - T - B);
  const bw = Math.max(1, (W - L - R) / (x1 - x0) * 0.85);
  axesY(ymax, L, W - R, Y);
  for (const b of bars) {
    ctx.fillStyle = b.hi ? '#d35400' : '#7f9cc4';
    ctx.fillRect(X(b.x) - bw / 2, Y(b.y), bw, Y(0) - Y(b.y));
  }
  if (overlay) {
    ctx.strokeStyle = '#1f3a5f'; ctx.lineWidth = 2; ctx.beginPath();
    overlay.forEach((o, i) => (i ? ctx.lineTo(X(o.x), Y(o.y)) : ctx.moveTo(X(o.x), Y(o.y))));
    ctx.stroke();
  }
  // x-Beschriftung
  ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const step = Math.max(1, niceStep(x1 - x0, (W - L - R) / 40));
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) ctx.fillText(+x.toPrecision(6) + '', X(x), H - B + 4);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '13px -apple-system, sans-serif';
  ctx.fillText(title, L, 6);
  if (xLabel) { ctx.textAlign = 'right'; ctx.fillText(xLabel, W - R, H - 16); }
}
function axesY(ymax, L, Rx, Y) {
  const s = niceStep(ymax, 5);
  ctx.strokeStyle = '#e6ebf2'; ctx.fillStyle = '#444'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
  for (let y = 0; y <= ymax; y += s) {
    ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(Rx, Y(y)); ctx.stroke();
    ctx.fillText(+y.toPrecision(4) + '', L - 4, Y(y));
  }
  ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(Rx, Y(0)); ctx.stroke();
}
function normalChart(mu, sg, a, b) {
  const { W, H } = setupCanvas();
  const L = 50, R = 12, T = 28, B = 34;
  const x0 = mu - 4 * sg, x1 = mu + 4 * sg, ymax = normPdf(mu, mu, sg) * 1.1;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = (y) => H - B - (y / ymax) * (H - T - B);
  axesY(ymax, L, W - R, Y);
  const lo = Math.max(a, x0), hi = Math.min(b, x1);
  if (lo < hi) {
    ctx.fillStyle = 'rgba(211,84,0,.35)'; ctx.beginPath(); ctx.moveTo(X(lo), Y(0));
    for (let k = 0; k <= 200; k++) { const x = lo + (hi - lo) * k / 200; ctx.lineTo(X(x), Y(normPdf(x, mu, sg))); }
    ctx.lineTo(X(hi), Y(0)); ctx.fill();
  }
  ctx.strokeStyle = '#1f3a5f'; ctx.lineWidth = 2.2; ctx.beginPath();
  for (let k = 0; k <= 400; k++) { const x = x0 + (x1 - x0) * k / 400; k ? ctx.lineTo(X(x), Y(normPdf(x, mu, sg))) : ctx.moveTo(X(x), Y(normPdf(x, mu, sg))); }
  ctx.stroke();
  ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let k = -3; k <= 3; k++) ctx.fillText(k ? `${r4(mu + k * sg)}` : `μ=${r4(mu)}`, X(mu + k * sg), H - B + 4);
  ctx.textAlign = 'left'; ctx.font = '13px -apple-system, sans-serif';
  ctx.fillText(`Normalverteilung μ = ${r4(mu)}, σ = ${r4(sg)}`, L, 6);
}

// ---------- Werkzeuge ----------
const st = {
  tab: 'list',
  list: { xs: '2 4 4 5 7 9', ps: '' },
  bin: { n: 20, p: 0.3, mode: 'P(X≤k)', k: 6, a: 4, b: 8 },
  norm: { mu: 100, sg: 15, mode: 'P(a≤X≤b)', a: 85, b: 115, q: 0.95 },
  sim: { mode: 'Zufallszahlen', a: 1, b: 6, N: 100, n: 10, p: 0.5 },
  ci: { n: 200, k: 120, gamma: '95 %' },
};
function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* egal */ } }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE)) || {};
    for (const k in s) if (typeof s[k] === 'object' && st[k]) Object.assign(st[k], s[k]); else if (k in st) st[k] = s[k];
  } catch { /* egal */ }
}

// Formularfeld: [Schlüssel, Beschriftung, Auswahl?]
function form(obj, fields) {
  return fields.map(([key, label, options]) => {
    let f;
    if (options) {
      f = el('select');
      for (const o of options) f.append(new Option(o, o, false, o === obj[key]));
      f.onchange = () => { obj[key] = f.value; update(); };
    } else {
      f = el('input', { type: 'text', value: obj[key], className: 'kbd', spellcheck: false, autocomplete: 'off' });
      f.inputMode = document.body.dataset.kbd === 'sys' ? 'decimal' : 'none';
      const set = () => { obj[key] = f.value; update(); };
      f.addEventListener('input', set); f.addEventListener('exe', set);
    }
    return el('label', { className: 's-field' }, el('span', { textContent: label }), f);
  });
}
function textarea(obj, key, label, ph) {
  const t = el('textarea', { value: obj[key], className: 'kbd', placeholder: ph, rows: 3, spellcheck: false });
  t.inputMode = document.body.dataset.kbd === 'sys' ? 'decimal' : 'none';
  const set = () => { obj[key] = t.value; update(); };
  t.addEventListener('input', set); t.addEventListener('exe', set);
  return el('label', { className: 's-field wide' }, el('span', { textContent: label }), t);
}
const out = () => $('#s-out');
function show(rows) { // rows: [Beschriftung, Wert] oder Text
  out().replaceChildren(el('table', {}, ...rows.map((r) => (Array.isArray(r)
    ? el('tr', {}, el('th', { textContent: r[0] }), el('td', { textContent: r[1] }))
    : el('tr', {}, el('td', { colSpan: 2, className: 's-note', textContent: r }))))));
}

const TOOLS = {
  list: {
    label: 'Kennzahlen',
    build: () => [textarea(st.list, 'xs', 'Werte x (Liste, durch Leerzeichen getrennt)', '2 4 4 5 7 9'),
      textarea(st.list, 'ps', 'optional: Wahrscheinlichkeiten P(X=x) oder Häufigkeiten', 'leer lassen für Stichprobe')],
    calc() {
      const xs = parseNums(st.list.xs), ws = parseNums(st.list.ps);
      if (!xs.length) return show(['Bitte Werte eingeben.']);
      if (ws.length) {
        if (ws.length !== xs.length) return show(['Beide Listen müssen gleich lang sein.']);
        const sum = ws.reduce((a, b) => a + b, 0);
        const isProb = Math.abs(sum - 1) < 1e-9;
        const ps = ws.map((w) => w / sum);
        const E = xs.reduce((a, x, i) => a + x * ps[i], 0);
        const V = xs.reduce((a, x, i) => a + (x - E) ** 2 * ps[i], 0);
        show([isProb ? 'Wahrscheinlichkeitsverteilung' : `Häufigkeiten (Summe ${r6(sum)})`,
          [isProb ? 'Erwartungswert E(X)' : 'Mittelwert x̄', r6(E)], [isProb ? 'Varianz V(X)' : 'Varianz', r6(V)], ['σ', r6(Math.sqrt(V))],
          ...(isProb ? [] : [['Stichproben-s (n−1)', r6(Math.sqrt(V * sum / (sum - 1)))]])]);
        barChart(xs.map((x, i) => ({ x, y: ps[i] })), { title: isProb ? 'P(X = x)' : 'relative Häufigkeit' });
        return;
      }
      const n = xs.length, s = [...xs].sort((a, b) => a - b);
      const mean = xs.reduce((a, b) => a + b, 0) / n;
      const ss = xs.reduce((a, x) => a + (x - mean) ** 2, 0);
      const lower = s.slice(0, Math.floor(n / 2)), upper = s.slice(Math.ceil(n / 2));
      show([['n', n], ['Mittelwert x̄', r6(mean)], ['Summe', r6(mean * n)], ['Minimum', r6(s[0])], ['Q1', n > 1 ? r6(quantileHalf(lower)) : '–'],
        ['Median', r6(quantileHalf(s))], ['Q3', n > 1 ? r6(quantileHalf(upper)) : '–'], ['Maximum', r6(s[n - 1])],
        ['Varianz (÷n)', r6(ss / n)], ['σ (÷n)', r6(Math.sqrt(ss / n))], ['s (÷(n−1))', n > 1 ? r6(Math.sqrt(ss / (n - 1))) : '–']]);
      const counts = new Map();
      for (const x of s) counts.set(x, (counts.get(x) || 0) + 1);
      barChart([...counts].map(([x, c]) => ({ x, y: c })), { title: 'absolute Häufigkeit' });
    },
  },
  bin: {
    label: 'Binomial',
    build: () => form(st.bin, [['n', 'n (Anzahl Versuche)'], ['p', 'p (Trefferw.)'], ['mode', 'Gesucht', ['P(X=k)', 'P(X≤k)', 'P(X≥k)', 'P(a≤X≤b)']], ['k', 'k'], ['a', 'a'], ['b', 'b']]),
    calc() {
      const n = Math.round(num(st.bin.n)), p = num(st.bin.p);
      if (!(n >= 1 && n <= 5000 && p >= 0 && p <= 1)) return show(['Bitte n (1 bis 5000) und p (0 bis 1) eingeben.']);
      const k = Math.round(num(st.bin.k)), a = Math.round(num(st.bin.a)), b = Math.round(num(st.bin.b));
      const pm = Array.from({ length: n + 1 }, (_, i) => binomPmf(n, p, i));
      const mode = st.bin.mode;
      const inSet = (i) => (mode === 'P(X=k)' ? i === k : mode === 'P(X≤k)' ? i <= k : mode === 'P(X≥k)' ? i >= k : i >= a && i <= b);
      const P = pm.reduce((s, v, i) => s + (inSet(i) ? v : 0), 0);
      const mu = n * p, sg = Math.sqrt(n * p * (1 - p));
      const label = mode === 'P(a≤X≤b)' ? `P(${a} ≤ X ≤ ${b})` : mode.replace('k', k);
      show([[label, r4(P)], ['genauer', r6(P)], ['Erwartungswert μ = n·p', r6(mu)], ['σ = √(n·p·(1−p))', r6(sg)],
        'Befehle in Main: binomial(n,k,p) und binomial_cdf(n,p,k)']);
      const lo = Math.max(0, Math.floor(mu - 5 * sg) - 2), hi = Math.min(n, Math.ceil(mu + 5 * sg) + 2);
      barChart(pm.slice(lo, hi + 1).map((y, j) => ({ x: lo + j, y, hi: inSet(lo + j) })), { title: `B(${n}; ${p}): ${label} = ${r4(P)}`, xLabel: 'k' });
    },
  },
  norm: {
    label: 'Normal',
    build: () => form(st.norm, [['mu', 'μ'], ['sg', 'σ'], ['mode', 'Gesucht', ['P(a≤X≤b)', 'P(X≤b)', 'P(X≥a)', 'Quantil: x mit P(X≤x)=q']], ['a', 'a'], ['b', 'b'], ['q', 'q']]),
    calc() {
      const mu = num(st.norm.mu), sg = num(st.norm.sg);
      if (!(Number.isFinite(mu) && sg > 0)) return show(['Bitte μ und σ > 0 eingeben.']);
      let a = num(st.norm.a), b = num(st.norm.b);
      const mode = st.norm.mode;
      if (mode.startsWith('Quantil')) {
        const q = num(st.norm.q);
        if (!(q > 0 && q < 1)) return show(['q muss zwischen 0 und 1 liegen.']);
        const x = invNorm(q, mu, sg);
        show([[`x mit P(X≤x) = ${q}`, r6(x)], 'Befehl in Main: normal_icdf(μ,σ,q)']);
        return normalChart(mu, sg, -Infinity, x);
      }
      if (mode === 'P(X≤b)') a = -Infinity;
      if (mode === 'P(X≥a)') b = Infinity;
      if (!(a <= b)) return show(['Bitte a ≤ b eingeben.']);
      const P = normCdf(b, mu, sg) - normCdf(a, mu, sg);
      show([[mode.replace('a', r6(a)).replace('b', r6(b)), r4(P)], ['genauer', r6(P)], ['Dichte bei μ', r6(normPdf(mu, mu, sg))],
        'Befehl in Main: evalf(normal_cdf(μ,σ,a,b))']);
      normalChart(mu, sg, a, b);
    },
  },
  sim: {
    label: 'Simulation',
    build: () => {
      const f = form(st.sim, [['mode', 'Experiment', ['Zufallszahlen', 'Bernoulli-Kette']], ['N', 'Wiederholungen'], ['a', 'Zufallszahl von'], ['b', 'Zufallszahl bis'], ['n', 'Kettenlänge n (Bernoulli)'], ['p', 'Trefferw. p (Bernoulli)']]);
      const again = el('button', { textContent: 'Neu simulieren', className: 's-btn' });
      again.onclick = () => update();
      return [...f, again];
    },
    calc() {
      const N = Math.min(100000, Math.round(num(st.sim.N)));
      if (!(N >= 1)) return show(['Bitte die Anzahl der Wiederholungen eingeben.']);
      if (st.sim.mode === 'Zufallszahlen') {
        const a = Math.round(num(st.sim.a)), b = Math.round(num(st.sim.b));
        if (!(b >= a && b - a <= 1000)) return show(['Bitte ganze Zahlen a ≤ b eingeben.']);
        const c = new Array(b - a + 1).fill(0);
        const draws = [];
        for (let i = 0; i < N; i++) { const z = a + Math.floor(Math.random() * (b - a + 1)); c[z - a]++; if (i < 40) draws.push(z); }
        const mean = c.reduce((s, v, i) => s + v * (a + i), 0) / N;
        show([['erste Ergebnisse', draws.join(' ') + (N > 40 ? ' …' : '')], ['Mittelwert', r6(mean)], ['erwartet', r6((a + b) / 2)],
          ...c.map((v, i) => [`h(${a + i})`, `${v}  (${r4(v / N)})`])]);
        barChart(c.map((v, i) => ({ x: a + i, y: v / N })), { title: `relative Häufigkeiten bei ${N} Würfen`, overlay: c.map((_, i) => ({ x: a + i, y: 1 / (b - a + 1) })) });
      } else {
        const n = Math.round(num(st.sim.n)), p = num(st.sim.p);
        if (!(n >= 1 && n <= 1000 && p >= 0 && p <= 1)) return show(['Bitte n (1 bis 1000) und p (0 bis 1) eingeben.']);
        const c = new Array(n + 1).fill(0);
        for (let i = 0; i < N; i++) { let h = 0; for (let j = 0; j < n; j++) if (Math.random() < p) h++; c[h]++; }
        const mean = c.reduce((s, v, i) => s + v * i, 0) / N;
        show([['Ketten', N], ['mittlere Trefferzahl', r6(mean)], ['erwartet n·p', r6(n * p)], 'Linie: Binomialverteilung zum Vergleich']);
        barChart(c.map((v, i) => ({ x: i, y: v / N })), { title: `${N} Bernoulli-Ketten (n=${n}, p=${p})`, overlay: c.map((_, i) => ({ x: i, y: binomPmf(n, p, i) })), xLabel: 'Treffer' });
      }
    },
  },
  ci: {
    label: 'Konfidenz',
    build: () => form(st.ci, [['n', 'Stichprobenumfang n'], ['k', 'Treffer k (oder rel. Häufigkeit h)'], ['gamma', 'Sicherheit', ['90 %', '95 %', '99 %']]]),
    calc() {
      const n = num(st.ci.n);
      let h = num(st.ci.k);
      if (h > 1) h /= n;
      if (!(n > 0 && h >= 0 && h <= 1)) return show(['Bitte n und k (bzw. h) eingeben.']);
      const c = { '90 %': 1.64, '95 %': 1.96, '99 %': 2.58 }[st.ci.gamma];
      // Lösung von |h − p| ≤ c·√(p(1−p)/n) nach p
      const A = 1 + c * c / n, B = 2 * h + c * c / n, C = h * h;
      const D = Math.sqrt(B * B - 4 * A * C);
      const lo = (B - D) / (2 * A), hi = (B + D) / (2 * A);
      const s = c * Math.sqrt(h * (1 - h) / n);
      show([['rel. Häufigkeit h', r6(h)], [`c (${st.ci.gamma})`, c],
        ['Konfidenzintervall für p', `[${r4(lo)} ; ${r4(hi)}]`], 'aus |h − p| ≤ c·√(p(1−p)/n) gelöst',
        ['Näherung h ± c·√(h(1−h)/n)', `[${r4(h - s)} ; ${r4(h + s)}]`]]);
      const { W, H } = setupCanvas();
      const L = 30, R = 30, X = (p) => L + p * (W - L - R), y = H / 2;
      ctx.strokeStyle = '#333'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(0), y); ctx.lineTo(X(1), y); ctx.stroke();
      ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let t = 0; t <= 10; t++) { ctx.fillRect(X(t / 10), y - 4, 1, 8); ctx.fillText(t / 10 + '', X(t / 10), y + 8); }
      ctx.fillStyle = 'rgba(211,84,0,.5)'; ctx.fillRect(X(lo), y - 14, X(hi) - X(lo), 28);
      ctx.fillStyle = '#1f3a5f'; ctx.beginPath(); ctx.arc(X(h), y, 5, 0, 7); ctx.fill();
      ctx.textBaseline = 'bottom'; ctx.fillText(`h = ${r4(h)}`, X(h), y - 18);
      ctx.textAlign = 'left'; ctx.fillText(`${st.ci.gamma}-Konfidenzintervall für p`, L, 22);
    },
  },
};

function update() {
  save();
  try { TOOLS[st.tab].calc(); } catch (e) { show(['Fehler: ' + e.message]); }
}
function renderTool() {
  document.querySelectorAll('#view-stat [data-s]').forEach((b) => b.classList.toggle('active', b.dataset.s === st.tab));
  $('#s-form').replaceChildren(...TOOLS[st.tab].build());
  update();
}

export function initStat() {
  load();
  canvas = $('#s-canvas'); ctx = canvas.getContext('2d');
  const bar = $('#view-stat .toolbar');
  for (const [key, t] of Object.entries(TOOLS)) {
    const b = el('button', { textContent: t.label });
    b.dataset.s = key;
    b.onclick = () => { st.tab = key; renderTool(); };
    bar.append(b);
  }
  new ResizeObserver(() => update()).observe(canvas);
  renderTool();
}
export const redrawStat = () => { if (canvas) update(); };
