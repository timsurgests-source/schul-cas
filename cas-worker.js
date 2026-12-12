// Rechenkern im Hintergrund-Thread: nimmt Giac-Befehle entgegen und schickt die Ergebnisse zurück. GPL-3.0-or-later.
// giac.js erwartet ein window-Objekt (z. B. window.innerWidth für SVG-Ausgaben).
self.window = self;
self.innerWidth = 1080;

const { default: Giac } = await import('./giac/giac.js');
await new Promise((resolve) => { if (Giac.calledRun) resolve(); else Giac.onRuntimeInitialized = resolve; });
const caseval = Giac.cwrap('caseval', 'string', ['string']);

self.onmessage = (e) => {
  const { id, cmds } = e.data;
  const results = [];
  for (const c of cmds) {
    try { results.push(caseval(c)); } catch (err) { results.push('Error: ' + err); }
  }
  self.postMessage({ id, results });
};
self.postMessage({ ready: true });
