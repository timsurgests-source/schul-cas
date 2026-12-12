// Verbindung zum Rechenkern im Hintergrund-Thread (cas-worker.js). GPL-3.0-or-later.
// Alle Module rufen cas()/casMany() auf und warten auf die Antwort; die Oberfläche bleibt dabei bedienbar.

const CANCELLED = 'Error: Abgebrochen';
let worker = null, ready = null, seq = 0;
const pending = new Map(); // id -> {resolve, cmds}
const blocked = new Set(); // abgebrochene Befehle nicht sofort wieder starten (z. B. beim Neuzeichnen)
const memory = []; // Definitionen, die nach einem Abbruch neu eingespielt werden
let setup = []; // Moduseinstellungen (Winkel, komplex)
let busyTimer = null;
const listeners = { busy: () => {}, restarted: () => {} };

function start() {
  worker = new Worker(new URL('./cas-worker.js', import.meta.url), { type: 'module' });
  ready = new Promise((resolve, reject) => {
    worker.onmessage = (e) => {
      if (e.data.ready) { resolve(); worker.onmessage = onResult; return; }
    };
    worker.onerror = (e) => reject(e);
  });
  return ready;
}

function onResult(e) {
  const p = pending.get(e.data.id);
  if (!p) return;
  pending.delete(e.data.id);
  p.resolve(e.data.results);
  updateBusy();
}

function updateBusy() {
  clearTimeout(busyTimer);
  if (!pending.size) { listeners.busy(false); return; }
  busyTimer = setTimeout(() => { if (pending.size) listeners.busy(true); }, 600);
}

export async function startCas() {
  await start();
}

export async function casMany(cmds) {
  await ready;
  if (cmds.some((c) => blocked.has(c))) return cmds.map(() => CANCELLED);
  return post(cmds);
}
function post(cmds) {
  const id = ++seq;
  const res = new Promise((resolve) => pending.set(id, { resolve, cmds }));
  worker.postMessage({ id, cmds });
  updateBusy();
  return res;
}
export const cas = async (cmd) => (await casMany([cmd]))[0];

// Einstellungen, die nach einem Neustart wieder gelten sollen
export function setModes(cmds) { setup = cmds; return casMany(cmds); }
export function remember(cmd) {
  blocked.clear(); // nach neuen Definitionen darf alles wieder gerechnet werden
  if (/^\s*restart\s*$/.test(cmd)) memory.length = 0;
  else memory.push(cmd);
}

// Laufende Rechnung abbrechen: Thread beenden, neu starten, Definitionen wieder einspielen
export async function cancel() {
  worker.terminate();
  const running = pending.values().next().value; // der Thread rechnet die Aufträge der Reihe nach ab
  if (running) for (const c of running.cmds) blocked.add(c);
  for (const [, p] of pending) p.resolve(p.cmds.map(() => CANCELLED));
  pending.clear();
  updateBusy();
  // Erst wenn Einstellungen und Definitionen wieder eingespielt sind, gilt der Kern als bereit.
  ready = start().then(() => post([...setup, ...memory]));
  await ready;
  listeners.restarted();
}

export function on(event, fn) { listeners[event] = fn; }
export const isCancelled = (s) => s === CANCELLED;
export const isBlocked = (cmd) => blocked.has(cmd);
