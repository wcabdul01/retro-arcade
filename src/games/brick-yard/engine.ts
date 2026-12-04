// @ts-nocheck
/* Brick Yard: drag shapes onto an 8 x 8 grid. A full row or
 * column clears. Nothing falls; the run ends when none of the three shapes in
 * the tray fits anywhere. Clearing several lines at once, or on back-to-back
 * turns, multiplies the points. Preview build, Dec 2026. */
import type { Engine, EngineHooks } from "../shared/engine";
import { createTapGame, C, W, PX, PY, PW, PB } from "../shared/tapGameShell";

const N = 8, CELL = 50;
const BX = (W - N * CELL) / 2, BY = PY + 36;          // board top-left
const TRAY_Y = BY + N * CELL + 40, TRAY_H = PB - TRAY_Y - 16, SLOT_W = PW / 3, MINI = 26;
const LIFT = 90;                                        // a dragged shape floats above the finger

// Shapes as [x, y] cells. No rotation, as in the classic grid puzzles.
const SHAPES = [
  [[0, 0]],
  [[0, 0], [1, 0]], [[0, 0], [0, 1]],
  [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
  [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]],
  [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], [[2, 0], [2, 1], [0, 2], [1, 2], [2, 2]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
  [[0, 0], [1, 0], [2, 0], [1, 1]], [[1, 0], [0, 1], [1, 1], [2, 1]],
];
// Big pieces show up less often, so a run doesn't end in a few turns.
const WEIGHTS = [3, 3, 3, 3, 3, 2, 2, 1, 1, 3, 1, 2, 2, 2, 2, 1, 1, 1, 1, 2, 2];

const size = (s) => [Math.max(...s.map((c) => c[0])) + 1, Math.max(...s.map((c) => c[1])) + 1];

export function createBrickYardEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
  let ctx = null;
  const pickShape = () => { let r = Math.random() * WEIGHTS.reduce((a, b) => a + b, 0); for (let i = 0; i < SHAPES.length; i++) if ((r -= WEIGHTS[i]) < 0) return SHAPES[i]; return SHAPES[0]; };
  const fits = (g, s, ox, oy) => s.every(([x, y]) => ox + x >= 0 && ox + x < N && oy + y >= 0 && oy + y < N && !g.grid[oy + y][ox + x]);
  const fitsAnywhere = (g, s) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (fits(g, s, x, y)) return true; return false; };
  function refill(g) { g.tray = [pickShape(), pickShape(), pickShape()]; }
  function slotCenter(i) { return [PX + SLOT_W * i + SLOT_W / 2, TRAY_Y + TRAY_H / 2]; }
  /** Board cell the dragged shape would land on (its top-left), or null when off the board. */
  function dropCell(g) {
    if (!g.drag) return null;
    const s = g.tray[g.drag.i], [w, h] = size(s);
    const left = g.drag.x - (w * CELL) / 2, top = g.drag.y - LIFT - (h * CELL) / 2;
    const ox = Math.round((left - BX) / CELL), oy = Math.round((top - BY) / CELL);
    return fits(g, s, ox, oy) ? [ox, oy] : null;
  }
  function place(g, api, s, ox, oy) {
    for (const [x, y] of s) g.grid[oy + y][ox + x] = 1;
    g.score += s.length;
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      if (g.grid[i].every(Boolean)) rows.push(i);
      if (g.grid.every((r) => r[i])) cols.push(i);
    }
    const lines = rows.length + cols.length;
    if (lines) {
      g.combo++;
      for (const y of rows) for (let x = 0; x < N; x++) { g.grid[y][x] = 0; g.flash.push({ x, y, t: 14 }); }
      for (const x of cols) for (let y = 0; y < N; y++) { g.grid[y][x] = 0; g.flash.push({ x, y, t: 14 }); }
      const pts = lines * 10 * lines * g.combo;
      g.score += pts;
      g.pops.push({ x: BX + (ox + size(s)[0] / 2) * CELL, y: BY + oy * CELL, t: 45, s: (lines > 1 ? lines + ' LINES ' : '') + '+' + pts + (g.combo > 1 ? '  COMBO x' + g.combo : '') });
      api.beep(660 + lines * 120, 0.12); api.buzz(lines > 1);
    } else { g.combo = 0; api.beep(400, 0.04); }
  }
  function afterMove(g, api) {
    if (g.tray.every((s) => s === null)) refill(g);
    if (!g.tray.some((s) => s && fitsAnywhere(g, s))) g.ending = 40;   // short pause so the last move is seen
  }

  return createTapGame(canvas, hooks, {
    title: 'BRICK YARD',
    help: ['DRAG A SHAPE ONTO THE GRID.', '', 'FILL A WHOLE ROW OR COLUMN', 'TO CLEAR IT.', '', 'CLEAR SEVERAL AT ONCE, OR', 'ON BACK-TO-BACK TURNS,', 'FOR BIG COMBOS.', '', 'NO MORE ROOM FOR ANY', 'SHAPE AND THE GAME ENDS.'],
    hint: ['DRAG SHAPES ONTO THE GRID', 'FILL ROWS AND COLUMNS'],
    readyHow: ['DRAG SHAPES ONTO THE GRID', 'FILL A ROW OR COLUMN TO CLEAR'],
    newGame() {
      const g = { running: false, score: 0, t: 0, grid: Array.from({ length: N }, () => Array(N).fill(0)), tray: [], drag: null, combo: 0, flash: [], pops: [], ending: 0 };
      refill(g);
      return g;
    },
    score: (g) => g.score,
    update(g, dt, api) {
      g.t += dt;
      for (const f of g.flash) f.t -= dt; g.flash = g.flash.filter((f) => f.t > 0);
      for (const p of g.pops) p.t -= dt; g.pops = g.pops.filter((p) => p.t > 0);
      if (g.running && g.ending > 0) { g.ending -= dt; if (g.ending <= 0) { g.ending = 0; api.end('NO MORE ROOM!'); } }
    },
    draw(g, api) {
      ctx = api.ctx;
      ctx.fillStyle = C.L; ctx.fillRect(PX, PY, PW, PB - PY);
      // board
      ctx.fillStyle = C.K; ctx.fillRect(BX - 6, BY - 6, N * CELL + 12, N * CELL + 12);
      const target = dropCell(g), ghost = new Set();
      if (target) for (const [x, y] of g.tray[g.drag.i]) ghost.add((target[1] + y) * N + target[0] + x);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const px = BX + x * CELL, py = BY + y * CELL, on = g.grid[y][x];
        if (on) block(px, py, CELL);
        else { ctx.fillStyle = ghost.has(y * N + x) ? C.D : C.M; ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4); }
      }
      for (const f of g.flash) if (Math.floor(f.t / 3) % 2) { ctx.fillStyle = C.L; ctx.fillRect(BX + f.x * CELL + 2, BY + f.y * CELL + 2, CELL - 4, CELL - 4); }
      // tray
      ctx.strokeStyle = C.D; ctx.lineWidth = 3; ctx.strokeRect(PX + 8, TRAY_Y, PW - 16, TRAY_H);
      g.tray.forEach((s, i) => {
        if (!s || (g.drag && g.drag.i === i)) return;
        const [w, h] = size(s), [cx, cy] = slotCenter(i), ok = fitsAnywhere(g, s);
        for (const [x, y] of s) block(cx - (w * MINI) / 2 + x * MINI, cy - (h * MINI) / 2 + y * MINI, MINI, !ok);
      });
      // dragged shape, full size, above the finger
      if (g.drag) {
        const s = g.tray[g.drag.i], [w, h] = size(s);
        for (const [x, y] of s) block(g.drag.x - (w * CELL) / 2 + x * CELL, g.drag.y - LIFT - (h * CELL) / 2 + y * CELL, CELL);
      }
      for (const p of g.pops) api.txt(p.s, Math.min(W - 40, Math.max(40, p.x)), p.y - (45 - p.t), 14, C.K, 'center');
    },
    hud(g, api) { api.txt(g.combo > 1 ? 'COMBO x' + g.combo : '', 190, 84, 14, C.K, 'center'); },
    titleArt(t, api) {
      ctx = api.ctx;
      // Art band between the BEST line (y 220) and the buttons (y 640): a small grid mid-game.
      const n = 6, c = 40, x0 = W / 2 - (n * c) / 2, y0 = 300;
      ctx.fillStyle = C.K; ctx.fillRect(x0 - 5, y0 - 5, n * c + 10, n * c + 10);
      const filled = [[0, 5], [1, 5], [2, 5], [3, 5], [5, 5], [0, 4], [1, 4], [5, 4], [5, 3], [0, 2], [5, 2]];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (filled.some(([a, b]) => a === x && b === y)) block(x0 + x * c, y0 + y * c, c);
        else { ctx.fillStyle = C.M; ctx.fillRect(x0 + x * c + 2, y0 + y * c + 2, c - 4, c - 4); }
      }
      const bob = Math.sin(t / 20) * 6;
      block(x0 + 4 * c, y0 + 5 * c - 70 + bob, c);              // the piece about to complete the row
      ctx.fillStyle = C.D; ctx.fillRect(0, 960, W, 80); ctx.fillStyle = C.K; ctx.fillRect(0, 960, W, 6);
    },
    revive(g) {
      // Second chance: clear the middle 4 x 4 and deal fresh shapes.
      for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) { g.grid[y][x] = 0; g.flash.push({ x, y, t: 14 }); }
      g.ending = 0; g.combo = 0;
      // deal until at least one shape fits, so the second chance can never be a dead end
      do { refill(g); } while (!g.tray.some((s) => fitsAnywhere(g, s)));
    },
    down(g, x, y) {
      if (g.ending) return;
      for (let i = 0; i < 3; i++) {
        const [cx, cy] = slotCenter(i);
        if (g.tray[i] && Math.abs(x - cx) < SLOT_W / 2 && Math.abs(y - cy) < TRAY_H / 2 + 20) { g.drag = { i, x, y }; return; }
      }
    },
    move(g, x, y) { if (g.drag) { g.drag.x = x; g.drag.y = y; } },
    up(g, api) {
      if (!g.drag) return;
      const t = dropCell(g), i = g.drag.i;
      g.drag = null;
      if (!t) return;                                          // not a valid spot: the shape goes back
      place(g, api, g.tray[i], t[0], t[1]);
      g.tray[i] = null;
      afterMove(g, api);
    },
    key() { return false; },
    release(g) { g.drag = null; },
  });

  function block(x, y, s, dim = false) {
    ctx.fillStyle = C.K; ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    ctx.fillStyle = dim ? C.M : C.D; ctx.fillRect(x + 4, y + 4, s - 8, s - 8);
    if (!dim) { ctx.fillStyle = C.L; ctx.fillRect(x + 4, y + 4, s - 8, Math.max(2, s / 10)); ctx.fillRect(x + 4, y + 4, Math.max(2, s / 10), s - 8); }
  }
}
