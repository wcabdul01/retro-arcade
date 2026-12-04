// @ts-nocheck
/* Shared shell for the one-touch canvas games (Crane Drop, Alley Escape),
 * ported from the approved browser prototype (Dec 2026). The shell owns the
 * screens around play: the game's title card, "tap to start", the one
 * second-chance offer per run, the result card and the how-to-play card. A
 * game supplies its world (new, update, draw), its HUD item and its input.
 *
 * Everything is drawn in the 480x1040 layout; the canvas itself is
 * RENDER_SCALE times bigger, so every frame starts with a scale transform. */
import type { Engine, EngineHooks } from "./engine";

export const C = { L: '#abb18c', M: '#7e8562', D: '#545a41', K: '#16170f' };
export const W = 480, H = 1040;
// The play window. The app's pause and "?" buttons sit top-right above it.
export const PX = 20, PY = 110, PW = 440, PH = 790, PB = PY + PH;
const FONT = "'Press Start 2P', monospace";
const pad = (n) => String(Math.floor(n)).padStart(4, '0');

export interface Api {
  ctx: CanvasRenderingContext2D;
  beep(f: number, d?: number, type?: string, v?: number): void;
  buzz(strong: boolean): void;
  /** The run is over (`why` is the result card title, e.g. "MISSED!"). */
  end(why: string): void;
  txt(s: string, x: number, y: number, size: number, col: string, align?: string): void;
  spr(rows: string[], x: number, y: number, s: number, map: Record<string, string>): void;
}

export interface TapGameSpec {
  title: string;
  /** HUD label over the score (default SCORE). */
  scoreLabel?: string;
  /** Lines for the how-to-play card. */
  help: string[];
  /** Two lines under the play window while playing. */
  hint: [string, string];
  /** Shown on the ready screen over the world. */
  readyHow: string[];
  newGame(): any;
  score(g): number;
  update(g, dt: number, api: Api): void;
  /** Draw the world inside the play window (already clipped). */
  draw(g, api: Api): void;
  /** Draw the middle HUD item (streak, bones...) around x=200, y=48..86. */
  hud(g, api: Api): void;
  /** The title card art, below the title text. `t` counts 60 Hz frames. */
  titleArt(t: number, api: Api): void;
  /** Bring the run back after a watched ad (second chance). */
  revive(g): void;
  /** Input while playing. Coordinates are in layout units. */
  down(g, x: number, y: number, api: Api): void;
  move?(g, x: number, y: number, api: Api): void;
  up?(g, api: Api): void;
  /** Keys while playing: `down` true on press, false on release. */
  key(g, key: string, down: boolean, api: Api): boolean;
  /** Drop anything held (pause opened). */
  release?(g): void;
  /** On-screen buttons under the play window (drawn instead of the hint lines). A press on one
   * goes to the button, not to `down`; `up` runs when that finger lifts. */
  buttons?: { label: string; x: number; y: number; w: number; h: number; down(g, api: Api): void; up?(g, api: Api): void }[];
  /** True for a first tap that only starts the run (Crane Drop). */
  firstTapStartsOnly?: boolean;
}

export function createTapGame(canvas: HTMLCanvasElement, hooks: EngineHooks, spec: TapGameSpec): Engine {
  const ctx = canvas.getContext('2d');
  const SC = canvas.width / W;
  let AC = null;
  let scr = 'title';        // title | ready | play | second | over
  let game = null, t = 0, help = false, sel = 0;
  let best = hooks.best ? hooks.best() : 0;
  const held = new Map();     // pointer id -> on-screen button it pressed
  let lastWhy = '', newBest = false, usedChance = false, chanceMsg = '', busy = false, stopped = false;

  function beep(f, d = 0.06, type = 'square', v = 0.05) {
    if (!hooks.soundOn()) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
      const o = AC.createOscillator(), g = AC.createGain(), tt = AC.currentTime;
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, tt); g.gain.exponentialRampToValueAtTime(0.0001, tt + d);
      o.connect(g).connect(AC.destination); o.start(tt); o.stop(tt + d);
    } catch (e) {}
  }
  function txt(s, x, y, size, col, align = 'left') { ctx.font = `${size}px ${FONT}`; ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); }
  function spr(rows, x, y, s, map) { for (let r = 0; r < rows.length; r++) { const row = rows[r]; for (let c = 0; c < row.length; c++) { const ch = row[c]; if (ch === '.') continue; ctx.fillStyle = map[ch]; ctx.fillRect(Math.round(x + c * s), Math.round(y + r * s), s, s); } } }

  const api: Api = { ctx, beep, buzz: (s) => hooks.buzz(s), end, txt, spr };

  /* ---------- screens ---------- */
  function toTitle() { scr = 'title'; game = null; sel = 0; help = false; }
  function toReady() { game = spec.newGame(); scr = 'ready'; usedChance = false; chanceMsg = ''; busy = false; }
  function play() { if (scr === 'ready') hooks.started?.(); scr = 'play'; game.running = true; }
  function end(why) {
    if (scr !== 'play') return;
    game.running = false; lastWhy = why;
    beep(120, 0.3, 'sawtooth', 0.06); hooks.buzz(true);
    if (!usedChance) { scr = 'second'; sel = 0; chanceMsg = ''; busy = false; return; }
    finish();
  }
  /** The run is really over: record it, then show the result card. */
  function finish() {
    const score = spec.score(game);
    newBest = score > best;
    if (newBest) { best = score; hooks.saveBest?.(score); }
    scr = 'wait';
    hooks.matchOver(score, () => { scr = 'over'; sel = 0; });
  }
  function takeChance() {
    if (busy) return;
    usedChance = true;
    if (hooks.adFree()) { spec.revive(game); play(); return; }
    busy = true; chanceMsg = 'LOADING AD...';
    hooks.rewarded(() => { busy = false; if (scr === 'second') { spec.revive(game); play(); } },
      () => { busy = false; chanceMsg = 'NO AD - TRY LATER'; });
  }

  // Buttons for the current screen: [label, action]
  function buttons() {
    if (scr === 'title') return [['PLAY', toReady], ['HOW TO PLAY', () => { help = true; }], ['ARCADE', () => hooks.exit()]];
    if (scr === 'second') {
      const can = !chanceMsg.startsWith('NO AD');
      const list = [];
      if (can) list.push([busy ? 'LOADING AD...' : hooks.adFree() ? 'CONTINUE' : 'WATCH AD: CONTINUE', takeChance]);
      list.push([can ? 'NO THANKS' : 'SEE SCORE', finish]);
      return list;
    }
    if (scr === 'over') {
      const list = [['PLAY AGAIN', () => hooks.adBreak(toReady)], ['MENU', () => hooks.leaveResult(toTitle)]];
      if (hooks.canShare()) list.push(['SHARE SCORE', () => hooks.share(spec.score(game))]);
      return list;
    }
    return [];
  }
  const BTN_W = 340, BTN_H = 64, BTN_GAP = 18;
  function buttonRects(top) { return buttons().map((b, i) => ({ x: (W - BTN_W) / 2, y: top + i * (BTN_H + BTN_GAP), w: BTN_W, h: BTN_H, b })); }
  function buttonsTop() { return scr === 'title' ? 640 : scr === 'second' ? 560 : 600; }

  function drawButtons() {
    buttonRects(buttonsTop()).forEach((r, i) => {
      const on = i === sel;
      if (!on) { ctx.fillStyle = C.D; ctx.fillRect(r.x + 4, r.y + 4, r.w, r.h); }
      ctx.fillStyle = on ? C.K : C.M; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = C.K; ctx.lineWidth = 4; ctx.strokeRect(r.x, r.y, r.w, r.h);
      txt(r.b[0], W / 2, r.y + r.h / 2 + 8, 15, on ? C.L : C.K, 'center');
    });
  }
  function panel(y, h) {
    ctx.fillStyle = C.K; ctx.fillRect(48, y + 8, W - 88, h);
    ctx.fillStyle = C.L; ctx.fillRect(40, y, W - 80, h);
    ctx.strokeStyle = C.K; ctx.lineWidth = 4; ctx.strokeRect(40, y, W - 80, h);
  }

  function drawHud() {
    txt(spec.scoreLabel || 'SCORE', 24, 48, 12, C.D); txt(pad(spec.score(game)), 24, 86, 24, C.K);
    spec.hud(game, api);
    txt('BEST', 360, 48, 12, C.D, 'right'); txt(pad(best), 360, 86, 18, C.K, 'right');
    ctx.strokeStyle = C.K; ctx.lineWidth = 4; ctx.strokeRect(PX - 2, PY - 2, PW + 4, PH + 4);
    if (spec.buttons) {
      const down = new Set(held.values());
      for (const b of spec.buttons) {
        const on = down.has(b);
        if (!on) { ctx.fillStyle = C.D; ctx.fillRect(b.x + 4, b.y + 4, b.w, b.h); }
        ctx.fillStyle = on ? C.K : C.M; ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = C.K; ctx.lineWidth = 4; ctx.strokeRect(b.x, b.y, b.w, b.h);
        txt(b.label, b.x + b.w / 2, b.y + b.h / 2 + 9, 18, on ? C.L : C.K, 'center');
      }
    } else {
      txt(spec.hint[0], W / 2, 962, 16, C.K, 'center'); txt(spec.hint[1], W / 2, 1000, 12, C.D, 'center');
    }
  }

  function drawHelp() {
    ctx.fillStyle = 'rgba(22,23,15,0.55)'; ctx.fillRect(0, 0, W, H);
    const h = 150 + spec.help.length * 34;
    const y = (H - h) / 2;
    panel(y, h);
    txt('HOW TO PLAY', W / 2, y + 56, 18, C.K, 'center');
    spec.help.forEach((l, i) => txt(l, W / 2, y + 110 + i * 34, 12, C.K, 'center'));
    txt('TAP TO CLOSE', W / 2, y + h - 28, 11, C.D, 'center');
  }

  function render() {
    ctx.setTransform(SC, 0, 0, SC, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = C.L; ctx.fillRect(0, 0, W, H);
    if (scr === 'title' || !game) {
      spec.titleArt(t, api);
      txt(spec.title, W / 2, 170, 30, C.K, 'center');
      txt('BEST ' + pad(best), W / 2, 220, 14, C.D, 'center');
      drawButtons();
    } else {
      ctx.save(); ctx.beginPath(); ctx.rect(PX, PY, PW, PH); ctx.clip();
      spec.draw(game, api);
      ctx.restore();
      drawHud();
      if (scr === 'ready') {
        const blink = Math.floor(t / 30) % 2 === 0;
        ctx.fillStyle = C.K; ctx.fillRect(110, 560, 260, 56);
        if (blink) txt('TAP TO START', W / 2, 597, 16, C.L, 'center');
        const how = spec.readyHow, bh = 30 + how.length * 30;
        ctx.fillStyle = C.L; ctx.fillRect(60, 640, W - 120, bh); ctx.strokeStyle = C.K; ctx.lineWidth = 4; ctx.strokeRect(60, 640, W - 120, bh);
        how.forEach((l, i) => txt(l, W / 2, 674 + i * 30, 11, C.K, 'center'));
      } else if (scr === 'second') {
        ctx.fillStyle = 'rgba(22,23,15,0.45)'; ctx.fillRect(0, 0, W, H);
        panel(300, 260 + buttons().length * (BTN_H + BTN_GAP) + 6);
        txt(lastWhy, W / 2, 370, 24, C.K, 'center');
        txt('SCORE ' + pad(spec.score(game)), W / 2, 420, 14, C.D, 'center');
        txt('ONE MORE CHANCE?', W / 2, 500, 14, C.K, 'center');
        if (chanceMsg && !busy) txt(chanceMsg, W / 2, 530, 11, C.D, 'center');
        drawButtons();
      } else if (scr === 'over') {
        ctx.fillStyle = 'rgba(22,23,15,0.45)'; ctx.fillRect(0, 0, W, H);
        const n = buttons().length;
        // Card from y 300 down past the last button (buttons start at y 600).
        panel(300, 300 + n * (BTN_H + BTN_GAP) + 6);
        txt(lastWhy, W / 2, 370, 24, C.K, 'center');
        txt('SCORE', W / 2, 420, 12, C.D, 'center');
        txt(pad(spec.score(game)), W / 2, 478, 32, C.K, 'center');
        txt(newBest ? 'NEW BEST!' : 'BEST ' + pad(best), W / 2, 530, 14, newBest ? C.K : C.D, 'center');
        drawButtons();
      }
    }
    if (help) drawHelp();
  }

  function update(ms) {
    if (stopped) return;
    const dt = Math.min(3, ms / 16.667);
    t += dt;
    if (game && (scr === 'play' || scr === 'ready')) {
      try { spec.update(game, dt, api); } catch (e) { console.error(e); }
    }
  }

  /* ---------- input ---------- */
  function pressButton(i) { const r = buttonRects(buttonsTop())[i]; if (!r) return; beep(880, 0.04); r.b[1](); }
  function pointerDown(x, y, id) {
    if (help) { help = false; return; }
    if (scr === 'title' || scr === 'second' || scr === 'over') {
      const rs = buttonRects(buttonsTop());
      const i = rs.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y - 6 && y <= r.y + r.h + 6);
      if (i >= 0) { sel = i; pressButton(i); }
      return;
    }
    const b = spec.buttons && (scr === 'play' || scr === 'ready') ? spec.buttons.find((k) => x >= k.x - 8 && x <= k.x + k.w + 8 && y >= k.y - 8 && y <= k.y + k.h + 8) : null;
    if (scr === 'ready') { play(); if (spec.firstTapStartsOnly) return; }
    if (scr !== 'play') return;
    if (b) { held.set(id, b); b.down(game, api); return; }
    spec.down(game, x, y, api);
  }
  function keyDown(key, repeat) {
    if (help) { if (key === 'Escape' || key === 'Enter' || key === ' ') { help = false; return true; } return false; }
    const menu = scr === 'title' || scr === 'second' || scr === 'over';
    if (menu) {
      const n = buttons().length;
      if (key === 'ArrowUp' || key === 'w') { sel = (sel + n - 1) % n; return true; }
      if (key === 'ArrowDown' || key === 's') { sel = (sel + 1) % n; return true; }
      if ((key === 'Enter' || key === ' ') && !repeat) { pressButton(sel); return true; }
      return false;
    }
    if (repeat) return key === ' ' || key === 'ArrowUp' || key === 'ArrowDown';
    if (scr === 'ready' && (key === ' ' || key === 'ArrowUp' || key === 'w' || key === 'Enter')) { play(); if (spec.firstTapStartsOnly) return true; }
    if (scr === 'play') return spec.key(game, key, true, api);
    return false;
  }

  return {
    start() { toTitle(); },
    update,
    render,
    pointerDown(x, y, id) { pointerDown(x, y, id); },
    pointerMove(x, y, id) { if (scr === 'play' && spec.move && !held.has(id)) spec.move(game, x, y, api); },
    pointerUp(id) {
      const b = held.get(id);
      if (b) { held.delete(id); if (game) b.up?.(game, api); return; }
      if (scr === 'play' && spec.up) spec.up(game, api);
    },
    keyDown,
    keyUp(key) { if (scr === 'play') spec.key(game, key, false, api); },
    releaseAll() { held.clear(); if (game && spec.release) spec.release(game); },
    showHelp() { help = true; },
    back() {
      if (help) { help = false; return true; }
      if (scr === 'title') { hooks.exit(); return true; }
      if (scr === 'over') { hooks.leaveResult(toTitle); return true; }
      if (scr === 'second') { finish(); return true; }
      if (scr === 'ready') { toTitle(); return true; }
      return false; // playing: the host opens its pause menu
    },
    stop() { stopped = true; try { AC && AC.close(); } catch (e) {} },
  };
}
