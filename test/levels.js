// Computador com precisão X (jogador 1) contra computador perfeito (jogador 0)
const E = require('../engine.js');
for (const acc of [1, 0.9, 0.8, 0.6, 0.4]) {
  let w = [0, 0], stall = 0, errs = 0;
  for (let g = 0; g < (+process.argv[2] || 300); g++) {
    const st = E.newGame({ names: ['A', 'B'] });
    let n = 0;
    while (st.winner === null && n < 20000) {
      const p = st.turn;
      const r = E.apply(st, p, E.aiAction(st, p, p === 1 ? acc : 1));
      if (!r.ok) { errs++; break; }
      n++;
    }
    if (st.winner === null) stall++; else w[st.winner]++;
  }
  console.log(`precisão ${acc * 100}%: ganha ${w[1]} de ${w[0] + w[1]} jogos acabados (${stall} empatados, ${errs} erros)`);
}
