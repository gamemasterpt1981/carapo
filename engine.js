/* Carapô — motor do jogo (regras + computador). Sem dependências; corre no browser e no node. */
(function (root) {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const RANK = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const isRed = (c) => c.s === 'H' || c.s === 'D';
  const label = (c) => RANK[c.r] + SYM[c.s];
  // Bases: cada fila do meio tem um naipe, com duas bases lado a lado (F0-F1 ♠, F2-F3 ♥, F4-F5 ♣, F6-F7 ♦)
  const FOUND_SUITS = ['S', 'H', 'C', 'D'];
  const foundSuit = (i) => FOUND_SUITS[Math.floor(i / 2)];

  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* Montes:  R<p> carapô (reserva) · T<p> monte (fechado) · W<p> descarte · D carta virada (do jogador da vez)
              F0..F7 bases (centro) · K0..K7 colunas (K0-3 à esquerda, K4-7 à direita) */
  function newGame(opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    const st = {
      v: 1,
      names: opts.names || ['Jogador 1', 'Jogador 2'],
      rule: opts.crapette === true, // regra «Crapette!» (desligada: a família não a usa)
      players: [],
      found: Array.from({ length: 8 }, () => []),
      tab: Array.from({ length: 8 }, () => []),
      turn: 0,
      drawn: null,
      crapette: null,
      winner: null,
      seq: 0,
      last: null,
    };
    for (let p = 0; p < 2; p++) {
      const deck = [];
      for (const s of SUITS) for (let r = 1; r <= 13; r++) deck.push({ s, r, d: p });
      shuffle(deck, rng);
      const reserve = deck.splice(0, 13);
      for (let i = 0; i < 4; i++) st.tab[p * 4 + i].push(deck.pop());
      st.players.push({ reserve, talon: deck, discard: [] });
    }
    const a = st.players[0].reserve[12].r, b = st.players[1].reserve[12].r;
    // começa quem tiver a carta virada do carapô mais baixa
    st.turn = b < a ? 1 : a < b ? 0 : (rng() < 0.5 ? 0 : 1);
    return st;
  }

  function pile(st, ref) {
    const t = ref[0], n = +ref.slice(1);
    switch (t) {
      case 'R': return st.players[n].reserve;
      case 'T': return st.players[n].talon;
      case 'W': return st.players[n].discard;
      case 'F': return st.found[n];
      case 'K': return st.tab[n];
      case 'D': return st.drawn ? [st.drawn] : [];
    }
    return null;
  }
  const top = (st, ref) => { const a = pile(st, ref); return a && a.length ? a[a.length - 1] : null; };

  // Montes próprios que se podem jogar: o carapô; o descarte (carta de cima) quando o carapô está vazio
  // ou quando não há casa aberta.
  function ownSources(st, p) {
    const P = st.players[p], s = [];
    if (P.reserve.length) s.push('R' + p);
    if (P.discard.length && (!P.reserve.length || !openSpot(st, p))) s.push('W' + p);
    return s;
  }

  // Depois de virar uma carta do monte, só essa carta se pode jogar (ou pousar no descarte).
  function sources(st, p) {
    if (st.drawn) return ['D'];
    const s = ownSources(st, p);
    for (let i = 0; i < 8; i++) s.push('K' + i);
    return s.filter((r) => top(st, r));
  }

  function fitsFound(st, card, i) {
    const t = top(st, 'F' + i);
    return t ? t.s === card.s && card.r === t.r + 1 : card.r === 1 && card.s === foundSuit(i);
  }

  // Pode o jogador p mover a carta de src para dst?
  function canMove(st, p, src, dst) {
    if (st.winner !== null || st.turn !== p || src === dst) return false;
    if (st.drawn ? src !== 'D' : !(src[0] === 'K' || ownSources(st, p).includes(src))) return false;
    const c = top(st, src);
    if (!c) return false;
    const t = dst[0], n = +dst.slice(1);
    const d = top(st, dst);
    switch (t) {
      case 'F': return fitsFound(st, c, n);
      case 'K': return !d || (d.r === c.r + 1 && isRed(d) !== isRed(c));
      case 'R':
      case 'W':
        if (n === p) return t === 'W' && src === 'D'; // a carta virada vai para o meu descarte (fim da vez)
        if (t === 'R' && !canLoadReserve(st, n)) return false;
        return !!d && d.s === c.s && Math.abs(d.r - c.r) === 1; // carregar o adversário
    }
    return false;
  }

  function targets(st, p, src) {
    const all = [];
    for (let i = 0; i < 8; i++) all.push('F' + i);
    for (let i = 0; i < 8; i++) all.push('K' + i);
    all.push('R' + (1 - p), 'W' + (1 - p), 'W' + p);
    return all.filter((d) => canMove(st, p, src, d));
  }

  // Há alguma carta que possa ir para as bases?
  function foundationMove(st, p) {
    for (const s of sources(st, p)) {
      const c = top(st, s);
      for (let i = 0; i < 8; i++) if (fitsFound(st, c, i)) return { a: 'move', src: s, dst: 'F' + i };
    }
    return null;
  }

  // Casa aberta = coluna vazia que o jogador consegue ocupar com uma carta sua (do carapô ou do descarte).
  // Cartas que só estão nas colunas não contam: sem carapô nem descarte, pode-se virar o monte.
  function openSpot(st, p) {
    if (!st.tab.some((a) => !a.length)) return false;
    const P = st.players[p];
    return P.reserve.length > 0 || P.discard.length > 0;
  }
  // Só se carrega o carapô de q se houver uma coluna vazia na mesa e q já tiver jogado uma carta do carapô.
  const canLoadReserve = (st, q) => !!st.players[q].usedR && st.tab.some((a) => !a.length);
  const canDraw = (st, p) => st.turn === p && !st.drawn && !openSpot(st, p) && (st.players[p].talon.length || st.players[p].discard.length);
  const canPass = (st, p) => st.turn === p && !st.drawn && !st.players[p].talon.length && !st.players[p].discard.length;

  function endTurn(st) {
    st.turn = 1 - st.turn;
    st.drawn = null;
    st.crapette = null;
  }

  function checkWin(st, p) {
    const P = st.players[p];
    if (!P.reserve.length && !P.talon.length && !P.discard.length && !(st.turn === p && st.drawn)) st.winner = p;
  }

  /* Jogo bloqueado = empate (winner -1). Há progresso quando entra uma carta nas bases ou quando um jogador
     chega ao menor número de cartas que já teve. Sem progresso, se cada jogador já virou o monte+descarte
     inteiro duas vezes, ninguém consegue avançar. */
  const ownCount = (st, q) => { const P = st.players[q]; return P.reserve.length + P.talon.length + P.discard.length + (st.turn === q && st.drawn ? 1 : 0); };
  function checkStuck(st, p, act) {
    const f = st.found.reduce((n, a) => n + a.length, 0);
    if (!st.idle) { st.idle = [0, 0]; st.minCnt = [999, 999]; st.fCount = 0; }
    let progress = f > st.fCount;
    st.fCount = f;
    for (let q = 0; q < 2; q++) { const c = ownCount(st, q); if (c < st.minCnt[q]) { st.minCnt[q] = c; progress = true; } }
    if (progress) { st.idle = [0, 0]; return; }
    if (act.a === 'draw' || act.a === 'pass') st.idle[p]++;
    const stuck = [0, 1].every((q) => st.idle[q] > 2 * (st.players[q].talon.length + st.players[q].discard.length) + 2);
    if (stuck) {
      st.winner = -1;
      if (st.drawn) { st.players[st.turn].discard.push(st.drawn); st.drawn = null; }
      st.last = { p: -1, a: 'draw-game', text: 'Jogo bloqueado: ninguém consegue avançar. Empate.' };
    }
  }

  // Aplica uma ação; devolve {ok, err}. Altera st.
  function apply(st, p, act) {
    const r = applyRaw(st, p, act);
    if (r.ok && st.winner === null) checkStuck(st, p, act);
    return r;
  }
  function applyRaw(st, p, act) {
    if (st.winner !== null) return { ok: false, err: 'O jogo acabou.' };
    const name = st.names[p];
    if (act.a === 'crapette') {
      if (!st.crapette || st.crapette.p !== st.turn || st.turn === p) return { ok: false, err: 'Já não dá para dizer Crapette.' };
      const q = st.turn;
      if (st.drawn) st.players[q].discard.push(st.drawn);
      endTurn(st);
      st.seq++;
      st.last = { p, a: 'crapette', text: name + ' disse «Crapette!» — ' + st.names[q] + ' não jogou para as bases.' };
      return { ok: true };
    }
    if (st.turn !== p) return { ok: false, err: 'Não é a tua vez.' };
    const missed = st.rule && foundationMove(st, p);
    if (act.a === 'move') {
      if (!canMove(st, p, act.src, act.dst)) {
        const q = +act.dst.slice(1);
        if (act.dst[0] === 'R' && q !== p && !canLoadReserve(st, q))
          return { ok: false, err: st.players[q].usedR ? 'Só podes carregar o carapô com uma coluna vazia na mesa.' : 'Só podes carregar o carapô depois de o dono já ter jogado uma carta dele.' };
        return { ok: false, err: 'Jogada inválida.' };
      }
      const c = act.src === 'D' ? st.drawn : pile(st, act.src).pop();
      if (act.src === 'D') st.drawn = null;
      pile(st, act.dst).push(c);
      if (act.src === 'R' + p) st.players[p].usedR = true;
      const toMine = act.dst === 'W' + p;
      const opp = 1 - p;
      let text = name + ': ' + label(c);
      if (act.dst === 'R' + opp || act.dst === 'W' + opp) st.players[p].atk = (st.players[p].atk || []).concat(c.s + c.r + '.' + c.d).slice(-6);
      if (act.dst[0] === 'F') text += ' para as bases';
      else if (act.dst === 'R' + opp) text += ' no carapô de ' + st.names[opp];
      else if (act.dst === 'W' + opp) text += ' no descarte de ' + st.names[opp];
      else if (toMine) text += ' para o descarte — fim da vez';
      else text += ' para uma coluna';
      st.last = { p, a: 'move', src: act.src, dst: act.dst, text };
      st.seq++;
      if (toMine) { endTurn(st); return { ok: true }; }
      st.crapette = missed && act.dst[0] !== 'F' ? { p, seq: st.seq } : null;
      checkWin(st, p);
      return { ok: true };
    }
    if (act.a === 'draw') {
      if (!st.drawn && st.turn === p && openSpot(st, p)) return { ok: false, err: 'Há uma casa aberta: ocupa a coluna vazia antes de virar o monte.' };
      if (!canDraw(st, p)) return { ok: false, err: 'Não podes virar carta agora.' };
      const P = st.players[p];
      if (!P.talon.length) { P.talon = P.discard.reverse(); P.discard = []; }
      st.drawn = P.talon.pop();
      st.seq++;
      st.last = { p, a: 'draw', text: name + ' virou ' + label(st.drawn) };
      st.crapette = missed ? { p, seq: st.seq } : null;
      return { ok: true };
    }
    if (act.a === 'pass') {
      if (!canPass(st, p)) return { ok: false, err: 'Ainda tens cartas para virar.' };
      st.seq++;
      st.last = { p, a: 'pass', text: name + ' passou a vez.' };
      endTurn(st);
      return { ok: true };
    }
    return { ok: false, err: 'Ação desconhecida.' };
  }

  /* ---------- Computador simples (antigo; fica para comparação nos testes) ---------- */
  function aiGreedy(st, p, acc, rng) {
    acc = acc == null ? 1 : acc;
    rng = rng || Math.random;
    const sees = () => acc >= 1 || rng() < acc;
    const opp = 1 - p;
    const mv = (src, dst) => ({ a: 'move', src, dst });
    const can = (src, dst) => canMove(st, p, src, dst) && sees();
    const srcs = sources(st, p);
    const mine = ownSources(st, p).concat(st.drawn ? ['D'] : []); // carapô, descarte, carta virada
    const kNon = [], kEmpty = [];
    for (let i = 0; i < 8; i++) (st.tab[i].length ? kNon : kEmpty).push('K' + i);

    // 1. bases
    for (const s of srcs) for (let i = 0; i < 8; i++) if (can(s, 'F' + i)) return mv(s, 'F' + i);
    // 2. carregar o adversário
    //    nunca do próprio descarte, e nunca com uma carta usada nos últimos 6 carregamentos (evita vaivém sem fim)
    const cid = (c) => c.s + c.r + '.' + c.d;
    const recent = st.players[p].atk || [];
    for (const s of mine.filter((x) => x[0] !== 'W').concat(srcs.filter((x) => x[0] === 'K' && pile(st, x).length > 1))) {
      if (recent.includes(cid(top(st, s)))) continue;
      for (const d of ['R' + opp, 'W' + opp]) if (can(s, d)) return mv(s, d);
    }
    // 3. cartas próprias para colunas (primeiro em cima de cartas, depois casa aberta)
    for (const s of mine) for (const d of kNon.concat(kEmpty)) if (can(s, d)) return mv(s, d);
    // 4. libertar uma coluna (se houver carta própria para a ocupar) ou destapar carta para as bases
    if (!st.drawn) {
      for (const s of kNon) {
        const a = pile(st, s);
        for (const d of kNon) {
          if (!canMove(st, p, s, d)) continue;
          if (a.length === 1 && mine.length && sees()) return mv(s, d);
          if (a.length > 1) {
            const under = a[a.length - 2];
            for (let i = 0; i < 8; i++) if (fitsFound(st, under, i) && sees()) return mv(s, d);
          }
        }
      }
    }
    // 5. obrigações
    if (st.drawn) return mv('D', 'W' + p);
    if (openSpot(st, p)) {
      for (const s of ownSources(st, p).concat(kNon.filter((k) => pile(st, k).length > 1)))
        if (canMove(st, p, s, kEmpty[0])) return mv(s, kEmpty[0]);
    }
    if (canDraw(st, p)) return { a: 'draw' };
    return { a: 'pass' };
  }

  /* ---------- Computador ----------
     Procura sequências de até AI_DEPTH jogadas dentro da vez (mexer colunas, juntar blocos, abrir casas,
     destapar cartas para o meio) e escolhe a que deixa o melhor resultado; faz a 1.ª jogada e volta a pensar.
     acc = precisão (0..1): cada jogada possível só é "vista" com esta probabilidade.
     As obrigações (ocupar a casa aberta, pousar a carta virada, virar) cumprem-se sempre. */
  const AI_DEPTH = 5, AI_NODES = 4000;
  const AI_TURN_MOVES = 60; // teto de jogadas por vez (segurança contra andar às voltas)
  let aiSeen = { st: null, turn: -1, seq: -1, keys: new Set(), moves: 0, bestV: -Infinity }; // memória da vez atual

  function stateKey(s) {
    const c = (x) => (x ? x.s + x.r + x.d : '-');
    let k = s.drawn ? c(s.drawn) : '_';
    for (const a of s.tab) k += '|' + a.length + c(a[a.length - 1]);
    for (const a of s.found) k += a.length;
    for (const P of s.players) k += '/' + P.reserve.length + '.' + P.discard.length;
    return k;
  }

  // valor de uma posição para o jogador p (quanto maior, melhor)
  function evaluate(s, p) {
    const P = s.players[p], O = s.players[1 - p];
    let v = 0;
    for (const a of s.found) v += 10 * a.length;                       // cartas no meio
    v -= 6 * P.reserve.length + 2 * P.discard.length + (s.drawn ? 2 : 0); // despachar as minhas, carapô primeiro
    v += 3 * O.reserve.length + 1 * O.discard.length;                    // carregar o adversário
    for (const a of s.tab) {
      if (!a.length) v += P.reserve.length || P.discard.length ? 4 : 1;  // casa aberta (para ocupar com o carapô)
      else for (let i = 0; i < 8; i++) if (fitsFound(s, a[a.length - 1], i)) { v += 3; break; } // carta pronta para o meio
    }
    return v;
  }

  function aiMoves(s, p, recent, sees) {
    const opp = 1 - p, out = [];
    const cid = (c) => c.s + c.r + '.' + c.d;
    for (const src of sources(s, p)) {
      const c = top(s, src), fromLen = src[0] === 'K' ? s.tab[+src.slice(1)].length : 0;
      const dsts = [];
      for (let i = 0; i < 8; i++) dsts.push('F' + i);
      for (let i = 0; i < 8; i++) dsts.push('K' + i);
      if (src[0] !== 'W' && !recent.includes(cid(c))) dsts.push('R' + opp, 'W' + opp); // carregar (nunca do próprio descarte)
      for (const d of dsts) {
        if (d[0] === 'K' && fromLen === 1 && !s.tab[+d.slice(1)].length) continue; // mudar uma carta sozinha de casa vazia para casa vazia
        // um Ás que pode ir para o meio vê-se sempre, seja qual for a precisão
        if (canMove(s, p, src, d) && ((d[0] === 'F' && c.r === 1) || sees())) out.push({ a: 'move', src, dst: d });
      }
    }
    return out;
  }
  function doRaw(s, m) {
    if (m.src[0] === 'R') { m.wasUsed = !!s.players[+m.src.slice(1)].usedR; s.players[+m.src.slice(1)].usedR = true; }
    const c = m.src === 'D' ? s.drawn : pile(s, m.src).pop();
    if (m.src === 'D') s.drawn = null;
    pile(s, m.dst).push(c);
  }
  function undoRaw(s, m) {
    if (m.src[0] === 'R') s.players[+m.src.slice(1)].usedR = m.wasUsed;
    const c = pile(s, m.dst).pop();
    if (m.src === 'D') s.drawn = c; else pile(s, m.src).push(c);
  }

  function aiAction(st, p, acc, rng) {
    acc = acc == null ? 1 : acc;
    rng = rng || Math.random;
    const sees = () => acc >= 1 || rng() < acc;
    if (aiSeen.st !== st || aiSeen.turn !== p || st.seq < aiSeen.seq || (st.last && st.last.p !== p)) aiSeen = { st, turn: p, seq: st.seq, keys: new Set(), moves: 0, bestV: -Infinity };
    aiSeen.seq = st.seq;
    if (st.last && st.last.p === p && st.last.a === 'draw') aiSeen.bestV = -Infinity; // carta nova: nova referência
    // Ás disponível vai logo para o meio (não depende da precisão)
    for (const src of sources(st, p)) {
      const c = top(st, src);
      if (c && c.r === 1) for (let i = 0; i < 8; i++) if (canMove(st, p, src, 'F' + i)) return { a: 'move', src, dst: 'F' + i };
    }
    const s = JSON.parse(JSON.stringify(st));
    const recent = st.players[p].atk || [];
    const base = evaluate(s, p);
    aiSeen.keys.add(stateKey(s));
    // só aceita sequências que deixem a posição melhor do que a melhor já conseguida nesta vez
    aiSeen.bestV = Math.max(aiSeen.bestV, base);
    let best = null, bestV = aiSeen.bestV, nodes = 0;
    const visited = new Set([stateKey(s)]);
    const dfs = (depth, first) => {
      const v = evaluate(s, p);
      if (first && v > bestV) { bestV = v; best = first; }
      if (depth === AI_DEPTH || nodes > AI_NODES) return;
      for (const m of aiMoves(s, p, recent, depth === 0 ? sees : () => true)) {
        doRaw(s, m);
        const k = stateKey(s);
        if (!visited.has(k) && !(depth === 0 && aiSeen.keys.has(k))) {
          visited.add(k); nodes++;
          dfs(depth + 1, first || m);
        }
        undoRaw(s, m);
      }
    };
    if (aiSeen.moves < AI_TURN_MOVES) dfs(0, null);
    if (best) {
      aiSeen.moves++;
      doRaw(s, best); aiSeen.keys.add(stateKey(s)); undoRaw(s, best);
      return best;
    }
    // obrigações
    if (st.drawn) return { a: 'move', src: 'D', dst: 'W' + p };
    if (openSpot(st, p)) {
      const empty = st.tab.findIndex((a) => !a.length);
      for (const src of ownSources(st, p).concat(st.tab.map((a, i) => (a.length > 1 ? 'K' + i : null)).filter(Boolean)))
        if (canMove(st, p, src, 'K' + empty)) return { a: 'move', src, dst: 'K' + empty };
    }
    if (canDraw(st, p)) return { a: 'draw' };
    return { a: 'pass' };
  }

  const api = { canLoadReserve, aiGreedy, applyRaw, ownSources, openSpot, foundSuit, newGame, apply, canMove, targets, top, pile, foundationMove, canDraw, canPass, aiAction, label, SYM, RANK, isRed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Crapete = api;
})(this);
