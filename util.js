// Gemeinsame Hilfsfunktionen. GPL-3.0-or-later.

// Giac versteht nur ASCII: griechische Buchstaben und Sonderzeichen vorher übersetzen
// (sonst kommen zerstückelte Zeichen zurück). KaTeX zeigt theta, sigma … wieder als θ, σ an.
const MAP = {
  'θ': 'theta', 'σ': 'sigma', 'μ': 'mu', 'π': 'pi', 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta',
  'λ': 'lambda', 'φ': 'phi', 'ω': 'omega', 'ε': 'epsilon', 'ρ': 'rho', 'τ': 'tau',
  '∞': 'inf', '·': '*', '×': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '≠': '!=',
  '²': '^2', '³': '^3', '√': 'sqrt', '„': '"', '“': '"', '”': '"', '’': "'", ' ': ' ',
};
export function asciiMath(s) {
  return String(s).replace(/[^\x00-\x7f]/g, (c) => MAP[c] ?? c);
}
