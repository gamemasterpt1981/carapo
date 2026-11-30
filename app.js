/* Carapô — interface, computador e ligação ponto a ponto (PeerJS / WebRTC). */
(() => {
  'use strict';
  const E = window.Crapete;
  const $ = (id) => document.getElementById(id);
  const PEER_PREFIX = 'crapete-fam-';
  const PEER_OPTS = { debug: 1 }; // usa os STUN/TURN por omissão do PeerJS

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* idem */ } },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function rid(n) {
    const a = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    for (const x of crypto.getRandomValues(new Uint8Array(n))) s += a[x % a.length];
    return s;
  }

  let G = null;   // sessão atual {id, mode:'ai'|'host'|'guest', me, st, peer, conn, ...}
  let sel = null; // monte selecionado (origem)
  let aiTimer = null;
  let toastTimer = null;
  let wakeLock = null;

  /* ---------- utilitários de ecrã ---------- */
  function show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; }
  const current = () => [...document.querySelectorAll('.screen')].find((s) => !s.hidden)?.id;
  function toast(t, ms) {
    const el = $('toast');
    el.textContent = t; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 2600);
  }
  function setNet(s) { $('netDot').className = s || ''; }
  function closeDlg(id) { const d = $(id); if (d.open) d.close(); }

  /* ---------- jogos guardados ---------- */
  const games = () => LS.get('crapete.games', []);
  function saveIndex(rec) {
    const old = games().find((x) => x.id === rec.id) || {};
    const g = games().filter((x) => x.id !== rec.id);
    g.unshift(Object.assign(old, rec, { t: Date.now() }));
    LS.set('crapete.games', g.slice(0, 20));
  }
  function removeGame(id) {
    LS.set('crapete.games', games().filter((x) => x.id !== id));
    LS.del('crapete.g.' + id); LS.del('crapete.h.' + id); LS.del('crapete.tok.' + id);
  }
  function persist() {
    if (!G) return;
    if (G.mode !== 'guest' && G.st) LS.set('crapete.g.' + G.id, G.st);
    const opp = G.st ? G.st.names[1 - G.me] : '';
    saveIndex({ id: G.id, mode: G.mode, opp, over: !!(G.st && G.st.winner !== null) });
  }
  const myName = () => (LS.get('crapete.name', '') || '').trim();

  /* ---------- navegação (o #id na barra de endereço é o jogo) ---------- */
  function leave() {
    clearTimeout(aiTimer); aiTimer = null;
    if (G && G.peer) { const p = G.peer; G.peer = null; try { p.destroy(); } catch (e) { /* já fechado */ } }
    G = null; sel = null;
    setNet('');
    for (const d of ['menu', 'end', 'rules']) closeDlg(d);
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  }

  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (G && G.id === id) return;
    leave();
    if (!id) return renderHome();
    const rec = games().find((x) => x.id === id);
    if (rec && rec.mode === 'ai') {
      const st = LS.get('crapete.g.' + id, null);
      if (!st) { removeGame(id); location.hash = ''; return; }
      G = { id, mode: 'ai', me: 0, st };
      return openGame();
    }
    if (rec && rec.mode === 'host') return resumeHost(id);
    // convidado
    G = { id, mode: 'guest', me: 1, st: null };
    if (rec && myName()) return startGuest();
    show('join');
    $('joinName').value = myName();
    $('joinStatus').textContent = '';
  }

  /* ---------- entrada ---------- */
  function renderHome() {
    show('home');
    $('myName').value = myName();
    const list = games();
    $('gamesBox').hidden = !list.length;
    $('gamesList').innerHTML = list.map((g) => {
      const who = g.mode === 'ai' ? 'Contra o computador' : g.opp ? 'Com ' + esc(g.opp) : 'Convite ainda não aceite';
      const when = new Date(g.t).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      return `<li><button class="go" data-id="${esc(g.id)}">${who}<small>${g.over ? 'Terminado · ' : ''}${when}</small></button>` +
        `<button class="del" data-del="${esc(g.id)}" aria-label="Apagar">✕</button></li>`;
    }).join('');
  }
  function needName(inputId) {
    const n = $(inputId).value.trim();
    if (!n) { toast('Escreve o teu nome primeiro.'); $(inputId).focus(); return null; }
    LS.set('crapete.name', n);
    return n;
  }

  function startAI() {
    const name = needName('myName'); if (!name) return;
    const id = 'ai-' + rid(6);
    G = { id, mode: 'ai', me: 0, st: E.newGame({ names: [name, 'Computador'] }) };
    persist();
    location.hash = id;
    openGame();
  }

  /* ---------- anfitrião ---------- */
  function createInvite() {
    const name = needName('myName'); if (!name) return;
    if (!window.Peer) return toast('Sem internet: não foi possível preparar o convite.');
    const id = rid(12);
    G = { id, mode: 'host', me: 0, st: null, guestToken: null, rule: false, hostName: name };
    saveHostMeta();
    persist();
    location.hash = id;
    showInvite();
    startPeerHost();
  }
  function saveHostMeta() { LS.set('crapete.h.' + G.id, { guestToken: G.guestToken, rule: G.rule, hostName: G.hostName }); }
  function resumeHost(id) {
    const meta = LS.get('crapete.h.' + id, {});
    G = Object.assign({ id, mode: 'host', me: 0, st: LS.get('crapete.g.' + id, null), guestToken: null, rule: true, hostName: myName() || 'Anfitrião' }, meta);
    if (G.st) openGame(); else showInvite();
    startPeerHost();
  }
  const inviteUrl = () => location.origin + location.pathname + '#' + G.id;
  function showInvite() {
    show('invite');
    const url = inviteUrl();
    $('inviteUrl').value = url;
    if (window.qrcode) {
      const q = window.qrcode(0, 'M'); q.addData(url); q.make();
      $('qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } else $('qr').textContent = '(sem QR — usa o link)';
    hostStatus();
  }
  function hostStatus(t) {
    if (!G || G.mode !== 'host') return;
    $('inviteStatus').textContent = t || (G.conn && G.conn.open ? 'Ligado a ' + G.st.names[1] + '.' :
      G.peerReady ? 'À espera que a outra pessoa abra o link… (deixa esta página aberta)' : 'A ligar…');
  }

  function startPeerHost() {
    const g = G;
    if (!window.Peer) { setNet('off'); hostStatus('Sem internet.'); return; }
    const peer = new window.Peer(PEER_PREFIX + g.id, PEER_OPTS);
    g.peer = peer; g.peerReady = false;
    setNet('wait');
    const mine = () => G === g && g.peer === peer;
    const restart = (ms) => setTimeout(() => { if (mine()) { try { peer.destroy(); } catch (e) { /* */ } startPeerHost(); } }, ms);
    peer.on('open', () => { if (!mine()) return; g.peerReady = true; setNet(g.conn && g.conn.open ? 'on' : 'wait'); hostStatus(); });
    peer.on('connection', (c) => {
      c.on('data', (d) => { if (mine()) hostData(g, c, d); });
      c.on('close', () => {
        if (!mine() || g.conn !== c) return;
        g.conn = null; setNet('wait'); hostStatus();
        if (g.st) toast(g.st.names[1] + ' saiu do jogo. Quando voltar a abrir o link, continua.');
      });
    });
    peer.on('disconnected', () => { if (mine() && !peer.destroyed) setTimeout(() => { if (mine() && peer.disconnected) try { peer.reconnect(); } catch (e) { restart(100); } }, 1500); });
    peer.on('error', (e) => {
      if (!mine()) return;
      if (e.type === 'unavailable-id') { hostStatus('A recuperar o jogo…'); restart(3000); }
      else if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(e.type)) { setNet('off'); hostStatus('Sem ligação ao servidor, a tentar de novo…'); restart(4000); }
      else console.warn('peer', e.type, e);
    });
  }

  function hostData(g, c, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      if (g.guestToken && d.token !== g.guestToken) { c.send({ t: 'reject' }); setTimeout(() => c.close(), 500); return; }
      const name = String(d.name || 'Convidado').slice(0, 16);
      if (!g.guestToken) { g.guestToken = d.token; saveHostMeta(); }
      if (g.conn && g.conn !== c) try { g.conn.close(); } catch (e) { /* */ }
      g.conn = c;
      if (!g.st) g.st = E.newGame({ names: [g.hostName, name], crapette: g.rule });
      else g.st.names[1] = name;
      persist();
      c.send({ t: 'state', st: g.st });
      setNet('on');
      toast(name + ' entrou no jogo.');
      if (current() !== 'game') openGame(); else render();
      return;
    }
    if (c !== g.conn || !g.st) return;
    if (d.t === 'act') {
      const r = E.apply(g.st, 1, d.act || {});
      if (r.ok) afterChange();
      else c.send({ t: 'state', st: g.st });
    } else if (d.t === 'rematch') {
      if (g.st.winner !== null) newRound();
    } else if (d.t === 'resign') {
      resign(1);
    }
  }
  function broadcast() {
    if (G && G.mode === 'host' && G.conn && G.conn.open) G.conn.send({ t: 'state', st: G.st });
  }

  /* ---------- convidado ---------- */
  function guestToken(id) {
    let t = LS.get('crapete.tok.' + id, null);
    if (!t) { t = rid(16); LS.set('crapete.tok.' + id, t); }
    return t;
  }
  function joinStatus(t) { $('joinStatus').textContent = t; if (current() === 'game' && t) $('msg').innerHTML = esc(t); }
  function startGuest() {
    if (!window.Peer) { show('join'); return joinStatus('Sem internet: não foi possível ligar.'); }
    show('join');
    $('joinName').value = myName();
    joinStatus('A ligar…');
    saveIndex({ id: G.id, mode: 'guest', opp: (games().find((x) => x.id === G.id) || {}).opp || '' });
    connectGuest();
  }
  function connectGuest() {
    const g = G;
    const peer = new window.Peer(PEER_OPTS);
    g.peer = peer;
    setNet('wait');
    const mine = () => G === g && g.peer === peer && !g.dead;
    const retry = () => {
      if (!mine() || g.retrying) return;
      g.retrying = true; setNet('off');
      setTimeout(() => { g.retrying = false; if (!mine()) return; try { peer.destroy(); } catch (e) { /* */ } connectGuest(); }, 4000);
    };
    peer.on('open', () => {
      if (!mine()) return;
      const c = peer.connect(PEER_PREFIX + g.id, { reliable: true });
      g.conn = c;
      const to = setTimeout(() => { if (mine() && !c.open) { joinStatus('Não consegui ligar. A tentar de novo…'); retry(); } }, 15000);
      c.on('open', () => { clearTimeout(to); if (!mine()) return; c.send({ t: 'hello', name: myName() || 'Convidado', token: guestToken(g.id) }); setNet('on'); joinStatus('Ligado! A preparar o jogo…'); });
      c.on('data', (d) => { if (mine()) guestData(g, d); });
      c.on('close', () => { if (!mine()) return; joinStatus('Ligação perdida, a tentar de novo…'); retry(); });
    });
    peer.on('error', (e) => {
      if (!mine()) return;
      if (e.type === 'peer-unavailable') joinStatus('O jogo não está aberto do outro lado. Pede para abrirem o Carapô… (a tentar de novo)');
      else joinStatus('Problema de ligação, a tentar de novo…');
      retry();
    });
  }
  function guestData(g, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'state') {
      const was = g.st;
      g.st = d.st;
      persist();
      if (was && was.winner !== null && d.st.winner === null) { closeDlg('end'); sel = null; }
      if (current() !== 'game') openGame(); else render();
    } else if (d.t === 'reject') {
      g.dead = true; setNet('off');
      show('join');
      joinStatus('Este jogo já tem dois jogadores.');
    }
  }

  /* ---------- ações ---------- */
  function doAction(act) {
    const st = G.st;
    if (G.mode === 'guest' && !(G.conn && G.conn.open)) { toast('Sem ligação ao outro jogador.'); return; }
    const r = E.apply(st, G.me, act);
    if (!r.ok) { toast(r.err); return; }
    sel = null;
    if (G.mode === 'guest') { G.conn.send({ t: 'act', act }); render(); } else afterChange();
  }
  function afterChange() { persist(); broadcast(); render(); scheduleAI(); }
  function newRound() {
    const st = G.st;
    G.st = E.newGame({ names: st.names, crapette: st.rule });
    sel = null; closeDlg('end');
    afterChange();
  }
  function resign(p) {
    const st = G.st;
    if (!st || st.winner !== null) return;
    st.winner = 1 - p; st.seq++;
    st.last = { p, a: 'resign', text: st.names[p] + ' desistiu.' };
    afterChange();
  }

  /* ---------- computador ---------- */
  // precisão do computador: % de jogadas possíveis que ele vê
  const aiAcc = () => LS.get('crapete.aiacc', 80);
  function scheduleAI() {
    if (!G || G.mode !== 'ai' || aiTimer) return;
    const st = G.st;
    if (st.winner !== null) return;
    if (st.turn === 1) {
      const acc = aiAcc() / 100;
      const act = E.aiAction(st, 1, acc);
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (!G || G.st !== st || st.turn !== 1 || st.winner !== null) return;
        E.apply(st, 1, E.aiAction(st, 1, acc));
        afterChange();
      }, act.a === 'draw' ? 550 : 800);
    }
  }

  /* ---------- tabuleiro ---------- */
  function openGame() {
    show('game');
    $('mInvite').hidden = G.mode !== 'host';
    if (G.mode === 'ai') setNet('');
    if ('wakeLock' in navigator && !wakeLock) navigator.wakeLock.request('screen').then((w) => { wakeLock = w; }).catch(() => {});
    render();
    scheduleAI();
  }

  let geo = { cw: 52, ch: 73, gap: 5, sideW: 120 };
  function layout() {
    const board = $('board');
    const bw = Math.min(window.innerWidth, 720) - 16;
    const bh = board.clientHeight || window.innerHeight - 120;
    const cwW = (bw - 14) / 6.4;
    const cwH = (bh - 2 * 18 - 100) / ((6 + 2 * 0.25) * 1.4); // carta virada 25% maior
    const cw = Math.floor(Math.max(28, Math.min(cwW, cwH, 92)));
    const ch = Math.round(cw * 1.4);
    const gap = Math.max(3, Math.round(cw * 0.09));
    geo = { cw, ch, gap, sideW: (bw - 14 - 2 * cw - 4 * gap) / 2 };
    const s = document.documentElement.style;
    s.setProperty('--cw', cw + 'px'); s.setProperty('--ch', ch + 'px'); s.setProperty('--gap', gap + 'px');
  }

  function cardHtml(c, style, cls) {
    if (!c) return '';
    return `<div class="card${E.isRed(c) ? ' red' : ''}${cls ? ' ' + cls : ''}" style="${style || ''}">${CardArt.face(c, E.RANK[c.r], cls === 'mir')}</div>`;
  }
  const backHtml = (d) => `<div class="card back d${d}"></div>`;
  const count = (n) => (n ? `<span class="count">${n}</span>` : '');

  function slot(ref, inner, lab, extra, wrapAttrs) {
    const empty = !inner;
    return `<div class="slotwrap"${wrapAttrs || ''}><div class="pile${empty ? ' empty' : ''}${extra ? ' ' + extra : ''}"${ref ? ` data-pile="${ref}"` : ''}>${inner || ''}</div><div class="plabel">${lab}</div></div>`;
  }

  function prow(p, opp) {
    const st = G.st, P = st.players[p];
    const topOf = (a) => a[a.length - 1];
    const R = slot('R' + p, P.reserve.length ? cardHtml(topOf(P.reserve)) + count(P.reserve.length) : '', 'Carapô');
    // monte acabado com cartas no descarte: botão «volta» para revirar o descarte
    const redo = !P.talon.length && P.discard.length ? `<div class="redeal${p === G.me ? ' mine' : ''}"><span>↻</span><small>volta</small></div>` : '';
    const T = slot('T' + p, P.talon.length ? backHtml(p) + count(P.talon.length) : redo, 'Monte');
    const active = st.turn === p && st.winner === null;
    // carta virada: espaço livre à parte, à direita (do ponto de vista de cada jogador), 25% maior
    const big = ` style="--cw:${Math.round(geo.cw * 1.25)}px;--ch:${Math.round(geo.ch * 1.25)}px" data-big="1"`;
    const D = slot(active && st.drawn ? 'D' : null, active && st.drawn ? cardHtml(st.drawn) : '', 'Virada', active && st.drawn ? '' : 'inactive', big);
    const W = slot('W' + p, P.discard.length ? cardHtml(topOf(P.discard)) + count(P.discard.length) : '', 'Descarte');
    // ordem: monte · descarte · carapô · (espaço) · virada — o adversário vê-se ao espelho
    return `<div class="prow ${opp ? 'opp' : 'me'}">${opp ? D + R + W + T : T + W + R + D}</div>`;
  }

  function sideHtml(i, left) {
    const a = G.st.tab[i];
    const { cw, sideW } = geo;
    const off = a.length > 1 ? Math.min(cw * 0.5, (sideW - cw) / (a.length - 1)) : 0;
    const cards = a.map((c, k) => cardHtml(c, `${left ? `left:auto;right:${k * off}px` : `left:${k * off}px`};z-index:${k}`, left ? 'mir' : '')).join('');
    return `<div class="side ${left ? 'L' : 'R'}${a.length ? '' : ' emptyk'}" data-pile="K${i}">${cards}</div>`;
  }

  function mid() {
    let h = '<div class="mid">';
    for (let i = 0; i < 4; i++) {
      const f = (n) => {
        const a = G.st.found[n], s = E.foundSuit(n);
        const inner = a.length ? cardHtml(a[a.length - 1]) : `<span class="fsuit${s === 'H' || s === 'D' ? ' red' : ''}">${E.SYM[s]}</span>`;
        return `<div class="pile fnd${a.length ? '' : ' empty'}" data-pile="F${n}">${inner}</div>`;
      };
      h += `<div class="mrow">${sideHtml(i, true)}${f(2 * i)}${f(2 * i + 1)}${sideHtml(4 + i, false)}</div>`;
    }
    return h + '</div>';
  }

  const pileEl = (ref) => $('board').querySelector(`[data-pile="${ref}"]`);
  const topCardEl = (ref) => { const e = pileEl(ref); const cs = e ? e.querySelectorAll('.card:not(.back)') : []; return cs[cs.length - 1] || null; };

  let lastFlashSeq = -1, lastEndSeq = -1;
  function render() {
    if (!G || !G.st || current() !== 'game') return;
    const st = G.st, me = G.me, op = 1 - me;
    layout();
    if (sel && (st.turn !== me || !E.top(st, sel) || st.winner !== null)) sel = null;
    $('board').innerHTML = prow(op, true) + mid() + prow(me, false);

    if (sel) {
      const c = topCardEl(sel); if (c) c.classList.add('sel');
      if (LS.get('crapete.hints', false)) for (const t of E.targets(st, me, sel)) { const e = pileEl(t); if (e) e.classList.add('tgt'); }
    }
    if (st.last && st.last.dst && st.last.p !== me && st.seq !== lastFlashSeq) {
      lastFlashSeq = st.seq;
      const c = topCardEl(st.last.dst); if (c) c.classList.add('flash');
    }

    const mine = st.turn === me && st.winner === null;
    const ti = $('turnInfo');
    ti.className = mine ? 'mine' : '';
    ti.textContent = st.winner === -1 ? 'Empate' : st.winner !== null ? 'Fim do jogo' : mine ? 'A tua vez · contra ' + st.names[op] : 'Vez de ' + st.names[op];

    let m = '';
    if (st.last && (st.last.p !== me || st.last.a === 'crapette' || st.last.a === 'draw-game')) m = `<b>${esc(st.last.text)}</b><br>`;
    if (st.winner === null) {
      if (mine) {
        if (st.drawn) m += 'Joga a carta virada ou toca no teu <b>descarte</b> para passar a vez.';
        else if (E.canPass(st, me)) m += 'Já não tens monte: joga o que puderes e passa a vez.';
        else m += 'Joga as tuas cartas ou toca no teu <b>monte</b> para virar uma.';
      } else if (G.mode === 'guest' && !(G.conn && G.conn.open)) m += 'Sem ligação…';
      else m += 'Vez de ' + esc(st.names[op]) + '…';
    }
    $('msg').innerHTML = m;

    $('btnPass').hidden = !(st.winner === null && E.canPass(st, me));

    if (st.winner !== null && lastEndSeq !== st.seq) {
      lastEndSeq = st.seq;
      $('endTitle').textContent = st.winner === -1 ? 'Empate — jogo bloqueado' : st.winner === me ? 'Ganhaste! 🎉' : 'Ganhou ' + st.names[st.winner];
      closeDlg('menu');
      setTimeout(() => { if (G && G.st === st && st.winner !== null && !$('end').open) $('end').showModal(); }, 600);
    }
  }

  /* ---------- toques e arrastar ---------- */
  function isSource(ref) {
    const st = G.st, me = G.me;
    if (st.turn !== me || st.winner !== null) return false;
    if (st.drawn) return ref === 'D';
    return (ref[0] === 'K' || E.ownSources(st, me).includes(ref)) && !!E.top(st, ref);
  }
  function tap(ref) {
    const st = G.st, me = G.me;
    if (st.winner !== null) return;
    if (st.turn !== me) { if (ref) toast('Espera pela tua vez.'); return; }
    if (sel && ref) {
      if (ref === sel) {
        const f = E.targets(st, me, sel).find((t) => t[0] === 'F');
        if (f) return doAction({ a: 'move', src: sel, dst: f });
        sel = null; return render();
      }
      if (E.canMove(st, me, sel, ref)) return doAction({ a: 'move', src: sel, dst: ref });
    }
    if (ref === 'T' + me) {
      if (E.canDraw(st, me) || (!st.drawn && E.openSpot(st, me))) return doAction({ a: 'draw' });
      if (st.drawn) toast('Primeiro joga a carta virada ou põe-na no teu descarte.');
      return;
    }
    if (ref === 'W' + me && st.drawn) return doAction({ a: 'move', src: 'D', dst: 'W' + me });
    if (ref && isSource(ref)) { sel = ref; return render(); }
    if (st.drawn && ref && (ref === 'R' + me || ref[0] === 'K')) toast('Depois de virar, só podes jogar a carta virada ou pousá-la no descarte.');
    if (sel) { sel = null; render(); }
  }

  let press = null;
  function onDown(e) {
    if (!G || !G.st || press) return;
    const pe = e.target.closest('[data-pile]');
    const ref = pe ? pe.dataset.pile : null;
    press = { ref, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null };
  }
  function onMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (!press.ghost) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8 || !press.ref || !isSource(press.ref)) return;
      sel = press.ref; render();
      const c = topCardEl(sel);
      if (!c) return;
      const r = c.getBoundingClientRect();
      const gh = c.cloneNode(true);
      gh.classList.remove('sel'); gh.classList.add('drag');
      gh.style.left = r.left + 'px'; gh.style.top = r.top + 'px'; gh.style.right = 'auto';
      document.body.appendChild(gh);
      c.style.visibility = 'hidden';
      press.ghost = gh; press.dx = press.x - r.left; press.dy = press.y - r.top;
    }
    press.ghost.style.left = e.clientX - press.dx + 'px';
    press.ghost.style.top = e.clientY - press.dy + 'px';
  }
  function onUp(e) {
    if (!press || e.pointerId !== press.id) return;
    const p = press; press = null;
    if (!p.ghost) return tap(p.ref);
    p.ghost.remove();
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const pe = under && under.closest('[data-pile]');
    const ref = pe && pe.dataset.pile;
    if (ref && ref !== sel && E.canMove(G.st, G.me, sel, ref)) doAction({ a: 'move', src: sel, dst: ref });
    else { sel = null; render(); }
  }
  function onCancel() { if (press && press.ghost) press.ghost.remove(); press = null; render(); }

  /* ---------- ligações dos botões ---------- */
  function bind() {
    const board = $('board');
    board.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    $('myName').addEventListener('input', () => LS.set('crapete.name', $('myName').value.trim()));
    $('btnAI').onclick = startAI;
    $('btnInvite').onclick = createInvite;
    $('gamesList').onclick = (e) => {
      const go = e.target.closest('[data-id]'), del = e.target.closest('[data-del]');
      if (go) location.hash = go.dataset.id;
      if (del && confirm('Apagar este jogo da lista?')) { removeGame(del.dataset.del); renderHome(); }
    };
    $('btnRules1').onclick = () => $('rules').showModal();
    $('rClose').onclick = () => $('rules').close();

    $('btnCopy').onclick = () => { navigator.clipboard?.writeText($('inviteUrl').value).then(() => toast('Link copiado.'), () => { $('inviteUrl').select(); }); };
    $('btnShare').onclick = () => {
      const url = inviteUrl();
      if (navigator.share) navigator.share({ title: 'Carapô', text: G.hostName + ' convida-te para uma partida de Carapô:', url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast('Link copiado — cola-o no WhatsApp ou SMS.'));
    };
    $('btnInviteBack').onclick = () => { if (G && G.st) openGame(); else location.hash = ''; };

    $('btnJoin').onclick = () => { if (needName('joinName')) startGuest(); };
    $('btnJoinBack').onclick = () => { location.hash = ''; };

    $('btnMenu').onclick = () => $('menu').showModal();
    $('mClose').onclick = () => $('menu').close();
    const showAcc = () => { $('accVal').textContent = aiAcc() + '%'; $('optAcc').value = aiAcc(); };
    $('optAcc').oninput = () => { LS.set('crapete.aiacc', +$('optAcc').value); showAcc(); };
    showAcc();
    for (const id of ['optHints', 'mHints']) {
      $(id).checked = LS.get('crapete.hints', false);
      $(id).onchange = () => { LS.set('crapete.hints', $(id).checked); $('optHints').checked = $('mHints').checked = $(id).checked; render(); };
    }
    $('mRules').onclick = () => { $('menu').close(); $('rules').showModal(); };
    $('mHome').onclick = () => { location.hash = ''; };
    $('mInvite').onclick = () => { $('menu').close(); showInvite(); };
    $('mResign').onclick = () => {
      $('menu').close();
      if (!G.st || G.st.winner !== null || !confirm('Desistir deste jogo?')) return;
      if (G.mode === 'guest') { if (G.conn && G.conn.open) G.conn.send({ t: 'resign' }); else toast('Sem ligação.'); }
      else resign(G.me);
    };
    $('btnPass').onclick = () => doAction({ a: 'pass' });
    $('eAgain').onclick = () => {
      $('end').close();
      if (G.mode === 'guest') { if (G.conn && G.conn.open) { G.conn.send({ t: 'rematch' }); toast('A começar novo jogo…'); } else toast('Sem ligação.'); }
      else newRound();
    };
    $('eHome').onclick = () => { location.hash = ''; };

    window.addEventListener('hashchange', route);
    window.addEventListener('resize', () => render());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !G || !G.peer) return;
      if (G.mode === 'host' && (G.peer.destroyed || G.peer.disconnected)) { try { G.peer.destroy(); } catch (e) { /* */ } startPeerHost(); }
      if (G.mode === 'guest' && !(G.conn && G.conn.open) && !G.retrying && !G.dead) { try { G.peer.destroy(); } catch (e) { /* */ } connectGuest(); }
      if (current() === 'game' && 'wakeLock' in navigator) navigator.wakeLock.request('screen').then((w) => { wakeLock = w; }).catch(() => {});
    });
  }

  bind();
  route();
})();
