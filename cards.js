/* Carapô — desenho das cartas (SVG).
   Cartas numeradas com o número de naipes do valor (como os baralhos tradicionais),
   figuras de duas cabeças (Valete, Dama, Rei) em estilo clássico, desenhadas aqui. */
(function (root) {
  'use strict';
  const RED = '#c62828', BLACK = '#1b1b1b', BLUE = '#1f4fa0', GOLD = '#e3b23c', SKIN = '#f4cfa3', LINE = '#3a2a1a';

  // formas dos naipes numa caixa 100×100
  const SUIT_PATHS = {
    H: '<path d="M50 92C34 76 6 58 6 33 6 16 19 6 32 6c9 0 15 5 18 13C53 11 59 6 68 6c13 0 26 10 26 27 0 25-28 43-44 59z"/>',
    D: '<path d="M50 3 86 50 50 97 14 50z"/>',
    S: '<path d="M50 4C38 22 6 38 6 62c0 15 11 23 22 23 8 0 14-4 18-10-1 9-5 16-12 21h32c-7-5-11-12-12-21 4 6 10 10 18 10 11 0 22-8 22-23C94 38 62 22 50 4z"/>',
    C: '<circle cx="50" cy="27" r="20"/><circle cx="25" cy="58" r="20"/><circle cx="75" cy="58" r="20"/><path d="M45 50h10c0 22 4 34 13 46H32c9-12 13-24 13-46z"/>',
  };

  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${
    Object.keys(SUIT_PATHS).map((s) => `<symbol id="cs-${s}" viewBox="0 0 100 100">${SUIT_PATHS[s]}</symbol>`).join('')
  }</defs></svg>`;

  const isRed = (s) => s === 'H' || s === 'D';
  const pip = (s, cx, cy, size, flip) =>
    `<use href="#cs-${s}" x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}"${flip ? ` transform="rotate(180 ${cx} ${cy})"` : ''}/>`;

  // posições dos naipes (cartão 100×140), como nos baralhos tradicionais
  const L = 34, M = 50, R = 66, T = 24, B = 116, C = 70;
  const r4 = [T, T + (B - T) / 3, T + 2 * (B - T) / 3, B];
  const LAYOUT = {
    2: [[M, T], [M, B]],
    3: [[M, T], [M, C], [M, B]],
    4: [[L, T], [R, T], [L, B], [R, B]],
    5: [[L, T], [R, T], [M, C], [L, B], [R, B]],
    6: [[L, T], [R, T], [L, C], [R, C], [L, B], [R, B]],
    7: [[L, T], [R, T], [M, (T + C) / 2], [L, C], [R, C], [L, B], [R, B]],
    8: [[L, T], [R, T], [M, (T + C) / 2], [L, C], [R, C], [M, (C + B) / 2], [L, B], [R, B]],
    9: [...r4.flatMap((y) => [[L, y], [R, y]]), [M, C]],
    10: [...r4.flatMap((y) => [[L, y], [R, y]]), [M, (r4[0] + r4[1]) / 2], [M, (r4[2] + r4[3]) / 2]],
  };

  function pips(n, s) {
    const size = n <= 3 ? 22 : n >= 9 ? 16 : 17;
    return LAYOUT[n].map(([x, y]) => pip(s, x, y, size, y > C)).join('');
  }

  // meia figura (metade de cima); a de baixo é a mesma rodada 180°
  function half(r, s) {
    const red = isRed(s);
    const c1 = red ? RED : BLUE, c3 = red ? BLUE : RED;
    const st = `stroke="${LINE}" stroke-width=".6"`;
    let back = '', head = '', hand = '';
    if (r === 13) { // Rei: coroa, barba, espada
      hand = `<path d="M36 62V20" stroke="#8a8f98" stroke-width="2"/><path d="M32.5 60h7" stroke="${LINE}" stroke-width="1.6"/>`;
      head = `<path d="M43.6 30Q50 46 56.4 30Q50 37 43.6 30z" fill="#efe9dc" ${st}/>`
        + `<path d="M42 22V13l3.5 4.5L48 10l2 6 2-6 2.5 7.5L58 13v9z" fill="${GOLD}" ${st}/><circle cx="50" cy="19.5" r="1.3" fill="${c3}"/>`;
    } else if (r === 12) { // Dama: cabelo, tiara, flor
      back = `<ellipse cx="50" cy="29" rx="9.5" ry="11" fill="${GOLD}" ${st}/>`;
      hand = `<path d="M64 62Q62 52 64 40" stroke="#2e7d32" stroke-width="1.4" fill="none"/><circle cx="64" cy="38" r="3" fill="${c1}" ${st}/><circle cx="64" cy="38" r="1" fill="${GOLD}"/>`;
      head = `<path d="M44 21l2-5 2 3 2-4 2 4 2-3 2 5z" fill="${GOLD}" ${st}/>`;
    } else { // Valete: chapéu com pena, alabarda
      back = `<ellipse cx="50" cy="28" rx="8" ry="9" fill="#7a4a24"/>`;
      hand = `<path d="M64 69V14" stroke="#6b4a2a" stroke-width="1.5"/><path d="M64 9l2.6 6h-5.2z" fill="#8a8f98" ${st}/><path d="M64 18q5 1 5 5q-5-1-5-2" fill="#8a8f98" ${st}/>`;
      head = `<path d="M41.5 23Q50 11 58.5 23z" fill="${c1}" ${st}/><path d="M56 17q8-6 6 4q-3-4-6-2z" fill="${c3}" ${st}/>`;
    }
    const hx = r === 13 ? 36 : 64; // mão que segura a espada / flor / alabarda
    const sleeve = hx < 50
      ? `<path d="M31 49Q27 60 33 66L39 62Q35 57 37 50z" fill="${c3}" ${st}/>`
      : `<path d="M69 49Q73 60 67 66L61 62Q65 57 63 50z" fill="${c3}" ${st}/>`;
    const robe = `<path d="M28 70L30.5 49Q50 40 69.5 49L72 70z" fill="${c1}" ${st}/>`
      + `<path d="M44 45h12l2 25H42z" fill="${GOLD}" ${st}/>`
      + `<path d="M45.5 53h9M45 60h10M44.5 67h11" stroke="${c3}" stroke-width="1.6"/>`
      + `<path d="M30.5 49Q34 56 33 70M69.5 49Q66 56 67 70" stroke="${GOLD}" stroke-width="1.4" fill="none"/>`
      + `<ellipse cx="50" cy="44.5" rx="11" ry="3" fill="#fff" ${st}/>` + sleeve;
    const handDot = `<circle cx="${hx}" cy="63" r="2.6" fill="${SKIN}" ${st}/>`;
    const face = `<ellipse cx="50" cy="28" rx="6.5" ry="8" fill="${SKIN}" ${st}/>`
      + `<circle cx="47.6" cy="27" r=".8" fill="${LINE}"/><circle cx="52.4" cy="27" r=".8" fill="${LINE}"/>`
      + `<path d="M48.3 32.2h3.4" stroke="${RED}" stroke-width=".8"/>`;
    const emblem = `<g fill="${red ? RED : BLACK}">${pip(s, hx < 50 ? 69 : 31, 15, 9)}</g>`;
    const big = (x) => `<g transform="translate(50 31) scale(1.3) translate(-50 -28)">${x}</g>`;
    return robe + big(back + face + head) + hand + handDot + emblem;
  }

  function court(r, s) {
    const h = half(r, s);
    return `<rect x="24" y="8" width="52" height="124" rx="3" fill="#fbf3df" stroke="${isRed(s) ? RED : BLUE}" stroke-width="1.2"/>`
      + `<g>${h}</g><g transform="rotate(180 50 70)">${h}</g>`
      + `<path d="M24 70h52" stroke="${LINE}" stroke-width=".7"/>`;
  }

  // canto: valor + naipe; mir = canto à direita (colunas da esquerda)
  function index(lab, s, mir) {
    const x = mir ? 87 : 13;
    const fit = lab.length > 1 ? ` textLength="24" lengthAdjust="spacingAndGlyphs"` : '';
    const one = `<text x="${x}" y="27" text-anchor="middle" font-size="28" font-weight="700" font-family="system-ui,-apple-system,'Segoe UI',Roboto,sans-serif"${fit}>${lab}</text>${pip(s, x, 38, 15)}`;
    return `<g>${one}</g><g transform="rotate(180 50 70)">${one}</g>`;
  }

  function face(c, rankLabel, mir) {
    const col = isRed(c.s) ? RED : BLACK;
    let body;
    if (c.r === 1) body = pip(c.s, 50, 70, c.s === 'S' ? 50 : 40);
    else if (c.r <= 10) body = pips(c.r, c.s);
    else body = court(c.r, c.s);
    return `<svg class="face" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true"><g fill="${col}">${index(rankLabel, c.s, mir)}${c.r <= 10 ? body : ''}</g>${c.r > 10 ? body : ''}</svg>`;
  }

  root.CardArt = { face, DEFS };
})(typeof window !== 'undefined' ? window : globalThis);
