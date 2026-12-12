import { asciiMath } from './util.js';
// 3D-Geometrie: Punkte, Vektoren, Geraden, Ebenen, Lagebeziehungen, Abstände, Winkel. GPL-3.0-or-later.

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const STORE = 'schulcas-geo-v1';
const COLORS = { Punkt: '#111', Vektor: '#8e44ad', Gerade: '#1f5fbf', Ebene: '#d35400' };
const EPS = 1e-9;

// ---------- Vektorrechnung ----------
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const isZero = (a) => len(a) < 1e-9;
const f4 = (v) => { const r = +v.toFixed(4); return (Object.is(r, -0) ? 0 : r) + ''; };
const P = (a) => `(${a.map(f4).join(' | ')})`;
const deg = (rad) => f4((rad * 180) / Math.PI) + '°';

let ce; // cas() aus cas.js (Promise)
// Der Rechenkern antwortet asynchron. build() bleibt synchron: fehlende Werte werden gesammelt,
// im Hintergrund berechnet und danach wird neu ausgewertet.
const cache = new Map(), missing = new Set();
let fetching = false;
function ceSync(cmd) {
  if (cache.has(cmd)) return cache.get(cmd);
  missing.add(cmd);
  throw new Error('wird berechnet …');
}
async function fetchMissing() {
  if (fetching || !missing.size) return;
  fetching = true;
  const cmds = [...missing];
  missing.clear();
  const res = await Promise.all(cmds.map((c) => ce(c)));
  if (cache.size > 2000) cache.clear();
  cmds.forEach((c, i) => { if (!/Abgebrochen/.test(res[i])) cache.set(c, res[i]); });
  fetching = false;
  changed(false);
}
const st = {
  objs: [
    { type: 'Punkt', name: 'A', a: '2,1,3' },
    { type: 'Punkt', name: 'B', a: '1,3,0' },
    { type: 'Gerade', name: 'g', a: 'A', b: 'AB' },
    { type: 'Ebene', name: 'E', form: 'Koordinatenform', eq: 'x1+x2+x3=4', a: '', b: '', c: '' },
  ],
  calc: ['g', 'E'],
  view: { yaw: -0.6, pitch: 0.35, zoom: 1 },
};
function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* egal */ } }
function load() { try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) Object.assign(st, s); } catch { /* egal */ } }

// ---------- Eingaben auswerten ----------
const evalNum = (t) => {
  t = asciiMath(t).trim().replace(',', '.');
  if (/^-?\d+(\.\d+)?$/.test(t)) return +t;
  const r = parseFloat(ceSync(`evalf(${t})`));
  if (!Number.isFinite(r)) throw new Error(`„${t}“ ist keine Zahl`);
  return r;
};
// Vektor aus "1,2,3", "(1|2|3)", "[1 2 3]", Punktname "A", "AB" (B−A) oder Vektorname
function vec(text, env) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Angabe fehlt');
  if (env[t]?.p) return env[t].p;
  if (env[t]?.v) return env[t].v;
  const m = /^([A-Z][0-9']*)([A-Z][0-9']*)$/.exec(t);
  if (m && env[m[1]]?.p && env[m[2]]?.p) return sub(env[m[2]].p, env[m[1]].p);
  const parts = t.replace(/^[([{]|[)\]}]$/g, '').split(/[|;]|,(?![^(]*\))|\s+/).filter(Boolean);
  if (parts.length !== 3) throw new Error(`„${t}“: drei Koordinaten nötig`);
  return parts.map(evalNum);
}
function planeFromEq(eq) {
  const [L, R = '0'] = asciiMath(eq).replace(/x_?1/g, 'x').replace(/x_?2/g, 'y').replace(/x_?3/g, 'z').split('=');
  const f = (x, y, z) => parseFloat(ceSync(`evalf(subst((${L})-(${R}),[x,y,z],[${x},${y},${z}]))`));
  const d0 = f(0, 0, 0);
  const n = [f(1, 0, 0) - d0, f(0, 1, 0) - d0, f(0, 0, 1) - d0];
  if (n.some((v) => !Number.isFinite(v)) || isZero(n)) throw new Error('Koordinatengleichung nicht lesbar');
  if (Math.abs(f(1, 1, 1) - (d0 + n[0] + n[1] + n[2])) > 1e-6) throw new Error('Gleichung ist nicht linear');
  return { n, d: -d0 };
}

// Alle Objekte auswerten → env[name] = {kind, p | v | (p,u) | (n,d,p)}
function build() {
  const env = {}, errors = {};
  for (const o of st.objs) {
    try {
      if (o.type === 'Punkt') env[o.name] = { kind: 'Punkt', p: vec(o.a, env) };
      if (o.type === 'Vektor') env[o.name] = { kind: 'Vektor', v: vec(o.a, env), from: o.b ? vec(o.b, env) : [0, 0, 0] };
      if (o.type === 'Gerade') {
        const p = vec(o.a, env), u = vec(o.b, env);
        if (isZero(u)) throw new Error('Richtungsvektor ist der Nullvektor');
        env[o.name] = { kind: 'Gerade', p, u };
      }
      if (o.type === 'Ebene') {
        let n, d, p;
        if (o.form === 'Koordinatenform') {
          ({ n, d } = planeFromEq(o.eq));
          p = mul(n, d / dot(n, n));
        } else if (o.form === 'Parameterform') {
          p = vec(o.a, env);
          n = cross(vec(o.b, env), vec(o.c, env));
          if (isZero(n)) throw new Error('Richtungsvektoren sind parallel');
          d = dot(n, p);
        } else if (o.form === 'Normalenform') {
          p = vec(o.a, env); n = vec(o.b, env);
          if (isZero(n)) throw new Error('Normalenvektor ist der Nullvektor');
          d = dot(n, p);
        } else { // drei Punkte
          const A = vec(o.a, env), B = vec(o.b, env), C = vec(o.c, env);
          n = cross(sub(B, A), sub(C, A));
          if (isZero(n)) throw new Error('Punkte liegen auf einer Geraden');
          p = A; d = dot(n, A);
        }
        env[o.name] = { kind: 'Ebene', n, d, p };
      }
    } catch (e) { errors[o.name] = e.message; }
  }
  if (missing.size) setTimeout(fetchMissing);
  return { env, errors };
}

const coordForm = (n, d) => {
  const g = Math.max(...n.map(Math.abs));
  const parts = n.map((c, i) => (Math.abs(c) < EPS ? '' : `${c < 0 ? '−' : '+'}${f4(Math.abs(c)) === '1' ? '' : f4(Math.abs(c))}x${i + 1}`)).join('');
  return (parts.replace(/^\+/, '') || '0') + ' = ' + f4(d) + (g ? '' : '');
};

// ---------- Berechnungen ----------
function relate(A, B, na, nb) {
  const k = A.kind + '-' + B.kind;
  const out = [];
  const swap = { 'Gerade-Punkt': 1, 'Ebene-Punkt': 1, 'Ebene-Gerade': 1 };
  if (swap[k]) return relate(B, A, nb, na);
  if (k === 'Punkt-Punkt') {
    const v = sub(B.p, A.p);
    out.push([`Vektor ${na}${nb}`, P(v)], ['Abstand', f4(len(v))], ['Mittelpunkt', P(mul(add(A.p, B.p), 0.5))]);
  } else if (k === 'Vektor-Vektor' || k === 'Vektor-Punkt' || k === 'Punkt-Vektor') {
    const a = A.v ?? A.p, b = B.v ?? B.p;
    const c = dot(a, b) / (len(a) * len(b));
    out.push(['Skalarprodukt', f4(dot(a, b))], [`|${na}|`, f4(len(a))], [`|${nb}|`, f4(len(b))],
      ['Winkel', Number.isFinite(c) ? deg(Math.acos(Math.max(-1, Math.min(1, c)))) : '–'], ['Kreuzprodukt', P(cross(a, b))],
      [Math.abs(dot(a, b)) < EPS ? 'orthogonal' : isZero(cross(a, b)) ? 'kollinear (parallel)' : 'weder orthogonal noch parallel', '']);
  } else if (k === 'Punkt-Gerade') {
    const F = add(B.p, mul(B.u, dot(sub(A.p, B.p), B.u) / dot(B.u, B.u)));
    const dist = len(sub(A.p, F));
    out.push([dist < 1e-9 ? `${na} liegt auf ${nb}` : `${na} liegt nicht auf ${nb}`, ''], ['Abstand', f4(dist)], ['Lotfußpunkt', P(F)]);
  } else if (k === 'Punkt-Ebene') {
    const s = (dot(B.n, A.p) - B.d) / dot(B.n, B.n);
    const F = sub(A.p, mul(B.n, s));
    const dist = Math.abs(s) * len(B.n);
    out.push([dist < 1e-9 ? `${na} liegt in ${nb}` : `${na} liegt nicht in ${nb}`, ''], ['Abstand', f4(dist)], ['Lotfußpunkt', P(F)],
      ['Spiegelpunkt', P(sub(A.p, mul(B.n, 2 * s)))]);
  } else if (k === 'Gerade-Gerade') {
    const w = cross(A.u, B.u), pq = sub(B.p, A.p);
    const ang = Math.acos(Math.min(1, Math.abs(dot(A.u, B.u)) / (len(A.u) * len(B.u))));
    if (isZero(w)) {
      const dist = len(cross(pq, A.u)) / len(A.u);
      out.push([dist < 1e-9 ? 'identisch' : 'echt parallel', ''], ['Abstand', f4(dist)]);
    } else if (Math.abs(dot(pq, w)) < 1e-9) {
      const s = dot(cross(pq, B.u), w) / dot(w, w);
      out.push(['schneiden sich', ''], ['Schnittpunkt', P(add(A.p, mul(A.u, s)))], ['Schnittwinkel', deg(ang)]);
    } else {
      out.push(['windschief', ''], ['Abstand', f4(Math.abs(dot(pq, w)) / len(w))], ['Winkel der Richtungen', deg(ang)]);
    }
  } else if (k === 'Gerade-Ebene') {
    const nu = dot(B.n, A.u);
    if (Math.abs(nu) < 1e-9) {
      const dist = Math.abs(dot(B.n, A.p) - B.d) / len(B.n);
      out.push([dist < 1e-9 ? `${na} liegt in ${nb}` : `${na} ist echt parallel zu ${nb}`, ''], ['Abstand', f4(dist)]);
    } else {
      const t = (B.d - dot(B.n, A.p)) / nu;
      out.push(['schneiden sich', ''], ['Schnittpunkt', P(add(A.p, mul(A.u, t)))],
        ['Schnittwinkel', deg(Math.asin(Math.min(1, Math.abs(nu) / (len(B.n) * len(A.u)))))],
        [Math.abs(len(cross(B.n, A.u))) < 1e-9 ? `${na} ist orthogonal zu ${nb}` : '', '']);
    }
  } else if (k === 'Ebene-Ebene') {
    const u = cross(A.n, B.n);
    if (isZero(u)) {
      const dist = Math.abs(dot(A.n, B.p) - A.d) / len(A.n);
      out.push([dist < 1e-9 ? 'identisch' : 'echt parallel', ''], ['Abstand', f4(dist)]);
    } else {
      const n11 = dot(A.n, A.n), n22 = dot(B.n, B.n), n12 = dot(A.n, B.n), det = n11 * n22 - n12 * n12;
      const p = add(mul(A.n, (A.d * n22 - B.d * n12) / det), mul(B.n, (B.d * n11 - A.d * n12) / det));
      out.push(['schneiden sich', ''], ['Schnittgerade', `x = ${P(p)} + t·${P(u)}`],
        ['Schnittwinkel', deg(Math.acos(Math.min(1, Math.abs(n12) / Math.sqrt(n11 * n22))))]);
    }
  } else {
    out.push(['Für diese Kombination gibt es keine Berechnung.', '']);
  }
  return out.filter((r) => r[0]);
}

function describe(o, env) {
  const e = env[o.name];
  if (!e) return '';
  if (e.kind === 'Punkt') return `${o.name} = ${P(e.p)}`;
  if (e.kind === 'Vektor') return `|${o.name}| = ${f4(len(e.v))}`;
  if (e.kind === 'Gerade') return `${o.name}: x = ${P(e.p)} + t·${P(e.u)}`;
  if (e.kind === 'Ebene') return `${o.name}: ${coordForm(e.n, e.d)}`;
  return '';
}

// ---------- 3D-Ansicht ----------
let canvas, ctx;
function draw() {
  if (!canvas || !ce) return;
  const { env } = build();
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);

  // Größe des Würfels nach den Punkten
  let S = 5;
  for (const e of Object.values(env)) for (const v of [e.p, e.v && add(e.from, e.v)]) if (v) S = Math.max(S, ...v.map((c) => Math.ceil(Math.abs(c) + 1)));
  const { yaw, pitch, zoom } = st.view;
  const scale = (Math.min(W, H) / (3.6 * S)) * zoom;
  // Schulkonvention: x1 nach vorne links, x2 nach rechts, x3 nach oben
  const proj = ([x1, x2, x3]) => {
    let X = x2, Y = x3, Z = x1;
    const cx = Math.cos(yaw), sx = Math.sin(yaw);
    [X, Z] = [X * cx + Z * sx, -X * sx + Z * cx];
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    [Y, Z] = [Y * cp - Z * sp, Y * sp + Z * cp];
    return [W / 2 + X * scale, H / 2 - Y * scale, Z];
  };
  const line = (a, b, color, w = 1.5, dash = []) => {
    const A = proj(a), B = proj(b);
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.setLineDash([]);
  };
  const label = (p, t, color = '#111') => { const A = proj(p); ctx.fillStyle = color; ctx.font = '13px -apple-system, sans-serif'; ctx.fillText(t, A[0] + 6, A[1] - 6); };
  const arrow = (a, b, color) => {
    line(a, b, color, 2.2);
    const A = proj(a), B = proj(b), ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(B[0], B[1]);
    ctx.lineTo(B[0] - 11 * Math.cos(ang - 0.4), B[1] - 11 * Math.sin(ang - 0.4));
    ctx.lineTo(B[0] - 11 * Math.cos(ang + 0.4), B[1] - 11 * Math.sin(ang + 0.4)); ctx.fill();
  };

  // Würfel (gestrichelt) und Achsen
  const c = [-S, S];
  for (const i of c) for (const j of c) {
    line([i, j, -S], [i, j, S], '#e2e7ef'); line([i, -S, j], [i, S, j], '#e2e7ef'); line([-S, i, j], [S, i, j], '#e2e7ef');
  }
  const axes = [[[S + 1, 0, 0], 'x₁'], [[0, S + 1, 0], 'x₂'], [[0, 0, S + 1], 'x₃']];
  for (const [e, t] of axes) {
    line(mul(e, -1), [0, 0, 0], '#999', 1, [4, 4]);
    arrow([0, 0, 0], e, '#444'); label(e, t, '#444');
    for (let k = 1; k <= S; k++) { const q = proj(mul(e, k / (S + 1))); ctx.fillStyle = '#888'; ctx.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); }
  }

  // Ebenen als Schnittvieleck mit dem Würfel
  const edges = [];
  for (const i of c) for (const j of c) edges.push([[i, j, -S], [i, j, S]], [[i, -S, j], [i, S, j]], [[-S, i, j], [S, i, j]]);
  for (const o of st.objs) {
    const e = env[o.name];
    if (!e || o.hide) continue;
    if (e.kind === 'Ebene') {
      const pts = [];
      for (const [a, b] of edges) {
        const fa = dot(e.n, a) - e.d, fb = dot(e.n, b) - e.d;
        if (fa * fb <= 0 && Math.abs(fa - fb) > EPS) pts.push(add(a, mul(sub(b, a), fa / (fa - fb))));
      }
      if (pts.length < 3) continue;
      const m = mul(pts.reduce(add), 1 / pts.length);
      let u = sub(pts[0], m); if (isZero(u)) u = sub(pts[1], m);
      const v = cross(e.n, u);
      pts.sort((p, q) => Math.atan2(dot(sub(p, m), v), dot(sub(p, m), u)) - Math.atan2(dot(sub(q, m), v), dot(sub(q, m), u)));
      ctx.fillStyle = 'rgba(211,84,0,.18)'; ctx.strokeStyle = 'rgba(211,84,0,.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); pts.forEach((p, i) => { const A = proj(p); i ? ctx.lineTo(A[0], A[1]) : ctx.moveTo(A[0], A[1]); }); ctx.closePath(); ctx.fill(); ctx.stroke();
      label(pts[0], o.name, '#a04000');
    }
  }
  for (const o of st.objs) {
    const e = env[o.name];
    if (!e || o.hide) continue;
    if (e.kind === 'Gerade') { // Schnitt mit dem Würfel
      let t0 = -Infinity, t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(e.u[k]) < EPS) { if (Math.abs(e.p[k]) > S) t1 = -Infinity; continue; }
        const a = (-S - e.p[k]) / e.u[k], b = (S - e.p[k]) / e.u[k];
        t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (t0 < t1) { const A = add(e.p, mul(e.u, t0)), B = add(e.p, mul(e.u, t1)); line(A, B, COLORS.Gerade, 2.2); label(B, o.name, COLORS.Gerade); }
    }
    if (e.kind === 'Vektor') { const B = add(e.from, e.v); arrow(e.from, B, COLORS.Vektor); label(add(e.from, mul(e.v, 0.5)), o.name, COLORS.Vektor); }
    if (e.kind === 'Punkt') {
      const A = proj(e.p);
      line(e.p, [e.p[0], e.p[1], 0], '#bbb', 1, [3, 3]);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(A[0], A[1], 4.5, 0, 7); ctx.fill();
      label(e.p, `${o.name}${P(e.p)}`);
    }
  }
}

function setupPointer() {
  const pts = new Map();
  let startDist = 0, startZoom = 1;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; startDist = Math.hypot(a.x - b.x, a.y - b.y); startZoom = st.view.zoom; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (pts.size === 1) {
      st.view.yaw += (e.clientX - p.x) * 0.01;
      st.view.pitch = Math.max(-1.5, Math.min(1.5, st.view.pitch + (e.clientY - p.y) * 0.01));
      p.x = e.clientX; p.y = e.clientY; draw();
    } else {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...pts.values()];
      st.view.zoom = Math.max(0.2, Math.min(8, startZoom * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(10, startDist)));
      draw();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); save(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.view.zoom = Math.max(0.2, Math.min(8, st.view.zoom * (e.deltaY > 0 ? 0.9 : 1.1))); draw(); save(); }, { passive: false });
}

// ---------- Oberfläche ----------
const FIELDS = {
  Punkt: [['a', 'Koordinaten', '2, 1, 3']],
  Vektor: [['a', 'Koordinaten oder AB', '1, 0, 2'], ['b', 'Startpunkt (optional)', 'A']],
  Gerade: [['a', 'Stützpunkt', 'A oder 1,2,3'], ['b', 'Richtungsvektor', 'AB oder 1,0,1']],
  Ebene: {
    Koordinatenform: [['eq', 'Gleichung', '2x1+x2-x3=4']],
    Parameterform: [['a', 'Stützpunkt', 'A'], ['b', 'Richtung 1', 'AB'], ['c', 'Richtung 2', 'AC']],
    Normalenform: [['a', 'Punkt', 'A'], ['b', 'Normalenvektor', '1,1,1']],
    'drei Punkte': [['a', 'Punkt 1', 'A'], ['b', 'Punkt 2', 'B'], ['c', 'Punkt 3', 'C']],
  },
};

function renderObjs() {
  const { env, errors } = build();
  const box = $('#d-objs');
  box.replaceChildren(...st.objs.map((o, i) => {
    const name = el('input', { value: o.name, className: 'd-name kbd', spellcheck: false, autocomplete: 'off' });
    name.inputMode = document.body.dataset.kbd === 'sys' ? 'text' : 'none';
    name.addEventListener('change', () => { o.name = name.value.trim() || o.name; changed(); });
    const head = el('div', { className: 'd-head' },
      el('span', { className: 'd-type', textContent: o.type, style: `color:${COLORS[o.type]}` }), name);
    if (o.type === 'Ebene') {
      const sel = el('select');
      for (const f of Object.keys(FIELDS.Ebene)) sel.append(new Option(f, f, false, f === o.form));
      sel.onchange = () => { o.form = sel.value; changed(); };
      head.append(sel);
    }
    const eye = el('button', { textContent: o.hide ? '◌' : '●', title: 'anzeigen/verbergen', className: 'g-set' });
    eye.onclick = () => { o.hide = !o.hide; changed(); };
    const del = el('button', { textContent: '✕', title: 'löschen', className: 'g-del' });
    del.onclick = () => { st.objs.splice(i, 1); changed(); };
    head.append(eye, del);
    const fields = (o.type === 'Ebene' ? FIELDS.Ebene[o.form] : FIELDS[o.type]).map(([k, lab, ph]) => {
      const f = el('input', { value: o[k] ?? '', placeholder: ph, className: 'kbd', spellcheck: false, autocomplete: 'off' });
      f.inputMode = document.body.dataset.kbd === 'sys' ? 'text' : 'none';
      const set = () => { o[k] = f.value; changed(false); };
      f.addEventListener('change', set); f.addEventListener('exe', set);
      return el('label', { className: 's-field' }, el('span', { textContent: lab }), f);
    });
    const info = el('div', { className: errors[o.name] ? 'd-info err' : 'd-info', textContent: errors[o.name] || describe(o, env) });
    return el('div', { className: 'd-obj' }, head, el('div', { className: 'd-fields' }, ...fields), info);
  }));
  // Berechnen
  const names = st.objs.map((o) => o.name);
  const sels = [0, 1].map((k) => {
    const s = el('select');
    for (const n of names) s.append(new Option(n, n, false, n === st.calc[k]));
    s.onchange = () => { st.calc[k] = s.value; renderCalc(); save(); };
    return s;
  });
  $('#d-calc-sel').replaceChildren(el('span', { textContent: 'Berechnen:' }), sels[0], el('span', { textContent: 'und' }), sels[1]);
  if (!names.includes(st.calc[0])) st.calc[0] = sels[0].value;
  if (!names.includes(st.calc[1])) st.calc[1] = sels[1].value;
  renderCalc(env);
}

function renderCalc(env = build().env) {
  const [a, b] = st.calc, A = env[a], B = env[b];
  const rows = !A || !B ? [['Bitte zwei gültige Objekte wählen.', '']] : a === b ? [['Bitte zwei verschiedene Objekte wählen.', '']] : relate(A, B, a, b);
  $('#d-calc-out').replaceChildren(el('table', {}, ...rows.map(([k, v]) => el('tr', {}, v === '' ? el('td', { colSpan: 2, className: 'd-verdict', textContent: k }) : el('th', { textContent: k }), ...(v === '' ? [] : [el('td', { textContent: v })])))));
}

function changed(full = true) {
  save();
  if (full) renderObjs();
  else {
    const { env, errors } = build();
    document.querySelectorAll('#d-objs .d-obj').forEach((div, i) => {
      const o = st.objs[i], info = div.querySelector('.d-info');
      info.textContent = errors[o.name] || describe(o, env);
      info.className = errors[o.name] ? 'd-info err' : 'd-info';
    });
    renderCalc(env);
  }
  draw();
}

function nextName(type) {
  const used = new Set(st.objs.map((o) => o.name));
  const pool = { Punkt: 'ABCDEFGHPQRS', Vektor: 'uvwabc', Gerade: 'ghkl', Ebene: 'EFGHT' }[type];
  for (let r = 0; r < 9; r++) for (const ch of pool) { const n = r ? ch + r : ch; if (!used.has(n)) return n; }
  return type + st.objs.length;
}

export function initGeo(caseval) {
  ce = caseval;
  load();
  canvas = $('#d-canvas'); ctx = canvas.getContext('2d');
  setupPointer();
  new ResizeObserver(() => draw()).observe(canvas);
  const bar = $('#view-geo .toolbar');
  for (const t of ['Punkt', 'Vektor', 'Gerade', 'Ebene']) {
    const b = el('button', { textContent: '+ ' + t });
    b.onclick = () => {
      const o = { type: t, name: nextName(t), a: '', b: '', c: '' };
      if (t === 'Ebene') Object.assign(o, { form: 'Koordinatenform', eq: '' });
      st.objs.push(o); changed();
      document.querySelector('#d-objs .d-obj:last-child input:not(.d-name)')?.focus();
    };
    bar.append(b);
  }
  const reset = el('button', { textContent: 'Ansicht', title: 'Ansicht zurücksetzen' });
  reset.onclick = () => { st.view = { yaw: -0.6, pitch: 0.35, zoom: 1 }; draw(); save(); };
  bar.append(reset);
  renderObjs();
}
export const redrawGeo = () => draw();
