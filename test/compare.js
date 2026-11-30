// Computador novo (com procura) contra o antigo (guloso), ambos a 100%
const E = require('../engine.js');
const N = +process.argv[2] || 200;
let w = { novo: 0, antigo: 0, empate: 0, aberto: 0 }, errs = 0, maxMs = 0, totMs = 0, calls = 0;
for (let g = 0; g < N; g++) {
  const st = E.newGame({ names: ['novo', 'antigo'] });
  const newIs = g % 2; // alterna lados
  let n = 0;
  while (st.winner === null && n < 20000) {
    const p = st.turn;
    const t0 = Date.now();
    const act = p === newIs ? E.aiAction(st, p, 1) : E.aiGreedy(st, p, 1);
    const ms = Date.now() - t0;
    if (p === newIs) { maxMs = Math.max(maxMs, ms); totMs += ms; calls++; }
    const r = E.apply(st, p, act);
    if (!r.ok) { errs++; console.log('ERR', r.err, act); break; }
    n++;
  }
  if (st.winner === null) w.aberto++;
  else if (st.winner === -1) w.empate++;
  else w[st.winner === newIs ? 'novo' : 'antigo']++;
}
console.log(w, { errs, msMedio: (totMs / calls).toFixed(1), msMax: maxMs });
