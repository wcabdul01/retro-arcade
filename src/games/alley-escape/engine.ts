// @ts-nocheck
/* Alley Escape: a tabby runs down a night alley with a boxer on its tail.
 * Tap to jump, swipe down to duck. Two bumps and the boxer catches up;
 * falling into an open manhole ends the run at once. Fish are worth 10.
 * Design approved Dec 2026: Night Alley scene, Tabby + Boxer high-detail art. */
import type { Engine, EngineHooks } from "../shared/engine";
import { createTapGame, C, W, PX, PY, PW, PH, PB } from "../shared/tapGameShell";
import { TABBY_RUNA, TABBY_RUNB, TABBY_JUMP, TABBY_DUCK, BOXER_RUNA, BOXER_RUNB, BOXER_DUCK, FISH } from "./sprites";

const G = 800;            // street line (the cat's feet)
const WALL_TOP = PY + 150; // where the brick wall starts
const PAL = { K: C.K, D: C.D, M: C.M, L: C.L };
const BAT1 = ["M.......M", "MM.....MM", ".MMMLMMM.", "...MMM..."], BAT2 = ["...MMM...", ".MMMLMMM.", "MM.....MM", "M.......M"];
const MOON = ["..####..", ".######.", "##o#####", "########", "#####oo#", "########", ".######.", "..####.."];
const STARS = [[60, 140], [150, 124], [230, 170], [300, 132], [410, 160], [190, 200], [360, 210]];

/** Background looks. DAY is the approved look (Dec 2026); NIGHT and DUSK stay for the preview page. */
const THEMES = {
  night: { sky: C.K, stars: true, moon: true, mortar: C.K, brick: C.D, ledge: C.M, street: C.D, curb: C.L, cone: C.M, lampHead: C.L, winLit: C.L, winDark: C.D, frame: C.K, dash: C.M },
  dusk: { sky: C.D, stars: true, moon: true, mortar: C.M, brick: C.L, ledge: C.K, street: C.D, curb: C.K, cone: null, lampHead: C.L, winLit: C.L, winDark: C.D, frame: C.K, dash: C.M },
  day: { sky: C.L, stars: false, moon: false, mortar: C.M, brick: C.L, ledge: C.K, street: C.D, curb: C.K, cone: null, lampHead: C.D, winLit: C.D, winDark: C.D, frame: C.K, dash: C.M },
};
let theme = THEMES.day;
/** Picks the background look (preview only; the app uses DAY). */
export function setAlleyTheme(name: string): void { theme = THEMES[name] || THEMES.day; }

const hit = (a, b) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];

/** Draws a sprite once into its own small canvas, so each frame is one drawImage. */
function bake(rows, s, map = PAL, outline = false) {
  const c = document.createElement('canvas');
  const o = outline ? s : 0;
  c.width = rows[0].length * s + 2 * o; c.height = rows.length * s + 2 * o;
  const x = c.getContext('2d');
  if (outline) {
    x.fillStyle = C.K;
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (map[r[i]]) x.fillRect(i * s, j * s, s + 2 * o, s + 2 * o); });
    x.translate(o, o);
  }
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const col = map[r[i]]; if (col) { x.fillStyle = col; x.fillRect(i * s, j * s, s, s); } } });
  return c;
}

export function createAlleyEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
  let ctx = null;
  const IMG = {
    runA: bake(TABBY_RUNA, 2), runB: bake(TABBY_RUNB, 2), jump: bake(TABBY_JUMP, 2), duck: bake(TABBY_DUCK, 2),
    dogA: bake(BOXER_RUNA, 2), dogB: bake(BOXER_RUNB, 2), dogDuck: bake(BOXER_DUCK, 2),
    fish: bake(FISH, 4, { '#': C.L, L: C.K }, true), fishHud: bake(FISH, 3, { '#': C.K, L: C.L }),
    bat1: bake(BAT1, 4), bat2: bake(BAT2, 4),
    batD1: bake(BAT1, 4, { M: C.K, L: C.L }), batD2: bake(BAT2, 4, { M: C.K, L: C.L }), moon: bake(MOON, 6, { '#': C.L, o: C.M }),
    titleCatA: bake(TABBY_RUNA, 3), titleCatB: bake(TABBY_RUNB, 3), titleDogA: bake(BOXER_RUNA, 3), titleDogB: bake(BOXER_RUNB, 3),
  };
  // Lit windows on the wall, fixed per session (x within one wall loop, y on the wall).
  const WALL_LOOP = 880;
  const WINDOWS = [];
  for (let x = 30; x < WALL_LOOP; x += 110) WINDOWS.push({ x: x + Math.floor(Math.random() * 30), y: WALL_TOP + 40 + Math.floor(Math.random() * 4) * 60, lit: Math.random() < 0.6 });
  let pDown = null;

  function spawn(g, x) {
    const d = g.dist, o = [['bin', 3], ['fish', 1]];
    if (d > 300) o.push(['hole', 3]);
    if (d > 900) o.push(['crates', 2]);
    if (d > 1500) o.push(['line', 2]);
    if (d > 2200) o.push(['bat', 2]);
    let r = Math.random() * o.reduce((a, b) => a + b[1], 0), type = 'bin';
    for (const [k, w] of o) { if ((r -= w) < 0) { type = k; break; } }
    const it = { type, x, hit: false, w: { bin: 40, crates: 46, line: 130, bat: 36, fish: 110, hole: 90 + Math.random() * Math.min(60, d / 60) }[type], ph: 0 };
    if (type !== 'fish') g.items.push(it);
    if (type === 'hole') for (let i = 0; i < 3; i++) g.items.push({ type: 'fish', x: x + it.w / 2 - 18 + (i - 1) * 42, y: G - 130 - (i === 1 ? 30 : 0), w: 36 });
    if (type === 'fish') for (let i = 0; i < 3; i++) g.items.push({ type: 'fish', x: x + i * 42, y: G - 34, w: 36 });
    if (type === 'bin' && Math.random() < 0.5) g.items.push({ type: 'fish', x: x + 2, y: G - 140, w: 36 });
    return it.w;
  }
  /** Where the boxer is drawn (its left edge): it creeps closer with each bump. */
  const dogX = (g) => PX - 76 + g.danger * 70;
  /** The boxer clears obstacles too (looks only: it never trips, so difficulty is unchanged).
   * It hops bins, crates and manholes as they reach it and crouches under washing lines and bats. */
  function dogMove(g, dt) {
    const dx = dogX(g);
    if (g.dogY === 0 && g.dogVy === 0) {
      for (const it of g.items) {
        if (it.dogDone || !(it.type === 'bin' || it.type === 'crates' || it.type === 'hole')) continue;
        const lead = it.x - (dx + 90);
        if (lead < (it.type === 'hole' ? 40 : 16) && it.x + it.w > dx) { g.dogVy = { bin: -11, crates: -14.5, hole: -15 }[it.type]; it.dogDone = true; break; }
      }
    }
    if (g.dogVy !== 0 || g.dogY !== 0) { g.dogVy += 0.9 * dt; g.dogY += g.dogVy * dt; if (g.dogY >= 0) { g.dogY = 0; g.dogVy = 0; } }
    g.dogDuck = g.dogY === 0 && g.items.some((it) => (it.type === 'line' || it.type === 'bat') && it.x < dx + 104 && it.x + it.w > dx - 6);
  }
  const ducking = (g) => (g.duck > 0 || g.duckHold) && g.ground;
  function jump(g, api) { if (g.ground && !ducking(g)) { g.vy = -17; g.ground = false; api.beep(660, 0.07); } }
  function duck(g) { g.duck = 28; if (!g.ground) g.vy = Math.max(g.vy, 12); }

  /* ---------- scenery ---------- */
  function bricks(off, top, bottom) {
    ctx.fillStyle = theme.mortar; ctx.fillRect(PX, top, PW, bottom - top);
    ctx.fillStyle = theme.brick;
    for (let row = 0, y = top; y < bottom; row++, y += 22) {
      const h = Math.min(18, bottom - y), shift = (row % 2) * 22;
      for (let x = PX - ((off + shift) % 44) - 44; x < PX + PW; x += 44) ctx.fillRect(x + 2, y + 2, 40, h - 2);
    }
  }
  function lamp(x) {
    // light cone, dithered so it stays inside the four LCD shades (off in daylight)
    ctx.fillStyle = theme.cone || C.M;
    if (theme.cone) for (let y = WALL_TOP + 70; y < G; y += 6) {
      const t = (y - (WALL_TOP + 70)) / (G - WALL_TOP - 70), half = 8 + t * 70;
      for (let xx = x - half + ((y / 6) % 2) * 3; xx < x + half; xx += 6) ctx.fillRect(xx, y, 3, 3);
    }
    ctx.fillStyle = theme === THEMES.day ? C.K : C.M; ctx.fillRect(x + 30, WALL_TOP + 60, 6, G - WALL_TOP - 60); ctx.fillRect(x - 2, WALL_TOP + 56, 38, 6);
    ctx.fillStyle = theme.lampHead; ctx.fillRect(x - 10, WALL_TOP + 60, 22, 12);
  }
  function scene(g, api) {
    ctx.fillStyle = theme.sky; ctx.fillRect(PX, PY, PW, PH);
    if (theme.stars) { ctx.fillStyle = C.L; STARS.forEach(([x, y]) => ctx.fillRect(x, y, 3, 3)); }
    if (theme.moon) ctx.drawImage(IMG.moon, 70, 126);
    else { ctx.fillStyle = C.M; ctx.fillRect(86, 140, 40, 40); ctx.fillRect(78, 148, 56, 24); ctx.fillRect(94, 132, 24, 56);   // sun
      ctx.fillRect(250, 170, 70, 12); ctx.fillRect(262, 160, 44, 10); ctx.fillRect(360, 210, 60, 12); ctx.fillRect(370, 200, 38, 10); }   // clouds
    const wallOff = g.dist * 0.5;
    bricks(wallOff, WALL_TOP, G);
    ctx.fillStyle = theme.ledge; ctx.fillRect(PX, WALL_TOP - 6, PW, 6);
    for (const w of WINDOWS) {
      const x = PX + ((w.x - wallOff) % WALL_LOOP + WALL_LOOP) % WALL_LOOP - 40;
      if (x > PX + PW || x + 48 < PX) continue;
      ctx.fillStyle = theme.frame; ctx.fillRect(x - 4, w.y - 4, 48, 58);
      ctx.fillStyle = w.lit ? theme.winLit : theme.winDark; ctx.fillRect(x, w.y, 40, 50);
      ctx.fillStyle = theme.frame; ctx.fillRect(x + 18, w.y, 4, 50); ctx.fillRect(x, w.y + 22, 40, 4);
    }
    const lampGap = 520, lo = g.dist % lampGap;
    for (let x = PX + 260 - lo; x < PX + PW + 100; x += lampGap) lamp(x);
    // street
    ctx.fillStyle = theme.street; ctx.fillRect(PX, G, PW, PB - G);
    ctx.fillStyle = theme.curb; ctx.fillRect(PX, G, PW, 5);
    ctx.fillStyle = theme.dash; const off = g.dist % 60; for (let x = PX - off; x < PX + PW; x += 60) ctx.fillRect(x, G + 44, 24, 4);
  }

  function drawItems(g, api) {
    for (const it of g.items) if (it.type === 'hole') {
      ctx.fillStyle = C.K; ctx.fillRect(it.x, G, it.w, PB - G);
      ctx.fillStyle = C.M; ctx.fillRect(it.x - 4, G, 4, 10); ctx.fillRect(it.x + it.w, G, 4, 10);
    }
    const dark = theme !== THEMES.night;          // light wall: obstacles go dark with a black outline
    const fill = dark ? C.D : C.L, hi = dark ? C.L : C.M;
    const box = (x, y, w, h, f) => { ctx.fillStyle = C.K; ctx.fillRect(x - 3, y - 3, w + 6, h + 3); ctx.fillStyle = f; ctx.fillRect(x, y, w, h); };
    for (const it of g.items) {
      if (it.type === 'fish') ctx.drawImage(IMG.fish, it.x, it.y);
      else if (it.type === 'bin') {
        box(it.x, G - 44, 40, 44, fill);                                     // can
        box(it.x - 4, G - 52, 48, 7, fill);                                  // lid
        ctx.fillStyle = C.K; ctx.fillRect(it.x + 12, G - 60, 16, 6);         // handle
        ctx.fillStyle = hi; ctx.fillRect(it.x + 8, G - 38, 4, 32); ctx.fillRect(it.x + 18, G - 38, 4, 32); ctx.fillRect(it.x + 28, G - 38, 4, 32);
      } else if (it.type === 'crates') {
        for (let k = 0; k < 2; k++) {
          const y = G - 42 * (k + 1) + 3;
          box(it.x, y, 46, 39, dark ? C.D : C.M);
          ctx.fillStyle = dark ? C.K : C.K; ctx.fillRect(it.x, y + 17, 46, 4); ctx.fillRect(it.x + 21, y, 4, 39);
          ctx.fillStyle = hi; ctx.fillRect(it.x + 4, y + 4, 12, 3); ctx.fillRect(it.x + 29, y + 24, 12, 3);
        }
      } else if (it.type === 'line') {
        ctx.fillStyle = dark ? C.K : C.M; ctx.fillRect(it.x, G - 120, 6, 120); ctx.fillRect(it.x + 124, G - 120, 6, 120);
        ctx.fillStyle = dark ? C.K : C.L; ctx.fillRect(it.x, G - 115, 130, 4);
        box(it.x + 10, G - 108, 46, 10, fill); box(it.x + 18, G - 98, 30, 24, fill);      // shirt
        box(it.x + 64, G - 108, 12, 42, fill);                                          // sock
        box(it.x + 86, G - 108, 28, 78, fill);                                          // towel
        ctx.fillStyle = hi; ctx.fillRect(it.x + 90, G - 92, 20, 4); ctx.fillRect(it.x + 90, G - 72, 20, 4); ctx.fillRect(it.x + 24, G - 92, 18, 3);
      } else if (it.type === 'bat') {
        const b = dark ? (Math.floor(it.ph / 2) % 2 ? IMG.batD1 : IMG.batD2) : (Math.floor(it.ph / 2) % 2 ? IMG.bat1 : IMG.bat2);
        ctx.drawImage(b, it.x, G - 48 + Math.sin(it.ph) * 3);
      }
    }
  }

  function drawCat(g, x, y) {
    if (ducking(g)) ctx.drawImage(IMG.duck, x, y - 52);
    else if (!g.ground) ctx.drawImage(IMG.jump, x, y - 46);
    else ctx.drawImage(Math.floor(g.t / 5) % 2 ? IMG.runB : IMG.runA, x, y - 50);
  }

  return createTapGame(canvas, hooks, {
    title: 'ALLEY ESCAPE',
    help: ['THE BOXER IS ON YOUR TAIL!', '', 'TAP OR PRESS JUMP TO JUMP.', 'HOLD DUCK OR SWIPE DOWN', 'TO DUCK.', '', 'JUMP BINS, CRATES AND', 'OPEN MANHOLES. DUCK UNDER', 'WASHING LINES AND BATS.', '', 'BUMP TWICE AND THE', 'BOXER CATCHES YOU.', 'FISH ARE WORTH 10.'],
    hint: ['TAP = JUMP', 'SWIPE DOWN = DUCK'],
    readyHow: ['JUMP: TAP OR PRESS JUMP', 'DUCK: HOLD DUCK OR SWIPE DOWN', 'KEEP AHEAD OF THE BOXER'],
    // JUMP sits under the thumb the player uses most (left-handed setting swaps the sides).
    buttons: (() => {
      const lh = hooks.leftHanded(), y = 918, h = 96, w = 196;
      const jumpX = lh ? 28 : 256, duckX = lh ? 256 : 28;
      return [
        { label: 'DUCK', x: duckX, y, w, h, down(g) { g.duckHold = true; duck(g); }, up(g) { g.duckHold = false; } },
        { label: 'JUMP', x: jumpX, y, w, h, down(g, api) { jump(g, api); } },
      ];
    })(),
    newGame() {
      return { running: false, dist: 0, fish: 0, score: 0, t: 0, cx: 150, cy: G, vy: 0, ground: true, duck: 0, duckHold: false,
        items: [{ type: 'fish', x: 300, y: G - 34, w: 36 }, { type: 'fish', x: 342, y: G - 34, w: 36 }, { type: 'fish', x: 384, y: G - 34, w: 36 }],
        until: 260, danger: 0, inv: 0, pops: [], speed: 5, dogY: 0, dogVy: 0, dogDuck: false };
    },
    score: (g) => g.score,
    update(g, dt, api) {
      g.t += dt;
      if (!g.running) return;
      g.speed = Math.min(9.5, 5 + g.dist / 1800);
      const sp = g.speed * dt;
      g.dist += sp;
      g.score = Math.floor(g.dist / 10) + g.fish * 10;
      g.duck = Math.max(0, g.duck - dt); g.inv = Math.max(0, g.inv - dt);
      if (g.inv <= 0) g.danger = Math.max(0, g.danger - 0.003 * dt);
      for (const it of g.items) { it.x -= it.type === 'bat' ? sp + 2 * dt : sp; it.ph += 0.2 * dt; }
      g.items = g.items.filter((it) => it.x + it.w > -30);
      dogMove(g, dt);
      g.until -= sp;
      if (g.until <= 0) { const w = spawn(g, W + 20); g.until = w + 220 + Math.random() * 200 + g.speed * 12; }
      const mid = g.cx + 40, overHole = g.items.some((i) => i.type === 'hole' && mid > i.x + 8 && mid < i.x + i.w - 8);
      if (g.ground && overHole) g.ground = false;
      if (!g.ground) {
        g.vy += 0.9 * dt; g.cy += g.vy * dt;
        if (g.vy >= 0 && g.cy >= G && g.cy <= G + 18 && !overHole) { g.cy = G; g.vy = 0; g.ground = true; }
        if (g.cy > G + 140) { api.end('FELL IN!'); return; }
      }
      const cr = ducking(g) ? [g.cx + 10, g.cy - 20, 66, 20] : [g.cx + 16, g.cy - 34, 52, 34];
      for (const it of g.items) {
        if (it.type === 'fish') {
          if (!it.hit && hit(cr, [it.x, it.y, 36, 24])) { it.hit = true; it.x = -999; g.fish++; api.beep(1200, 0.04); g.pops.push({ x: g.cx + 40, y: g.cy - 64, t: 30 }); }
          continue;
        }
        let box = null;
        if (it.type === 'bin') box = [it.x, G - 50, 40, 50];
        else if (it.type === 'crates') box = [it.x, G - 84, 46, 84];
        else if (it.type === 'line') box = [it.x + 10, G - 104, 110, 76];
        else if (it.type === 'bat') box = [it.x, G - 48 + Math.sin(it.ph) * 3, 36, 16];
        if (box && !it.hit && g.inv <= 0 && hit(cr, box)) {
          it.hit = true; g.danger += 1; g.inv = 50; api.beep(150, 0.15); api.buzz(false);
          if (g.danger >= 2) { api.end('CAUGHT!'); return; }
        }
      }
      for (const p of g.pops) p.t -= dt;
      g.pops = g.pops.filter((p) => p.t > 0);
    },
    draw(g, api) {
      ctx = api.ctx;
      scene(g, api);
      drawItems(g, api);
      if (!(g.inv > 0 && Math.floor(g.t / 4) % 2)) drawCat(g, g.cx, g.cy);
      const dx = dogX(g), dy = g.dogY || 0;
      const dog = g.dogDuck ? IMG.dogDuck : dy < 0 ? IMG.dogA : Math.floor(g.t / 5) % 2 ? IMG.dogB : IMG.dogA;
      ctx.drawImage(dog, dx, G - 60 + dy);
      if (g.danger > 0.9) api.txt('WOOF!', dx + 67, G - 82 + dy, 11, theme === THEMES.night ? C.L : C.K, 'center');
      // "+10" in black on the light wall (light on the night background)
      for (const p of g.pops) api.txt('+10', p.x, p.y - (30 - p.t), 14, theme === THEMES.night ? C.L : C.K, 'center');
    },
    hud(g, api) { ctx = api.ctx; ctx.drawImage(IMG.fishHud, 140, 62); api.txt('x' + g.fish, 174, 82, 16, C.K); },
    titleArt(t, api) {
      ctx = api.ctx;
      // Art band between the BEST line (y 220) and the buttons (y 640).
      const top = 244, GY = 600;
      ctx.fillStyle = theme.sky; ctx.fillRect(0, top, W, GY - top);
      if (theme.stars) { ctx.fillStyle = C.L; [[40, 270], [130, 258], [400, 276], [300, 262]].forEach(([x, y]) => ctx.fillRect(x, y, 3, 3)); }
      ctx.fillStyle = theme.mortar; ctx.fillRect(0, top + 60, W, GY - top - 60);
      ctx.fillStyle = theme.brick;
      for (let row = 0, y = top + 60; y < GY; row++, y += 22) for (let x = -((t * 0.6 + (row % 2) * 22) % 44) - 44; x < W; x += 44) ctx.fillRect(x + 2, y + 2, 40, Math.min(18, GY - y - 2));
      ctx.fillStyle = theme === THEMES.day ? C.K : C.M; ctx.fillRect(360, top + 80, 6, GY - top - 80); ctx.fillRect(330, top + 76, 36, 6);
      ctx.fillStyle = theme.lampHead; ctx.fillRect(320, top + 80, 22, 12);
      ctx.fillStyle = theme.street; ctx.fillRect(0, GY, W, 24); ctx.fillStyle = theme.curb; ctx.fillRect(0, GY, W, 5);
      const f = Math.floor(t / 6) % 2;
      ctx.drawImage(f ? IMG.titleCatB : IMG.titleCatA, 250, GY - 75);
      ctx.drawImage(f ? IMG.titleDogB : IMG.titleDogA, 10, GY - 90);
      ctx.fillStyle = C.D; ctx.fillRect(0, 960, W, 80); ctx.fillStyle = C.K; ctx.fillRect(0, 960, W, 6);
    },
    revive(g) {
      // Second chance: back on the street, the boxer falls back, the next stretch is clear.
      g.danger = 0; g.inv = 120; g.cy = G; g.vy = 0; g.ground = true; g.duck = 0; g.duckHold = false;
      g.items = g.items.filter((it) => it.type === 'fish' || it.x > g.cx + 420 || it.x + it.w < g.cx - 40);
      g.until = Math.max(g.until, 300);
    },
    down(g, x, y) { pDown = { y, sw: false }; },
    move(g, x, y) { if (!pDown || pDown.sw) return; if (y - pDown.y > 30) { pDown.sw = true; duck(g); } },
    up(g, api) { if (pDown && !pDown.sw) jump(g, api); pDown = null; },
    key(g, key, isDown, api) {
      if (key === ' ' || key === 'ArrowUp' || key === 'w') { if (isDown) jump(g, api); return true; }
      if (key === 'ArrowDown' || key === 's') { g.duckHold = isDown; if (isDown) duck(g); return true; }
      return false;
    },
    release(g) { g.duckHold = false; pDown = null; },
  });
}
