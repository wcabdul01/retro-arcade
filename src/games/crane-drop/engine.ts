// @ts-nocheck
/* Crane Drop: tap to drop each floor of a tower from a moving crane. The
 * overhang is sliced off, so the tower narrows unless the drops line up.
 * Three perfect drops in a row widen it again. Night falls at 30 floors.
 * Ported from the approved browser prototype ("Tower Stack", Dec 2026). */
import type { Engine, EngineHooks } from "../shared/engine";
import { createTapGame, C, W, PX, PY, PW, PH, PB } from "../shared/tapGameShell";

const BH = 36, BASEY = PB - 70, FULL = 220;
const CLOUD = ["..####....", ".#######..", "##########"];
const MOON = ["..####..", ".######.", "##o#####", "########", "#####oo#", "########", ".######.", "..####.."];
const STARS = [[60, 160], [150, 130], [230, 200], [90, 280], [300, 250], [430, 300], [200, 400]];
// Distant skyline: [x, height] of each building behind the tower.
const SKYLINE = [[PX, 110], [PX + 48, 150], [PX + 300, 130], [PX + 348, 170], [PX + 396, 120]];

export function createCraneEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
  let ctx = null;

  function next(g) {
    const top = g.floors[g.floors.length - 1];
    g.dir = g.floors.length % 2 ? 1 : -1;
    g.cur = { x: g.dir > 0 ? PX : PX + PW - top.w, w: top.w };
  }
  function drop(g, api) {
    if (!g.cur || g.ending) return;
    const top = g.floors[g.floors.length - 1], c = g.cur, d = c.x - top.x, y = BASEY - g.floors.length * BH;
    if (Math.abs(d) <= 5) {
      c.x = top.x; g.streak++;
      api.beep(880 + Math.min(g.streak, 10) * 60, 0.08);
      g.pops.push({ x: c.x + c.w / 2, y, t: 40, s: 'PERFECT' + (g.streak > 1 ? ' x' + g.streak : '') });
      if (g.streak >= 3 && c.w < FULL) { c.x = Math.max(PX, c.x - 6); c.w = Math.min(FULL, c.w + 12); }
    } else {
      const l = Math.max(c.x, top.x), r = Math.min(c.x + c.w, top.x + top.w);
      if (r - l <= 0) {
        g.debris.push({ x: c.x, y, w: c.w, vy: 0, vx: g.dir * 2, a: 0 });
        g.cur = null; g.ending = 50; return;
      }
      g.debris.push({ x: d > 0 ? r : c.x, y, w: c.w - (r - l), vy: 0, vx: d > 0 ? 1.5 : -1.5, a: 0 });
      c.x = l; c.w = r - l; g.streak = 0; api.beep(520, 0.06);
    }
    g.floors.push({ x: c.x, w: c.w });
    g.score = g.floors.length - 1;
    if (g.score % 10 === 0) api.buzz(false);
    if (!g.night && g.score >= 30) { g.night = true; g.toast = 120; api.beep(330, 0.2, 'triangle', 0.06); }
    next(g);
  }
  /** The crane's lattice arm across the top of the play window. */
  function jib(ink, y) {
    ctx.fillStyle = ink;
    ctx.fillRect(PX, y, PW, 3); ctx.fillRect(PX, y + 14, PW, 8);
    for (let x = PX; x < PX + PW; x += 20) {
      for (let k = 0; k < 10; k++) { ctx.fillRect(x + k, y + 3 + k * 1.1, 2, 2); ctx.fillRect(x + 10 + k, y + 14 - k * 1.1, 2, 2); }
    }
  }
  function block(x, y, w, fill, win) {
    ctx.fillStyle = C.K; ctx.fillRect(x, y, w, BH);
    ctx.fillStyle = fill; ctx.fillRect(x + 3, y + 3, w - 6, BH - 6);
    ctx.fillStyle = win; for (let wx = x + 10; wx <= x + w - 20; wx += 22) ctx.fillRect(wx, y + 11, 10, 14);
  }

  return createTapGame(canvas, hooks, {
    title: 'CRANE DROP',
    scoreLabel: 'FLOORS',
    help: ['TAP THE SCREEN OR PRESS', 'A, B OR DOWN TO DROP', 'THE FLOOR FROM THE CRANE.', '', 'ANY OVERHANG FALLS OFF,', 'SO THE TOWER GETS THINNER.', '', 'LINE IT UP FOR PERFECT.', '3 PERFECTS IN A ROW', 'WIDEN THE TOWER AGAIN.', '', 'MISS COMPLETELY', 'AND THE GAME ENDS.'],
    hint: ['TAP TO DROP', 'LINE IT UP FOR PERFECT'],
    readyHow: ['TAP, A OR B TO DROP', 'PERFECT DROPS KEEP IT WIDE'],
    firstTapStartsOnly: true,
    controls: (() => {
      const dropC = { label: 'DROP', down(g, api) { drop(g, api); } };
      return { down: dropC, a: dropC, b: dropC };
    })(),
    newGame() {
      const g = { running: false, score: 0, t: 0, floors: [{ x: W / 2 - FULL / 2, w: FULL }], cur: null, dir: 1, cam: 0, streak: 0, debris: [], pops: [], ending: 0, night: false, toast: 0, clouds: [{ x: 60, y: 220 }, { x: 300, y: 330 }, { x: 180, y: 520 }] };
      next(g);
      return g;
    },
    score: (g) => g.score,
    update(g, dt, api) {
      ctx = api.ctx;
      g.t += dt;
      for (const c of g.clouds) { c.x -= 0.3 * dt; if (c.x < -90) c.x = W + 10; }
      if (!g.running) return;
      const camT = Math.max(0, (PY + 260) - (BASEY - g.floors.length * BH));
      g.cam += (camT - g.cam) * Math.min(1, 0.12 * dt);
      if (g.cur) {
        g.cur.x += g.dir * (2.6 + Math.min(5, g.score * 0.12)) * dt;
        if (g.cur.x < PX) { g.cur.x = PX; g.dir = 1; }
        if (g.cur.x + g.cur.w > PX + PW) { g.cur.x = PX + PW - g.cur.w; g.dir = -1; }
      }
      for (const b of g.debris) { b.vy += 0.6 * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.a += 0.03 * b.vx * dt; }
      g.debris = g.debris.filter((b) => b.y + g.cam < PB + 200);
      for (const p of g.pops) p.t -= dt;
      g.pops = g.pops.filter((p) => p.t > 0);
      g.toast = Math.max(0, g.toast - dt);
      if (g.ending > 0) { g.ending -= dt; if (g.ending <= 0) { g.ending = 0; api.end('MISSED!'); } }
    },
    draw(g, api) {
      ctx = api.ctx;
      const n = g.night, ink = n ? C.L : C.K;
      ctx.fillStyle = n ? C.D : C.L; ctx.fillRect(PX, PY, PW, PH);
      if (n) { ctx.fillStyle = C.L; STARS.forEach(([x, y]) => ctx.fillRect(x, y, 4, 4)); api.spr(MOON, 360, 150, 6, { '#': C.L, 'o': C.M }); }
      for (const c of g.clouds) { const cy = ((c.y + g.cam * 0.3) % (PH + 60)) + PY - 30; api.spr(CLOUD, c.x, cy, 8, { '#': n ? C.K : C.M }); }
      // distant skyline behind the tower (moves at half the camera speed)
      const sky = BASEY + 40 + g.cam * 0.5;
      if (sky - 150 < PB) {
        ctx.fillStyle = n ? C.K : C.M;
        for (const [x, h] of SKYLINE) ctx.fillRect(x, sky - h, 42, h);
        ctx.fillStyle = n ? C.L : C.D;
        for (const [x, h] of SKYLINE) for (let wy = sky - h + 12; wy < sky - 10; wy += 24) ctx.fillRect(x + 10, wy, 6, 8);
      }
      const gy = BASEY + g.cam;
      if (gy < PB) {
        ctx.fillStyle = n ? C.K : C.D; ctx.fillRect(PX, gy + 40, PW, PB - gy);
        const f = g.floors[0];
        ctx.fillStyle = C.K; ctx.fillRect(f.x - 10, gy, f.w + 20, 44);
        ctx.fillStyle = n ? C.L : C.M; ctx.fillRect(f.x + f.w / 2 - 14, gy + 14, 28, 30);
      }
      for (let i = 1; i < g.floors.length; i++) {
        const f = g.floors[i], y = BASEY - i * BH + g.cam;
        if (y > PB || y + BH < PY) continue;
        block(f.x, y, f.w, i % 2 ? C.D : C.M, n ? C.L : (i % 2 ? C.L : C.D));
        if (i % 3 === 0) { ctx.fillStyle = C.K; ctx.fillRect(f.x - 4, y + BH - 5, f.w + 8, 5); }   // balcony every 3rd floor
      }
      // height ruler down the left side, a tick and label every 5 floors
      const topY = Math.max(PY, BASEY - (g.floors.length - 1) * BH + g.cam), baseY = Math.min(PB, gy);
      if (baseY > topY) {
        ctx.fillStyle = n ? C.M : C.D; ctx.fillRect(PX + 8, topY, 3, baseY - topY);
        for (let i = 5; i < g.floors.length; i += 5) {
          const y = BASEY - i * BH + g.cam;
          if (y < PY || y > PB) continue;
          ctx.fillRect(PX + 8, y, 12, 3); api.txt(i + 'F', PX + 24, y + 6, 10, ink);
        }
      }
      for (const b of g.debris) { ctx.save(); ctx.translate(b.x + b.w / 2, b.y + g.cam + BH / 2); ctx.rotate(b.a); block(-b.w / 2, -BH / 2, b.w, C.M, C.D); ctx.restore(); }
      if (g.cur) {
        const y = BASEY - g.floors.length * BH + g.cam, cx = g.cur.x + g.cur.w / 2;
        ctx.fillStyle = ink;
        ctx.fillRect(cx - 15, PY + 34, 30, 10);                         // trolley on the jib
        ctx.fillRect(cx - 1, PY + 44, 3, Math.max(0, y - PY - 52));     // cable
        ctx.fillRect(cx - 10, y - 10, 20, 6); ctx.fillRect(cx - 10, y - 10, 4, 10); ctx.fillRect(cx + 6, y - 10, 4, 10);
        block(g.cur.x, y, g.cur.w, C.K, C.M);
      }
      jib(ink, PY + 12);
      for (const p of g.pops) api.txt(p.s, p.x, p.y + g.cam - (40 - p.t), 14, ink, 'center');
      if (g.toast > 0) api.txt('NIGHT FALLS', W / 2, 300, 18, C.L, 'center');
    },
    hud(g, api) { api.txt('STREAK', 190, 48, 12, C.D, 'center'); api.txt('x' + g.streak, 190, 84, 16, C.K, 'center'); },
    titleArt(t, api) {
      ctx = api.ctx;
      // Art band: between the BEST line (y 220) and the buttons (y 640).
      const GY = 600;
      api.spr(CLOUD, 30, 290, 8, { '#': C.M }); api.spr(CLOUD, 340, 330, 8, { '#': C.M });
      for (let i = 0; i < 5; i++) {
        const w = 170 - i * 8, x = W / 2 - w / 2 + ((i * 37) % 11 - 5);
        block(x, GY - (i + 1) * BH, w, i % 2 ? C.D : C.M, i % 2 ? C.L : C.D);
      }
      const sx = W / 2 + Math.sin(t / 30) * 90, hy = GY - 5 * BH - 56;
      ctx.fillStyle = C.K; ctx.fillRect(sx - 1, 244, 3, hy - 244 - 8); ctx.fillRect(sx - 10, hy - 10, 20, 6);
      block(sx - 70, hy, 140, C.K, C.M);
      ctx.fillStyle = C.K; ctx.fillRect(0, GY, W, 8); ctx.fillStyle = C.D; ctx.fillRect(0, GY + 8, W, 16);
      // Footer strip under the buttons.
      ctx.fillStyle = C.D; ctx.fillRect(0, 960, W, 80); ctx.fillStyle = C.K; ctx.fillRect(0, 960, W, 6);
    },
    revive(g) {
      // Second chance: the missed floor is forgiven and the crane swings back.
      g.ending = 0; g.streak = 0; next(g);
    },
    down(g, x, y, api) { drop(g, api); },
    key(g, key, isDown, api) {
      if (!isDown) return key === ' ' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'Enter';
      if (key === ' ' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'Enter' || key === 'w' || key === 's') { drop(g, api); return true; }
      return false;
    },
  });
}
