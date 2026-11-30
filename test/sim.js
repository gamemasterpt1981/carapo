const E = require('../engine.js');
let draws=0, wins=[0,0], stalls=0, totalActs=0, errs=0, crap=0;
const N = +process.argv[2] || 500;
for (let g=0; g<N; g++) {
  const st = E.newGame({names:['A','B']});
  let n=0;
  const count = () => st.players.reduce((s,P)=>s+P.reserve.length+P.talon.length+P.discard.length,0)+(st.drawn?1:0)+st.found.flat().length+st.tab.flat().length;
  while (st.winner===null && n<20000) {
    const p = st.turn;
    // sometimes opponent calls crapette
    if (st.crapette && st.crapette.p===p) { crap++; }
    const act = E.aiAction(st, p);
    const r = E.apply(st, p, act);
    if (!r.ok) { errs++; console.log('ERR', r.err, act); break; }
    if (count()!==104) { console.log('card count broken', count(), act); process.exit(1); }
    n++;
  }
  totalActs+=n;
  if (st.winner===null) stalls++; else if (st.winner===-1) draws++; else wins[st.winner]++;
}
console.log({N, wins, draws, stalls, avgActs: Math.round(totalActs/N), errs, crapetteViolations: crap});
