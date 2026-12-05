// @ts-nocheck
/* Spider Solitaire with 1, 2 or 4 suits (the level is chosen on the title screen).
 * 104 cards in 10 columns. Build down in any suit; a run of one suit moves as a
 * group; a full King-to-Ace run of one suit leaves the table. Tap a card to move
 * it (and everything below it) to the best spot; tap the stock to deal a card to
 * every column. Clear all 8 runs to win. Classic scoring: 500, -1 a move, +100 a run. */
import type { Engine, EngineHooks } from "../shared/engine";
import { createTapGame, C, W, PX, PY, PW, PB } from "../shared/tapGameShell";

const COLS = 10, CW = 40, CH = 66, GAP = (PW - 8 - COLS * CW) / (COLS - 1);
const TOP = PY + 14, BAR = PB - 62;                     // columns live between TOP and BAR
const DOWN_OFF = 12, UP_OFF = 30;
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// Suits: spade, heart, club, diamond, on a 7 x 7 grid. On a screen with no red, the
// two "red" suits (hearts, diamonds) are drawn hollow and the black suits solid.
const SUITS = [
  ["...#...", "..###..", ".#####.", "#######", "##.#.##", "...#...", "..###.."],
  [".##.##.", "#..#..#", "#.....#", "#.....#", ".#...#.", "..#.#..", "...#..."],
  ["..###..", "..###..", "##.#.##", "#######", "##.#.##", "...#...", "..###.."],
  ["...#...", "..#.#..", ".#...#.", "#.....#", ".#...#.", "..#.#..", "...#..."],
];
const LEVELS = [1, 2, 4];
const colX = (i) => PX + 4 + i * (CW + GAP);

export function createSpiderEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
  let ctx = null;
  let suits = 1;
  try { const v = +(localStorage.getItem('ra-spider-suits') || 1); if (LEVELS.includes(v)) suits = v; } catch (e) {}

  function newDeal() {
    const deck = [];
    for (let d = 0; d < 8; d++) for (let r = 1; r <= 13; r++) deck.push({ r, s: d % suits, up: false });
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const cols = Array.from({ length: COLS }, () => []);
    for (let i = 0; i < 54; i++) cols[i % COLS].push(deck.pop());
    for (const c of cols) c[c.length - 1].up = true;
    return { cols, stock: deck, runs: 0 };
  }
  const snap = (g) => JSON.stringify({ cols: g.cols, stock: g.stock, runs: g.runs, score: g.score });
  function restore(g, s) { const o = JSON.parse(s); g.cols = o.cols; g.stock = o.stock; g.runs = o.runs; g.score = o.score; }

  /** Index where the movable run at the bottom of column c starts, given a tapped index i. */
  function runFrom(col, i) {
    if (!col[i] || !col[i].up) return false;
    for (let k = i; k < col.length - 1; k++) if (col[k + 1].s !== col[k].s || col[k + 1].r !== col[k].r - 1) return false;
    return true;
  }
  function bestTarget(g, c, i) {
    const card = g.cols[c][i];
    let any = -1, empty = -1;
    for (let j = 0; j < COLS; j++) {
      if (j === c) continue;
      const col = g.cols[j], top = col[col.length - 1];
      if (!top) { if (empty < 0 && i > 0) empty = j; continue; }
      if (top.r === card.r + 1) { if (top.s === card.s) return j; if (any < 0) any = j; }
    }
    return any >= 0 ? any : empty;
  }
  function settle(g, api, c) {
    const col = g.cols[c];
    if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true;
    // a finished King-to-Ace run of one suit leaves the table
    if (col.length >= 13) {
      const t = col.length - 13;
      if (col[t].r === 13 && runFrom(col, t) && col.slice(t).length === 13) {
        col.splice(t, 13); g.runs++; g.score += 100;
        g.pops.push({ x: colX(c) + CW / 2, y: TOP + 120, t: 60, s: 'RUN!' });
        api.beep(880, 0.2, 'triangle'); api.buzz(true);
        if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true;
      }
    }
  }
  function anyMove(g) {
    if (g.stock.length) return true;
    for (let c = 0; c < COLS; c++) {
      const col = g.cols[c];
      for (let i = 0; i < col.length; i++) {
        if (!runFrom(col, i)) continue;
        const j = bestTarget(g, c, i);
        if (j >= 0 && !(g.cols[j].length === 0 && i === 0)) {
          // moving onto a same-rank-plus-one card that already sits on the same parent is pointless; good enough here
          return true;
        }
      }
    }
    return false;
  }
  function checkEnd(g, api) {
    if (g.runs === 8) { g.score += 500; api.end('YOU WIN!', true); return; }
    if (!anyMove(g)) g.ending = 45;
  }
  function deal(g, api) {
    if (!g.stock.length) return;
    if (g.cols.some((c) => !c.length)) { g.msg = { s: 'FILL EVERY COLUMN FIRST', t: 90 }; api.beep(150, 0.1); return; }
    g.history.push(snap(g));
    for (let c = 0; c < COLS; c++) { const card = g.stock.pop(); card.up = true; g.cols[c].push(card); }
    g.score = Math.max(0, g.score - 1);
    for (let c = 0; c < COLS; c++) settle(g, api, c);
    api.beep(500, 0.05);
    checkEnd(g, api);
  }

  function layout(col) {
    const downs = col.filter((k) => !k.up).length, ups = col.length - downs;
    const room = BAR - TOP - CH - downs * DOWN_OFF;
    const up = ups > 1 ? Math.min(UP_OFF, room / (ups - 1)) : UP_OFF;
    let y = TOP;
    return col.map((k) => { const yy = y; y += k.up ? up : DOWN_OFF; return yy; });
  }
  function pip(k, px, py, sc) {
    const rows = SUITS[k.s || 0];
    for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 7; xx++) if (rows[yy][xx] === '#') ctx.fillRect(px + xx * sc, py + yy * sc, sc, sc);
  }
  function cardBack(x, y, w, h) {
    ctx.fillStyle = C.K; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.D; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = C.M; for (let yy = y + 6; yy < y + h - 5; yy += 8) ctx.fillRect(x + 6, yy, w - 12, 3);
  }
  function card(x, y, k, sel) {
    if (!k.up) { cardBack(x, y, CW, CH); return; }
    ctx.fillStyle = C.K; ctx.fillRect(x, y, CW, CH);
    ctx.fillStyle = sel ? C.M : C.L; ctx.fillRect(x + 2, y + 2, CW - 4, CH - 4);
    // Index along the top edge (the part that stays visible in a stack): rank on the left, suit on the right.
    // The two-digit 10 is a size smaller so it clears the suit.
    ctx.font = (k.r === 10 ? 9 : 10) + "px 'Press Start 2P', monospace"; ctx.fillStyle = C.K; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(RANKS[k.r], x + 3, y + 18);
    pip(k, x + CW - 17, y + 5, 2);
    // Large suit on the open part of the card.
    pip(k, x + CW / 2 - 10, y + 34, 3);
  }

  return createTapGame(canvas, hooks, {
    title: 'SPIDER SOLITAIRE',
    scoreLabel: 'SCORE',
    help: ['BUILD DOWN, KING TO ACE.', '', 'TAP A CARD TO MOVE IT, AND', 'THE CARDS BELOW IT, TO THE', 'BEST SPOT.', '', 'TAP THE DECK TO DEAL ONE', 'CARD TO EVERY COLUMN.', '', 'A FULL KING-TO-ACE RUN', 'LEAVES THE TABLE.', 'CLEAR ALL 8 RUNS TO WIN.', '', 'ONLY CARDS OF ONE SUIT', 'MOVE TOGETHER.'],
    hint: ['TAP A CARD TO MOVE IT', 'TAP THE DECK TO DEAL'],
    readyHow: ['TAP A CARD TO MOVE IT', 'TAP THE DECK TO DEAL MORE'],
    firstTapStartsOnly: true,
    option: {
      label: () => 'LEVEL: ' + suits + (suits === 1 ? ' SUIT' : ' SUITS'),
      next: () => { suits = LEVELS[(LEVELS.indexOf(suits) + 1) % LEVELS.length]; try { localStorage.setItem('ra-spider-suits', String(suits)); } catch (e) {} },
    },
    newGame() { const d = newDeal(); return { running: false, score: 500, t: 0, ...d, history: [], pops: [], msg: null, sel: null, ending: 0 }; },
    score: (g) => g.score,
    update(g, dt, api) {
      g.t += dt;
      for (const p of g.pops) p.t -= dt; g.pops = g.pops.filter((p) => p.t > 0);
      if (g.msg) { g.msg.t -= dt; if (g.msg.t <= 0) g.msg = null; }
      if (g.sel) { g.sel.t -= dt; if (g.sel.t <= 0) g.sel = null; }
      if (g.running && g.ending > 0) { g.ending -= dt; if (g.ending <= 0) { g.ending = 0; api.end('NO MORE MOVES'); } }
    },
    draw(g, api) {
      ctx = api.ctx;
      ctx.fillStyle = C.M; ctx.fillRect(PX, PY, PW, PB - PY);
      for (let c = 0; c < COLS; c++) {
        const x = colX(c), col = g.cols[c], ys = layout(col);
        ctx.strokeStyle = C.D; ctx.lineWidth = 2; ctx.strokeRect(x + 1, TOP + 1, CW - 2, CH - 2);
        col.forEach((k, i) => card(x, ys[i], k, g.sel && g.sel.c === c && i >= g.sel.i));
      }
      // Bottom bar, light so everything on it is easy to see: finished runs, UNDO, and the deck.
      ctx.fillStyle = C.L; ctx.fillRect(PX, BAR + 4, PW, PB - BAR - 4);
      ctx.fillStyle = C.K; ctx.fillRect(PX, BAR + 4, PW, 3);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = C.K; ctx.fillRect(PX + 10 + i * 15, BAR + 20, 12, 22);
        if (i >= g.runs) { ctx.fillStyle = C.L; ctx.fillRect(PX + 12 + i * 15, BAR + 22, 8, 18); }
      }
      ctx.fillStyle = C.K; ctx.fillRect(W / 2 - 50, BAR + 14, 100, 36);
      ctx.fillStyle = g.history.length ? C.D : C.M; ctx.fillRect(W / 2 - 47, BAR + 17, 94, 30);
      api.txt('UNDO', W / 2, BAR + 38, 11, C.L, 'center');
      // The deck: one small card back for each deal left, with a label and the count beside it.
      const deals = g.stock.length / 10;
      for (let i = deals - 1; i >= 0; i--) cardBack(PX + PW - 40 - i * 6, BAR + 12, 30, 42);
      const lx = PX + PW - 40 - Math.max(0, deals - 1) * 6 - 34;
      if (deals) { api.txt('DEAL', lx, BAR + 31, 9, C.K, 'center'); api.txt('x' + deals, lx, BAR + 47, 9, C.D, 'center'); }
      else api.txt('NO CARDS LEFT', PX + PW - 74, BAR + 38, 8, C.D, 'center');
      for (const p of g.pops) api.txt(p.s, Math.min(W - 50, Math.max(50, p.x)), p.y - (60 - p.t), 16, C.K, 'center');
      if (g.msg) { ctx.fillStyle = C.K; ctx.fillRect(40, PY + 300, W - 80, 40); api.txt(g.msg.s, W / 2, PY + 326, 11, C.L, 'center'); }
    },
    hud(g, api) { api.txt('RUNS ' + g.runs + '/8', 190, 84, 13, C.K, 'center'); },
    titleArt(t, api) {
      ctx = api.ctx;
      const fan = [[13, 0], [12, 0], [11, 0], [10, 0], [9, 0]];
      fan.forEach(([r], i) => card(150 + i * 40, 300 + i * 26 + (i === 4 ? Math.sin(t / 20) * 4 : 0), { r, s: 0, up: true }, false));
      for (let i = 0; i < 3; i++) card(70, 300 + i * 10, { up: false }, false);
      ctx.fillStyle = C.D; ctx.fillRect(0, 960, W, 80); ctx.fillStyle = C.K; ctx.fillRect(0, 960, W, 6);
    },
    revive(g) {
      // Second chance: step back up to 10 moves.
      let k = 0; while (g.history.length && k < 10) { restore(g, g.history.pop()); k++; }
      g.ending = 0; g.sel = null;
    },
    down(g, x, y, api) {
      if (g.ending) return;
      // bottom bar
      if (y > BAR) {
        if (x > PX + PW - 120) return deal(g, api);
        if (Math.abs(x - W / 2) < 60 && g.history.length) { restore(g, g.history.pop()); g.score = Math.max(0, g.score - 1); api.beep(300, 0.04); }
        return;
      }
      const c = Math.floor((x - PX - 4 + GAP / 2) / (CW + GAP));
      if (c < 0 || c >= COLS) return;
      const col = g.cols[c], ys = layout(col);
      let i = -1;
      for (let k = col.length - 1; k >= 0; k--) if (y >= ys[k] && y <= ys[k] + (k === col.length - 1 ? CH : (ys[k + 1] - ys[k]) + 2)) { i = k; break; }
      if (i < 0) return;
      if (!runFrom(col, i)) { api.beep(150, 0.05); return; }
      const j = bestTarget(g, c, i);
      if (j < 0) { g.sel = { c, i, t: 12 }; api.beep(150, 0.05); return; }
      g.history.push(snap(g));
      if (g.history.length > 200) g.history.shift();
      g.cols[j].push(...col.splice(i));
      g.score = Math.max(0, g.score - 1);
      api.beep(600, 0.03);
      settle(g, api, c); settle(g, api, j);
      checkEnd(g, api);
    },
    key() { return false; },
  });
}
