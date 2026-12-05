// @ts-nocheck
/* Retro Cricket engine, ported from the approved browser prototype.
 * Draws the whole 480x1040 game onto one canvas; the Phaser host scene shows it
 * as a texture and forwards input. Hooks connect it to the app (sound setting,
 * ads, high scores, sharing, back to the lobby). */
import type { EngineHooks, Engine } from "../shared/engine";

export function createCricketEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
const C = canvas, x = C.getContext('2d');
const GW = 480, GH = 1040;
const K = '#16170f', D = '#545a41', M = '#7e8562', L = '#abb18c', T = '#9ba17c';
const FONT = "'Press Start 2P', monospace";
const rand = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const pick = a => a[Math.floor(rand() * a.length)], RAD = Math.PI / 180;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let seed = 7; const srand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Draw scale: the host's canvas is RENDER_SCALE times the 480x1040 layout.
const SC = C.width / GW;

/* ---------- sound ---------- */
let AC = null, muted = false;
function unlock() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); }
function tone(f, d = .05, type = 'square', vol = .035, delay = 0) {
  if (!AC || !hooks.soundOn()) return;
  vol *= 1.7;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02);
}
const tune = (n, len = .1) => n.forEach((f, i) => tone(f, len, 'square', .045, i * len));
function crowd(d = .9, vol = .05) {
  if (!AC || !hooks.soundOn()) return;
  vol *= 1.5;
  const buf = AC.createBuffer(1, Math.floor(AC.sampleRate * d), AC.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (rand() * 2 - 1) * Math.sin(Math.PI * i / ch.length);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1100; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start();
}

/* ---------- main-canvas helpers ---------- */
function txt(s, px, py, size = 12, col = K, align = 'center') { x.font = `${size}px ${FONT}`; x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, px, py); }
function txtS(s, px, py, size, align = 'center') { txt(s, px + 3, py + 3, size, D, align); txt(s, px, py, size, K, align); }
function box(px, py, w, h, fill, stroke = K, lw = 3) { if (fill) { x.fillStyle = fill; x.fillRect(px, py, w, h); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.strokeRect(px, py, w, h); } }
// Same look as the buttons in every other menu: dark with light text; the chosen one is darkest.
function button(r, on, label, extra) {
  box(r.x, r.y, r.w, r.h, on ? K : D, K, 4);
  if (on) { x.fillStyle = L; x.beginPath(); x.moveTo(r.x + 12, r.y + r.h / 2 - 6); x.lineTo(r.x + 20, r.y + r.h / 2); x.lineTo(r.x + 12, r.y + r.h / 2 + 6); x.fill(); }
  if (extra) extra(L); else txt(label, r.x + r.w / 2, r.y + r.h / 2 + 1, 12, L);
}
function pips(n, px, py, col) { for (let i = 0; i < 5; i++) { x.fillStyle = col; if (i < n) x.fillRect(px + i * 10, py, 7, 7); else { x.strokeStyle = col; x.lineWidth = 1.5; x.strokeRect(px + i * 10 + .75, py + .75, 5.5, 5.5); } } }

/* ---------- pixel buffer: 210x342, drawn 2x into the 420x684 playfield ---------- */
const BW = 210, BH = 342, PFX = 30, PFY = 90;
const BUF = document.createElement('canvas'); BUF.width = BW; BUF.height = BH;
const b = BUF.getContext('2d');
const R = (px, py, w, h, c) => { b.fillStyle = c; b.fillRect(Math.round(px), Math.round(py), w, h); };
const P = (px, py, c) => R(px, py, 1, 1, c);
function Ln(x0, y0, x1, y1, c, th = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy; const o = Math.floor(th / 2);
  for (;;) { R(x0 - o, y0 - o, th, th, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
const limb = (x0, y0, x1, y1, c = L, th = 3) => { Ln(x0, y0, x1, y1, K, th + 2); Ln(x0, y0, x1, y1, c, th); };
function disc(cx, cy, r, c) { cx = Math.round(cx); cy = Math.round(cy); for (let yy = -r; yy <= r; yy++) { const w = Math.floor(Math.sqrt(r * r + r * .8 - yy * yy)); R(cx - w, cy + yy, 2 * w + 1, 1, c); } }
function ell(cx, cy, rx, ry, c) { for (let yy = -ry; yy <= ry; yy++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (yy * yy) / (ry * ry || 1)))); R(cx - w, cy + yy, 2 * w + 1, 1, c); } }
function orect(px, py, w, h, fill) { R(px + 1, py + 1, w - 2, h - 2, fill); R(px + 1, py, w - 2, 1, K); R(px + 1, py + h - 1, w - 2, 1, K); R(px, py + 1, 1, h - 2, K); R(px + w - 1, py + 1, 1, h - 2, K); }

/* ---------- pitch view background (behind the batter) ---------- */
const PX = 105;
const pY = p => 86 + 200 * (.35 * p * p + .65 * p);
const laneW = p => lerp(3.5, 16, p);
const pitchBG = document.createElement('canvas'); pitchBG.width = BW; pitchBG.height = BH;
const HEADS_P = [];
(() => {
  seed = 11;
  R(0, 0, BW, BH, M);
  // stands: roof, four tiers
  R(0, 0, BW, 47, D); R(0, 0, BW, 5, K); R(0, 5, BW, 1, M);
  for (let t = 0; t < 4; t++) { const ty = 7 + t * 10; R(0, ty + 9, BW, 1, K); for (let xx = 0; xx < BW; xx += 3) P(xx, ty + 8, M); }
  for (let t = 0; t < 4; t++) for (let xx = 3 + (t % 2) * 2; xx < BW - 3; xx += 5) {
    if (xx > 74 && xx < 134) continue; if (xx < 20 || xx > 189) continue;
    HEADS_P.push({ x: xx, y: 9 + t * 10, s: srand(), c: [L, T, K, L, M][Math.floor(srand() * 5)] });
  }
  // floodlight pylons
  [4, 193].forEach(tx => {
    Ln(tx + 4, 10, tx + 4, 58, K); Ln(tx + 9, 10, tx + 9, 58, K);
    for (let yy = 14; yy < 56; yy += 6) { Ln(tx + 4, yy, tx + 9, yy + 6, K); Ln(tx + 9, yy, tx + 4, yy + 6, D); }
    orect(tx, 0, 14, 11, L); Ln(tx + 4, 1, tx + 4, 9, T); Ln(tx + 9, 1, tx + 9, 9, T); Ln(tx + 1, 5, tx + 12, 5, T);
  });
  // sight screen
  orect(78, 12, 54, 37, L); for (let xx = 84; xx < 130; xx += 6) Ln(xx, 14, xx, 46, T);
  // boundary boards
  for (let i = 0, xx = 0; xx < BW; xx += 21, i++) { orect(xx, 48, 21, 9, i % 2 ? L : D); R(xx + 6, 51, 9, 3, i % 2 ? D : T); }
  R(0, 58, BW, 1, D); for (let xx = 0; xx < BW; xx += 4) R(xx, 58, 2, 1, K);
  // outfield stripes
  let yy = 59, k = 0;
  while (yy < BH) { const h = Math.round(5 + k * 4.2); R(0, yy, BW, Math.min(h, BH - yy), k % 2 ? M : T); yy += h; k++; }
  // pitch
  for (let r = 66; r < BH; r++) { const t = (r - 66) / (BH - 66), hw = Math.round(lerp(14, 62, t)); R(PX - hw, r, 2 * hw + 1, 1, L); P(PX - hw, r, D); P(PX + hw, r, D); }
  for (let i = 0; i < 160; i++) { const r = 70 + Math.floor(srand() * 270), t = (r - 66) / (BH - 66), hw = lerp(14, 62, t) - 3; P(PX - hw + srand() * hw * 2, r, T); }
  for (let i = 0; i < 40; i++) P(PX - 8 + srand() * 16, 74 + srand() * 12, T);
  for (let i = 0; i < 90; i++) P(PX - 30 + srand() * 60, 282 + srand() * 26, T);
  // creases
  Ln(PX - 15, 73, PX + 15, 73, K); Ln(PX - 24, 82, PX + 24, 82, K);
  Ln(PX - 80, 290, PX + 80, 290, K); Ln(PX - 52, 290, PX - 56, BH, K); Ln(PX + 52, 290, PX + 56, BH, K);
  // far stumps
  [103, 105, 107].forEach(sx => Ln(sx, 63, sx, 72, K)); R(102, 62, 3, 1, K); R(106, 62, 3, 1, K);
  pitchBG.getContext('2d').drawImage(BUF, 0, 0);
})();

/* ---------- field view background (top down) ---------- */
const FOX = 105, FOY = 180, FRX = 94, FRY = 146;
const fxp = v => FOX + v * FRX, fyp = v => FOY - v * FRY;
const kOf = (px, py) => Math.hypot((px - FOX) / FRX, (py - FOY) / FRY);
const fieldBG = document.createElement('canvas'); fieldBG.width = BW; fieldBG.height = BH;
const HEADS_F = [];
(() => {
  seed = 23;
  for (let yy = 0; yy < BH; yy++) for (let xx = 0; xx < BW; xx++) {
    const k = kOf(xx, yy);
    let c;
    if (k <= 1) c = Math.floor((xx + 3) / 14) % 2 ? M : T;
    else if (k <= 1.045) { const a = Math.atan2(yy - FOY, xx - FOX) / RAD + 180; c = Math.floor(a / 10) % 2 ? L : D; }
    else if (k <= 1.06) c = K;
    else c = Math.floor((k - 1.06) / .055) % 2 ? D : K;
    P(xx, yy, c);
  }
  for (let a = 0; a < 360; a += .4) P(fxp(Math.sin(a * RAD)), fyp(Math.cos(a * RAD)), K);
  for (let a = 0; a < 360; a += 5) { if (Math.floor(a / 5) % 2) continue; P(fxp(Math.sin(a * RAD) * .45), FOY - 14 - Math.cos(a * RAD) * .45 * FRY, L); }
  orect(98, 146, 15, 38, L); for (let i = 0; i < 24; i++) P(100 + srand() * 11, 148 + srand() * 34, T);
  Ln(96, 152, 114, 152, K); Ln(96, 178, 114, 178, K);
  R(102, 148, 7, 2, K); R(102, 180, 7, 2, K);
  for (let k = 1.1; k < 2.2; k += .055) {
    const circ = Math.PI * (FRX + FRY) * k, n = Math.floor(circ / 5);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + k * 3, px = FOX + Math.cos(a) * FRX * k, py = FOY + Math.sin(a) * FRY * k;
      if (px < 2 || px > BW - 4 || py < 2 || py > BH - 4) continue;
      HEADS_F.push({ x: Math.round(px), y: Math.round(py), s: srand(), c: [L, T, M, L][Math.floor(srand() * 4)] });
    }
  }
  fieldBG.getContext('2d').drawImage(BUF, 0, 0);
})();

/* ---------- sprites ---------- */
function drawCrowdP(jump) {
  HEADS_P.forEach(h => {
    const up = jump && (Math.floor(h.s * 7 + blink / 110) % 2) ? 1 : 0;
    R(h.x - 1, h.y + 3 - up, 4, 2, h.c);
    R(h.x, h.y - up, 2, 3, h.s < .5 ? T : M); P(h.x, h.y - up, K); P(h.x + 1, h.y - up, h.s < .3 ? K : D);
    if (jump && h.s > .55 && up) { P(h.x - 2, h.y - 2, L); P(h.x + 3, h.y - 2, L); }
  });
}
function drawCrowdF(jump) {
  HEADS_F.forEach(h => {
    const up = jump && (Math.floor(h.s * 7 + blink / 110) % 2) ? 1 : 0;
    R(h.x - 1, h.y + 1 - up, 3, 2, h.c); P(h.x, h.y - up, h.s < .5 ? T : M);
    if (jump && h.s > .6 && up) P(h.x + 2, h.y - 2, L);
  });
}
const PAL = { K: K, d: D, m: M, t: T, l: L };
function spr(rows, x0, y0, s = 1) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = PAL[r[i]]; if (c) R(x0 + i * s, y0 + j * s, s, s, c); } }); }
function headAt(cx, cy, r, top = K) { disc(cx, cy, r + 1, K); disc(cx, cy, r, M); R(cx - r + 1, cy - r, 2 * r - 1, Math.max(1, Math.floor(r / 2)), top); }
function drawUmpire(out) {
  // The umpire stands straight behind the far stumps (x 105), a few steps back.
  const ux = PX, uy = 62;
  ell(ux, uy, 7, 1, D);
  limb(ux - 2, uy - 11, ux - 3, uy - 1, D, 2); limb(ux + 2, uy - 11, ux + 3, uy - 1, D, 2);
  R(ux - 5, uy - 1, 4, 2, K); R(ux + 2, uy - 1, 4, 2, K);
  limb(ux - 5, uy - 21, ux - 6, uy - 12, L, 2);
  orect(ux - 5, uy - 23, 11, 14, L); R(ux + 3, uy - 22, 2, 12, T); R(ux - 1, uy - 21, 1, 9, T);
  headAt(ux, uy - 27, 3, D);
  R(ux - 6, uy - 30, 13, 1, K); orect(ux - 3, uy - 34, 7, 5, L);
  if (out) { limb(ux + 5, uy - 21, ux + 9, uy - 35, L, 2); R(ux + 9, uy - 40, 1, 4, K); }
  else limb(ux + 5, uy - 21, ux + 6, uy - 12, L, 2);
}
function drawBowler(bx, by, fr) {
  bx = Math.round(bx); by = Math.round(by); fr = clamp(Math.abs(Math.round(fr)) || 0, 0, 3);
  ell(bx, by, 7, 1, D);
  const legs = [[[-5, 0], [5, -2]], [[-1, 0], [2, 0]], [[-6, -3], [3, -1]], [[-3, 0], [6, -1]]][fr];
  limb(bx - 2, by - 12, bx + legs[0][0], by + legs[0][1], L, 2); limb(bx + 2, by - 12, bx + legs[1][0], by + legs[1][1], L, 2);
  R(bx + legs[0][0] - 2, by + legs[0][1] - 1, 4, 2, K); R(bx + legs[1][0] - 1, by + legs[1][1] - 1, 4, 2, K);
  const arms = [[[-7, -15], [7, -19]], [[-6, -19], [6, -15]], [[-8, -30], [7, -16]], [[-8, -24], [3, -37]]][fr];
  limb(bx - 4, by - 22, bx + arms[0][0], by + arms[0][1], L, 2);
  orect(bx - 4, by - 24, 9, 13, L); R(bx + 2, by - 23, 2, 11, T); R(bx - 3, by - 13, 7, 1, T);
  headAt(bx, by - 28, 3, K);
  limb(bx + 4, by - 22, bx + arms[1][0], by + arms[1][1], L, 2);
  if (fr === 3) disc(bx + arms[1][0], by + arms[1][1] - 2, 1, K);
}
function drawNonStriker() {
  const nx = 130, ny = 88;
  ell(nx, ny, 8, 1, D);
  orect(nx - 5, ny - 11, 5, 11, L); orect(nx + 1, ny - 11, 5, 11, L); R(nx - 4, ny - 6, 3, 1, T); R(nx + 2, ny - 6, 3, 1, T);
  R(nx - 6, ny - 1, 6, 2, K); R(nx + 1, ny - 1, 6, 2, K);
  orect(nx - 5, ny - 23, 11, 13, L); R(nx + 3, ny - 22, 2, 11, T);
  disc(nx, ny - 27, 4, K); disc(nx, ny - 27, 3, D); R(nx - 2, ny - 29, 2, 1, M);
  limb(nx + 5, ny - 20, nx + 8, ny - 12, L, 2);
  Ln(nx + 8, ny - 12, nx + 12, ny - 1, K, 4); Ln(nx + 8, ny - 12, nx + 12, ny - 1, T, 2);
}
// big batter: side-on stance, seen from behind the stumps, facing the off side
const BATTER_BODY = [
  '........KKKKK...........',
  '......KKdddddKK.........',
  '.....KdddddddddK........',
  '.....KdmmdddddddK.......',
  '....KdddddddddddK.......',
  '....KddddddKKKKKKKK.....',
  '....KdddddKmmmKtKtK.....',
  '.....KddddKmmmmKKKK.....',
  '.....KKdddKmmmKtKtK.....',
  '......KKKKKKmmKKKK......',
  '.......KlllKmmK.........',
  '.....KKllllllKK.........',
  '....KllllllllllK........',
  '...KllllllllllllK.......',
  '...KllllllllllllltK.....',
  '...KlllllllllllllltK....',
  '...KlllllllllllllltK....',
  '...KlllllllllllllltK....',
  '....KllllllllllllltK....',
  '....KllllllllllllltK....',
  '....KtllllllllllllK.....',
  '....KttlllllllllltK.....',
  '....KKttttttttttttK.....',
  '....KlllllllllllllK.....',
  '....KllllllllllllltK....',
  '...KllllltKllllllltK....',
  '...KlllllK.KlllllllK....',
  '..KllllllK..KllllllK....',
  '..KKKKKKKKK.KKKKKKKKKK..',
  '..KllllllllK.KlllllllK..',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KddddddddK.KddddddddK.',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KddddddddK.KddddddddK.',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KltltltlK..KltltltlK..',
  '..KKlllllK....KlllllKK..',
  '.KKKKKKKKKK..KKKKKKKKKK.',
  '.KdddddddddK.KdddddddddK',
  '.KKKKKKKKKKK.KKKKKKKKKKK'];
const BX = 40, BY = 204;
const SH_B = { x: BX + 14, y: BY + 28 }, SH_F = { x: BX + 30, y: BY + 28 };
const HANDS = { stance: { x: BX + 36, y: BY + 50 }, back: { x: BX + 38, y: BY + 22 }, low: { x: BX + 36, y: BY + 56 },
  leg: { x: BX + 8, y: BY + 20 }, straight: { x: BX + 24, y: BY + 8 }, off: { x: BX + 46, y: BY + 40 }, block: { x: BX + 34, y: BY + 54 } };
function drawBatter(h, ang) {
  ell(BX + 24, BY + 92, 30, 3, D);
  limb(SH_B.x, SH_B.y, h.x - 4, h.y + 2, T, 5);
  spr(BATTER_BODY, BX, BY, 2);
  const dx = Math.sin(ang * RAD), dy = -Math.cos(ang * RAD);
  const hx = h.x + dx * 12, hy = h.y + dy * 12, tx = h.x + dx * 62, ty = h.y + dy * 62;
  Ln(h.x, h.y, hx, hy, K, 5); Ln(h.x, h.y, hx, hy, D, 3);
  Ln(hx, hy, tx, ty, K, 11); Ln(hx, hy, tx, ty, T, 7); Ln(hx + dy * 2, hy - dx * 2, tx + dy * 2, ty - dx * 2, L, 2);
  limb(SH_F.x, SH_F.y, h.x + 2, h.y, T, 5);
  R(h.x - 6, h.y - 6, 13, 13, K); R(h.x - 5, h.y - 5, 11, 11, L); R(h.x - 4, h.y, 9, 1, T); R(h.x - 4, h.y + 3, 9, 1, T);
}
function drawNearStumps(fx) {
  const base = 341;
  if (fx > 0) {
    const t = 1 - fx / 700;
    [[100, -40], [105, 10], [110, 46]].forEach(([sx, a]) => { const an = a * Math.min(1, t * 3) * RAD; const ex = sx + Math.sin(an) * 40, ey = base - Math.cos(an) * 40; Ln(sx, base, ex, ey, K, 5); Ln(sx, base, ex, ey, L, 3); });
    [-1, 1].forEach(dir => { const px = 105 + dir * (10 + t * 46), py = 298 - t * 90 + t * t * 100; R(px, py, 6, 3, K); });
    return;
  }
  [100, 105, 110].forEach(sx => { orect(sx - 2, 300, 5, 42, L); R(sx + 1, 302, 1, 39, T); });
  R(97, 297, 8, 3, K); R(106, 297, 8, 3, K);
}
// small standing players for the field view
const MAN = {
  stand: ['..KKK..', '.KdddK.', '.KmmmK.', '..KmK..', '.KlllK.', 'KlllltK', 'KmKlKmK', '.KlltK.', '.KlKlK.', '.KlKlK.', '.KK.KK.'],
  run: ['..KKK..', '.KdddK.', '.KmmmK.', '..KmK..', '.KlllK.', 'KlllltK', 'mKlllKm', '.KlltK.', 'KlK.KlK', 'KK...KK', '.......'],
  arms: ['K.KKK.K', 'mKdddKm', 'KlKmKlK', '.KlmlK.', '.KlllK.', '.KlltK.', '.KlllK.', '.KlltK.', '.KlKlK.', '.KlKlK.', '.KK.KK.'],
  bat: ['..KKK..', '.KKKKK.', '.KdddK.', '..KmK..', '.KlllK.', 'KlllltK', 'KmKlKmKK', '.KlltK.K', '.KlKlK.K', '.KlKlK.K', '.KK.KK..'],
  ump: ['KKKKKKK', '.KlllK.', '.KmmmK.', '..KmK..', '.KlllK.', 'KlllltK', 'KmKlKmK', '.KlllK.', '.KdKdK.', '.KdKdK.', '.KK.KK.'] };
function fieldMan(px, py, shirt = L, cap = K, arms = 0, bat = false, moving = false, ump = false) {
  px = Math.round(px); py = Math.round(py);
  ell(px, py, 4, 1, D);
  const rows = ump ? MAN.ump : arms ? MAN.arms : bat ? MAN.bat : moving && Math.floor(blink / 120) % 2 ? MAN.run : MAN.stand;
  spr(rows, px - 3, py - 10);
}
const TROPHY = [
  '...##########...', '.##.########.##.', '#...#++++++#...#', '#...########...#', '.#..########..#.', '..############..',
  '....########....', '.....######.....', '......####......', '.......##.......', '.......##.......', '......####......',
  '....########....', '....#++++++#....', '....########....'];
function bigSprite(rows, px, py, s, map = { '#': K, '+': M }) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = map[r[i]]; if (c) { x.fillStyle = c; x.fillRect(px + i * s, py + j * s, s, s); } } }); }

/* ---------- teams ---------- */
const TEAMS = [
  { name: 'CORAL COAST', code: 'CCT', bat: 4, bowl: 3 }, { name: 'NORTHFIELD', code: 'NFD', bat: 3, bowl: 4 },
  { name: 'SANDHAVEN', code: 'SHV', bat: 5, bowl: 2 }, { name: 'IRONBRIDGE', code: 'IRB', bat: 2, bowl: 5 },
  { name: 'MONSOON BAY', code: 'MNB', bat: 4, bowl: 4 }, { name: 'ZEYLAN', code: 'ZEY', bat: 3, bowl: 3 },
  { name: 'LAGOON ISLES', code: 'LGI', bat: 2, bowl: 3 }, { name: 'REDFORT', code: 'RDF', bat: 3, bowl: 2 }];
function flag(i, fx0, fy0, w = 36, h = 24) {
  x.save(); x.beginPath(); x.rect(fx0, fy0, w, h); x.clip();
  const f = (c, a, bb, cw, ch) => { x.fillStyle = c; x.fillRect(fx0 + a, fy0 + bb, cw, ch); };
  const poly = (c, pts) => { x.fillStyle = c; x.beginPath(); pts.forEach(([a, bb], k) => k ? x.lineTo(fx0 + a * w, fy0 + bb * h) : x.moveTo(fx0 + a * w, fy0 + bb * h)); x.fill(); };
  switch (i) {
    case 0: f(K, 0, 0, w, h / 3); f(T, 0, h / 3, w, h / 3 + 1); f(D, 0, 2 * h / 3, w, h / 3 + 1); break;
    case 1: f(D, 0, 0, w / 3, h); f(L, w / 3, 0, w / 3 + 1, h); f(K, 2 * w / 3, 0, w / 3 + 1, h); break;
    case 2: f(T, 0, 0, w, h); poly(K, [[0, 0], [1, 0], [0, 1]]); break;
    case 3: f(T, 0, 0, w, h); f(K, w * .3, 0, w * .16, h); f(K, 0, h * .4, w, h * .2); break;
    case 4: f(D, 0, 0, w, h); x.fillStyle = L; x.beginPath(); x.arc(fx0 + w / 2, fy0 + h / 2, h * .3, 0, 7); x.fill(); break;
    case 5: f(L, 0, 0, w, h); poly(K, [[0, 0], [.42, .5], [0, 1]]); f(D, 0, h * .8, w, h * .2); break;
    case 6: f(K, 0, 0, w / 2, h / 2); f(T, w / 2, 0, w / 2, h / 2); f(T, 0, h / 2, w / 2, h / 2); f(K, w / 2, h / 2, w / 2, h / 2); break;
    case 7: f(D, 0, 0, w, h); x.fillStyle = L; x.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? h * .15 : h * .36; x.lineTo(fx0 + w / 2 + Math.cos(a) * rr, fy0 + h / 2 + Math.sin(a) * rr); } x.fill(); break;
  }
  x.restore(); x.strokeStyle = K; x.lineWidth = 2; x.strokeRect(fx0, fy0, w, h);
}

/* ---------- cricket model ---------- */
// Tuning: how far lofted and ground shots travel, the chance a loft is
// skied to a fielder (perfect / good / poor timing), how much a repeated
// ball is read, and how often the CPU batter misses.
const LOFT_CARRY = 1.06, GROUND_RUN = 1.28, SKY = [.05, .16, .3], REP_READ = .3, CPU_MISS = [.02, .11];
const FIELD = [['SLIP', 140, .3], ['POINT', 95, .5], ['COVER', 55, .6], ['MID-OFF', 26, .62], ['MID-ON', -26, .62], ['MIDWICKET', -60, .6],
  ['SQUARE LEG', -100, .55], ['FINE LEG', -155, .88], ['LONG-ON', -9, .95], ['BOWLER', 30, .2], ['KEEPER', 180, .12]]
  .map(([n, a, r]) => ({ n, x: Math.sin(a * RAD) * r, y: Math.cos(a * RAD) * r }));
const SLIP = 0, FINE = 7, BOWLER_I = 9, KEEPER = 10;
const LEN_FIT = { loft: { short: .12, good: -.2, full: .08, yorker: -.25 }, pull: { short: .25, good: -.05, full: -.1, yorker: -.25 },
  offd: { short: .1, good: -.05, full: .12, yorker: -.2 }, drive: { short: -.25, good: -.05, full: .2, yorker: -.15 } };
const DANGER = { short: { '-1': .25, '0': .35, '1': .4 }, good: { '-1': .4, '0': .8, '1': .9 }, full: { '-1': .25, '0': .75, '1': .5 }, yorker: { '-1': .3, '0': .85, '1': .55 } };
const LENS = ['short', 'good', 'full', 'yorker'], BNC = { short: .45, good: .66, full: .84, yorker: .96 };
const SIDE = { leg: -1, straight: 0, off: 1 };
function shotSpec(dir, loft) {
  if (dir === 'block') return { block: true, dir };
  if (dir === 'leg') return loft ? { a: -45, kind: 'loft', dir } : { a: -78, kind: 'pull', dir };
  if (dir === 'off') return loft ? { a: 45, kind: 'loft', dir } : { a: 68, kind: 'offd', dir };
  return loft ? { a: 0, kind: 'loft', dir } : { a: 2, kind: 'drive', dir };
}
function suit(spec, lane, len) {
  const side = SIDE[spec.dir];
  let v = .75;
  if (side === lane) v = 1; else if (side && lane && side !== lane) v = .45;
  return clamp(v + LEN_FIT[spec.kind][len], .3, 1.2);
}
const pt = (a, r) => ({ x: Math.sin(a * RAD) * r, y: Math.cos(a * RAD) * r });
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const fpos = i => ({ x: FIELD[i].x, y: FIELD[i].y });
function nearestF(p) { let bi = -1, bd = 9; FIELD.forEach((f, i) => { if (i === KEEPER) return; const d = dist(f, p); if (d < bd) { bd = d; bi = i; } }); return [bi, bd]; }
function gapRuns(p, d) { const [, gp] = nearestF(p); let r = gp > .4 ? 3 : gp > .22 ? 2 : gp > .09 ? 1 : 0; if (d < .3) r = Math.min(r, 1); return r; }
const runsText = r => r === 0 ? 'NO RUN' : r === 1 ? '1 RUN' : `${r} RUNS`;
const O = (kind, runs, text, end = null, lofted = false, chaser = -1) => ({ kind, runs, text, end, lofted, chaser, wicket: ['caught', 'bowled', 'lbw'].includes(kind) });
function resolve(spec, q, early, lane, len, bat, edgeMul = 1) {
  if (spec.block) {
    if (q >= .75 && rand() < .35) { const e = pt(pick([-40, 40]), .32); return O('runs', 1, 'PUSHED FOR 1', e, false, nearestF(e)[0]); }
    return O('dot', 0, 'DEFENDED');
  }
  const su = suit(spec, lane, len);
  if ((su < .6 && rand() < .45 * edgeMul) || (q < .5 && rand() < .3 * edgeMul)) {
    const why = su < .6 ? ' - WRONG LINE' : ' - MISTIMED';
    if (rand() < .5) { const c = rand() < .55 ? KEEPER : SLIP; return O('caught', 0, (c === KEEPER ? 'CAUGHT BEHIND' : 'CAUGHT AT SLIP') + why, fpos(c), true, c); }
    if (rand() < .25) return O('four', 4, 'OFF THE EDGE', pt(158, 1), false, FINE);
    const e = pt(150, .5); return O('runs', 1, 'EDGED FOR 1', e, false, nearestF(e)[0]);
  }
  const power = q * su * (.85 + .08 * bat) * (.85 + rand() * .3);
  const a = spec.a + early * 18 + (rand() * 24 - 12);
  if (spec.kind === 'loft') {
    const carry = power * LOFT_CARRY;
    // A lofted shot can always be skied to a fielder; a mistimed one much
    // more often.
    const sky = (q >= 1 ? SKY[0] : q >= .75 ? SKY[1] : SKY[2]) * (.4 + .6 * edgeMul);
    if (rand() < sky) { const land0 = pt(a, Math.min(.9, Math.max(.45, carry * .8))), fi0 = nearestF(land0)[0]; return O('caught', 0, `SKIED - CAUGHT AT ${FIELD[fi0].n}`, fpos(fi0), true, fi0); }
    if (carry >= 1) return O('six', 6, 'INTO THE CROWD', pt(a, 1.12), true, -1);
    const land = pt(a, carry), [fi, fd] = nearestF(land);
    const cm = .5 + .5 * edgeMul;
    if ((fd < .12 && rand() < .7 * cm) || (fd < .22 && rand() < .3 * cm)) return O('caught', 0, `CAUGHT AT ${FIELD[fi].n}`, fpos(fi), true, fi);
    const roll = carry * 1.15;
    if (roll >= 1) return O('four', 4, 'ONE BOUNCE OVER', pt(a, 1), true, nearestF(pt(a, 1))[0]);
    const e = pt(a, roll), r = Math.max(1, gapRuns(e, roll));
    return O('runs', r, runsText(r), e, true, nearestF(e)[0]);
  }
  // Even a good ground shot can go uppish to a fielder now and then.
  if (rand() < (q >= 1 ? .02 : .05) * (.5 + edgeMul)) { const e = pt(a, .45), fi = nearestF(e)[0]; return O('caught', 0, `UPPISH - CAUGHT AT ${FIELD[fi].n}`, fpos(fi), true, fi); }
  const d = power * GROUND_RUN, dir = pt(a, 1);
  let stop = -1, sp = 9;
  FIELD.forEach((f, i) => {
    if (i === KEEPER) return;
    const proj = f.x * dir.x + f.y * dir.y, perp = Math.abs(f.x * dir.y - f.y * dir.x);
    if (proj > .08 && proj < Math.min(d, 1) && perp < (i === BOWLER_I ? .05 : .09) && proj < sp) { sp = proj; stop = i; }
  });
  if (stop >= 0) { const r = sp > .65 ? 1 : 0; return O(r ? 'runs' : 'dot', r, r ? 'FIELDED - 1 RUN' : `STOPPED AT ${FIELD[stop].n}`, fpos(stop), false, stop); }
  if (d >= 1) return O('four', 4, 'RACES TO THE ROPE', pt(a, 1), false, nearestF(pt(a, 1))[0]);
  const e = pt(a, d), r = d < .15 ? 0 : gapRuns(e, d);
  return O(r ? 'runs' : 'dot', r, runsText(r), e, false, nearestF(e)[0]);
}
function missOutcome(eff, len, swung) {
  if (eff === 0 && len !== 'short') {
    if (len === 'good' && rand() < .35) return O('dot', 0, swung ? 'BEATEN - JUST OVER THE STUMPS' : 'LEFT - JUST OVER THE STUMPS');
    const pB = len === 'yorker' ? .85 : swung ? .6 : .75;
    return rand() < pB ? O('bowled', 0, 'BOWLED') : O('lbw', 0, 'LBW');
  }
  return O('dot', 0, swung ? 'BEATEN' : 'LEFT ALONE');
}
function makeDel(lane, len, type, rating) {
  const hb = { short: .95, good: .55, full: .25, yorker: .05 }[len];
  let eff = lane;
  if (rand() < (type === 'SPIN' ? .32 : .18) + .03 * (rating - 3)) eff = clamp(lane + pick([-1, 1]), -1, 1);
  const speed = type === 'PACE' ? Math.round(124 + rand() * 18 + rating * 2) : Math.round(72 + rand() * 14 + rating * 2);
  const Tm = type === 'PACE' ? 1400 - (speed - 120) * 15 : 1600 - (speed - 70) * 10;
  return { lane, len, type, eff, b: BNC[len], hb, speed, T: Tm, rep: 0, fullToss: false };
}
function ballPos(d, p) {
  const u = p < d.b ? lerp(0, d.lane, p / d.b) : lerp(d.lane, d.eff, Math.min(1, (p - d.b) / Math.max(.01, 1 - d.b)));
  const pc = Math.min(p, 1), y = p <= 1 ? pY(p) : 286 + (p - 1) * 270;
  const h = p < d.b ? 1 - p / d.b : Math.min(1, (p - d.b) / Math.max(.01, 1 - d.b)) * d.hb;
  return { x: PX + u * laneW(pc), y, hy: y - h * lerp(6, 34, pc), r: Math.round(lerp(1, 5, pc)), h };
}

/* ---------- state ---------- */
const G = { scr: 'title', panel: null, overs: 2, maxW: 3, mode: 'quick', you: 0, opp: 1, inn: [], cur: 0, view: 'pitch',
  phase: '', t: 0, del: null, out: null, swung: false, shot: 'straight', swing: null, pc: 0, anim: null, hold: 0,
  help: false, superOver: null, bowlType: 'PACE', lastKeys: [], marker: { lane: 0, len: 1 }, fx: { bowled: 0, ump: 0, cel: 0 }, banner: '', sub: '', paused: false, coin: null };
let blink = 0;
const inn = () => G.inn[G.cur];
const userBatting = () => G.inn.length > 0 && inn().team === G.you;
const ov = bb => `${Math.floor(bb / 6)}.${bb % 6}`;
let cups = 0; try { cups = +(localStorage.getItem('ra-cricket-cups') || 0); } catch (e) {}
cups = Math.max(cups, hooks.cups());
try { const o = +(localStorage.getItem('ra-cricket-overs') || 0); if (o === 2 || o === 5 || o === 10) G.overs = o; } catch (e) {}
// A match is 2 overs (about 2 minutes) unless the player picks 5 or 10 with OVERS, so new
// players reach a result: 1.6.3 data showed only 10 of 33 who opened Cricket finished a match.
function prefOvers() { let o = 0; try { o = +(localStorage.getItem('ra-cricket-overs') || 0); } catch (e) {} return o === 2 || o === 5 || o === 10 ? o : 2; }
const CUP_KEY = 'ra-cricket-cup';
function saveCup(round = G.round) { try { localStorage.setItem(CUP_KEY, JSON.stringify({ you: G.you, slots: G.slots, qf: G.qf, sf: G.sf, round, overs: G.overs, diff: diffName })); } catch (e) {} }
function clearCup() { try { localStorage.removeItem(CUP_KEY); } catch (e) {} }
function savedCup() { try { const c = JSON.parse(localStorage.getItem(CUP_KEY) || 'null'); return c && Array.isArray(c.slots) && c.slots.length === 8 && c.round >= 0 && c.round <= 2 ? c : null; } catch (e) { return null; } }
const DIFFS = ['EASY', 'NORMAL', 'HARD'];
// cpuBat: added to the danger the CPU batter feels (higher = wickets fall
// faster). cpuAggro: how hard the CPU bats in the first innings. cpuMiss
// scales how often the CPU misses the ball completely.
const DIFF = { EASY: { win: [95, 170, 260], readRep: .45, slow: 1.3, edge: .5, cpuBat: .12, cpuBowl: -1, cpuAggro: .55, cpuMiss: .9, cpuSmart: .62, cpuEdge: .7, guide: true },
  NORMAL: { win: [62, 128, 200], readRep: .6, slow: 1.1, edge: .8, cpuBat: 0, cpuBowl: 0, cpuAggro: .7, cpuMiss: .65, cpuSmart: .78, cpuEdge: .5, guide: true },
  HARD: { win: [50, 105, 170], readRep: .85, slow: 1, edge: 1, cpuBat: -.04, cpuBowl: 1, cpuAggro: .85, cpuMiss: .5, cpuSmart: .9, cpuEdge: .35, guide: false } };
let diffName = 'EASY'; try { diffName = localStorage.getItem('ra-cricket-diff') || 'EASY'; } catch (e) {}
if (!DIFF[diffName]) diffName = 'EASY';
const dif = () => DIFF[diffName];

/* ---------- ball flow ---------- */
function nextBall(sub = '') {
  G.del = null; G.out = null; G.swung = false; G.swing = null; G.view = 'pitch'; G.anim = null; G.t = 0; G.fx.bowled = 0; G.fx.ump = 0;
  G.banner = ''; G.sub = sub;
  if (userBatting()) {
    const t = TEAMS[inn().bowl], over = Math.floor(inn().balls / 6), last = inn().balls >= G.overs * 6 - 6;
    const type = t.bowl >= 4 ? (over % 3 === 2 ? 'SPIN' : 'PACE') : (over % 2 ? 'SPIN' : 'PACE');
    const lr = rand();
    let len = lr < .45 + .04 * (t.bowl - 3) ? 'good' : lr < .72 ? 'full' : 'short';
    if (type === 'PACE' && last && rand() < .25) len = 'yorker';
    const ln = rand();
    G.del = makeDel(ln < .42 ? 1 : ln < .8 ? 0 : -1, len, type, clamp(t.bowl + dif().cpuBowl, 1, 5)); G.del.T *= dif().slow;
    G.phase = 'runup';
  } else G.phase = 'aim';
}
// After choosing the ball, a marker sweeps a bar: stop it in the middle for
// a ball that lands exactly where aimed and is harder to play. A poor stop
// drifts off line and is easier to hit.
const METER_MS = 850;
const meterPos = () => { const u = (G.t % (METER_MS * 2)) / METER_MS; return u <= 1 ? u : 2 - u; };
function startMeter(type) { G.phase = 'meter'; G.t = 0; G.bowlType = type; tone(520, .03); }
function stopMeter() {
  const off = Math.abs(meterPos() - .5), acc = off < .09 ? 1 : off < .24 ? 0 : -1;
  bowlNow(G.bowlType, acc);
  G.sub = acc > 0 ? 'ON THE SPOT!' : acc < 0 ? 'STRAYED OFF LINE' : G.sub;
  tone(acc > 0 ? 980 : acc < 0 ? 200 : 660, .05);
}
function bowlNow(type, acc = 0) {
  if (acc < 0) { if (rand() < .5) G.marker.lane = clamp(G.marker.lane + pick([-1, 1]), -1, 1); else G.marker.len = clamp(G.marker.len + pick([-1, 1]), 0, 3); }
  const key = G.marker.lane + ',' + G.marker.len, len = LENS[G.marker.len];
  // Looks back 3 balls, across overs: bowling one ball all match must not work.
  const rep = G.lastKeys.slice(-3).filter(v => v === key).length;
  G.lastKeys.push(key);
  G.del = makeDel(G.marker.lane, len, type, TEAMS[G.you].bowl); G.del.rep = rep; G.del.acc = acc;
  // Yorkers are hard to land again and again: repeats slip into full tosses.
  if (len === 'yorker' && rand() < .25 + .25 * rep) { G.del.fullToss = true; G.del.b = .99; G.del.hb = .35; }
  G.phase = 'runup'; G.t = 0; G.bowlType = type;
  G.sub = rep ? 'SAME BALL AGAIN - THEY READ IT' : '';
}
function startSwing(spec) { G.swing = { t: 0, spec, end: spec.block ? 180 : spec.dir === 'leg' ? (spec.kind === 'loft' ? 300 : 275) : spec.dir === 'off' ? (spec.kind === 'loft' ? 70 : 115) : (spec.kind === 'loft' ? 350 : 320) }; }
function userSwing(loft) {
  const d = G.del, spec = shotSpec(G.shot, loft);
  G.swung = true; startSwing(spec); tone(300, .03);
  const Wn = dif().win, err = G.t - d.T, a = Math.abs(err), q = a <= Wn[0] ? 1 : a <= Wn[1] ? .75 : a <= Wn[2] ? .45 : 0;
  if (q === 0) { G.sub = err < 0 ? 'TOO EARLY' : 'TOO LATE'; return; }
  const early = err < -Wn[0] ? -1 : err > Wn[0] ? 1 : 0;
  G.pc = clamp(G.t / d.T, 0, 1.1);
  G.out = resolve(spec, q, early, d.eff, d.len, TEAMS[G.you].bat, dif().edge);
  G.sub = q === 1 ? 'PERFECT TIMING' : early < 0 ? 'A LITTLE EARLY' : early > 0 ? 'A LITTLE LATE' : 'GOOD TIMING';
  tone(q === 1 ? 980 : 700, .07, 'square', .05);
  G.phase = 'contact'; G.t = 0;
}
function cpuSwing() {
  const d = G.del, bt = TEAMS[inn().team];
  // How hard the batter punishes the same ball again: gentle on EASY.
  const rp = d.rep * dif().readRep;
  let danger = d.fullToss ? .1 : DANGER[d.len][d.eff] + (d.type === 'SPIN' ? (d.len === 'good' ? .05 : d.len === 'short' ? -.1 : 0) : (d.speed - 134) / 120);
  if (d.len === 'yorker' && d.rep) danger -= .2 * rp;
  danger = clamp(danger + (d.acc || 0) * .12 - REP_READ * rp + (TEAMS[G.you].bowl - bt.bat) * .05 + dif().cpuBat, .05, 1);
  let aggro;
  if (G.cur === 1) { const need = G.inn[0].runs + 1 - inn().runs, left = G.overs * 6 - inn().balls; aggro = clamp(need / Math.max(1, left) - 1.2, 0, 1.5); }
  else aggro = inn().balls >= G.overs * 6 - 6 ? dif().cpuAggro + .3 : dif().cpuAggro;
  // A batter who has read the same ball again and again goes after it.
  if (d.rep >= 2) aggro += .25 * dif().readRep;
  let spec;
  if (rand() < danger * .3 && aggro < .8) spec = shotSpec('block', false);
  else if (rand() < dif().cpuSmart) {
    let bv = -9;
    for (const dir of ['leg', 'straight', 'off']) for (const lf of [false, true]) { const sp = shotSpec(dir, lf), v = suit(sp, d.eff, d.len) + (lf ? aggro * .22 - .1 : 0) + rand() * .1; if (v > bv) { bv = v; spec = sp; } }
  } else spec = shotSpec(pick(['leg', 'straight', 'off']), rand() < .35);
  // A ball the batter has seen twice running is timed better as well.
  const r = rand(), miss = (CPU_MISS[0] + CPU_MISS[1] * danger) * dif().cpuMiss * (d.acc > 0 ? 1.35 : d.acc < 0 ? .75 : 1), ok = Math.max(.04, .1 + .16 * danger - .08 * rp), good = .38;
  const q = r < miss ? 0 : r < miss + ok ? .45 : r < miss + ok + good ? .75 : 1;
  G.swung = true; startSwing(spec);
  if (q === 0) return;
  G.pc = 1; G.out = resolve(spec, q, q === 1 ? 0 : pick([-1, 1]), d.eff, d.len, bt.bat, dif().cpuEdge);
  tone(q === 1 ? 980 : 700, .07, 'square', .05);
  G.phase = 'contact'; G.t = 0;
}
function startAnim() {
  const o = G.out, r = Math.hypot(o.end.x, o.end.y);
  G.anim = { t: 0, dur: o.runs === 0 && !o.wicket ? 300 : 450 + 900 * Math.min(r, 1.15), start: o.chaser >= 0 ? fpos(o.chaser) : null };
  G.view = 'field'; G.phase = 'field';
}
function finish(o) {
  G.out = o;
  const I = inn();
  I.runs += o.runs; I.balls++; if (o.wicket) I.wk++;
  I.log.push(o.wicket ? 'W' : o.runs === 0 ? '.' : String(o.runs));
  if (o.kind === 'six' || o.wicket) hooks.buzz(true); else if (o.kind === 'four') hooks.buzz(false);
  if (o.kind === 'six') { tune([523, 659, 784, 1046, 784, 1046], .09); crowd(1.3, .06); G.fx.cel = 1800; }
  else if (o.kind === 'four') { tune([523, 659, 784, 1046], .09); crowd(.9, .045); G.fx.cel = 1500; }
  else if (o.wicket) { tune([523, 392, 330, 262], .14); crowd(.9, .05); if (!userBatting()) G.fx.cel = 1500; }
  else if (o.runs) tone(620, .06); else tone(200, .08, 'triangle');
  if (o.kind === 'bowled') G.fx.bowled = 700;
  if (o.kind === 'lbw') G.fx.ump = 1600;
  G.banner = o.wicket ? 'OUT!' : o.kind === 'six' ? 'SIX!' : o.kind === 'four' ? 'FOUR!' : runsText(o.runs);
  G.sub = o.text === G.banner ? '' : o.text;
  G.phase = 'result'; G.t = 0; G.hold = o.kind === 'six' || o.wicket ? 1900 : o.kind === 'four' ? 1350 : 1050;
}
function afterBall() {
  const I = inn();
  if (G.cur === 1 && I.runs > G.inn[0].runs) return endMatch();
  if (I.wk >= G.maxW || I.balls >= G.overs * 6) return G.cur === 0 ? inningsBreak() : endMatch();
  if (I.balls % 6 === 0) { return nextBall(`END OF OVER ${I.balls / 6}`); }
  nextBall();
}

/* ---------- update ---------- */
function update(dt) {
  blink += dt;
  ['bowled', 'ump', 'cel'].forEach(k => { if (G.fx[k] > 0) G.fx[k] = Math.max(0, G.fx[k] - dt); });
  if (G.coin) { G.coin.t += dt; if (G.coin.t >= 1300 && !G.coin.done) { G.coin.done = true; G.coin.after(); } }
  if (G.scr !== 'play' || G.paused || G.help) return;
  if (G.swing) G.swing.t += dt;
  const d = G.del;
  switch (G.phase) {
    case 'meter':
      G.t += dt;
      if (G.t >= METER_MS * 4) stopMeter();
      break;
    case 'runup':
      G.t += dt;
      if (G.t >= (inn().balls % 6 === 0 ? 950 : 700)) { G.phase = 'flight'; G.t = 0; tone(220, .05, 'triangle'); if (!G.sub || G.sub.startsWith('END')) G.sub = `${d.type} ${d.speed} KM/H${d.fullToss ? ' - FULL TOSS' : ''}`; }
      break;
    case 'flight':
      G.t += dt;
      if (!userBatting() && !G.swung && G.t >= d.T) cpuSwing();
      if (G.phase === 'flight' && G.t / d.T >= 1.12) {
        const mo = missOutcome(d.eff, d.len, G.swung);
        // Tell the batter why: swung too early / too late, or played no shot.
        if (userBatting() && mo.wicket) mo.text += !G.swung ? ' - NO SHOT' : G.sub === 'TOO EARLY' ? ' - SWUNG EARLY' : G.sub === 'TOO LATE' ? ' - SWUNG LATE' : '';
        finish(mo);
      }
      break;
    case 'contact':
      G.t += dt;
      if (G.t >= 240) { if (G.out.end) startAnim(); else finish(G.out); }
      break;
    case 'field':
      G.anim.t += dt;
      if (G.anim.t >= G.anim.dur) finish(G.out);
      break;
    case 'result':
      G.t += dt;
      if (G.view === 'field') G.anim.t += dt;
      if (G.t >= G.hold) afterBall();
      break;
  }
}

/* ---------- play rendering ---------- */
function batPose() {
  const p = G.phase === 'flight' ? G.t / G.del.T : G.phase === 'runup' ? 0 : 1;
  if (G.swing) {
    const sw = G.swing, t = Math.min(1, sw.t / 230), e = ease(t);
    const fin = HANDS[sw.spec.block ? 'block' : sw.spec.dir];
    const h = t < .5 ? { x: lerp(HANDS.back.x, HANDS.low.x, e * 2), y: lerp(HANDS.back.y, HANDS.low.y, e * 2) } : { x: lerp(HANDS.low.x, fin.x, (e - .5) * 2), y: lerp(HANDS.low.y, fin.y, (e - .5) * 2) };
    let end = sw.end; if (end < 25) end += 360;
    return { hands: h, ang: lerp(25, end, e) };
  }
  if ((G.phase === 'flight' && p > .5) || G.phase === 'contact') {
    const k = clamp((p - .5) / .3, 0, 1);
    return { hands: { x: lerp(HANDS.stance.x, HANDS.back.x, k), y: lerp(HANDS.stance.y, HANDS.back.y, k) }, ang: lerp(160, 25, k) };
  }
  return { hands: HANDS.stance, ang: 160 };
}
function renderPitch(demo) {
  b.drawImage(pitchBG, 0, 0);
  drawCrowdP(G.fx.cel > 0 || demo);
  drawUmpire(G.fx.ump > 0);
  drawNonStriker();
  // The bowler waits and runs in to one side of the umpire.
  let bx = 122, by = 60, fr = 1;
  if (demo) { fr = Math.floor(blink / 140) % 2; by = 62; }
  else if (G.phase === 'runup') { const k = G.t / 950; by = lerp(60, 86, k); bx = lerp(122, 112, k); fr = G.t > 860 ? 3 : G.t > 760 ? 2 : Math.floor(G.t / 105) % 2; }
  else if (G.phase !== 'aim') { by = 88; bx = 114; fr = 1; }
  drawBowler(bx, by, fr);
  if (!demo && G.phase === 'aim') {
    const bb = BNC[LENS[G.marker.len]], my = Math.round(pY(bb)), mx = Math.round(PX + G.marker.lane * laneW(bb));
    const hw = Math.round(lerp(14, 62, (my - 66) / (BH - 66))) - 2;
    for (let yy = my - 3; yy <= my + 3; yy++) for (let xx = PX - hw; xx <= PX + hw; xx++) if ((xx + yy) % 2 === 0) P(xx, yy, T);
    const on = Math.floor(blink / 220) % 2 === 0, s = Math.round(lerp(4, 9, bb));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => { Ln(mx + sx * s, my + sy * s, mx + sx * (s - 3), my + sy * s, K); Ln(mx + sx * s, my + sy * s, mx + sx * s, my + sy * (s - 3), K); });
    if (on) disc(mx, my, 1, K);
  }
  if (!demo && userBatting() && dif().guide && G.phase === 'flight' && !G.swung) {
    const d0 = G.del, w0 = dif().win[1] / d0.T, near = Math.abs(G.t - d0.T) <= dif().win[0];
    const ya = Math.round(pY(Math.max(0, 1 - w0))), yb = Math.round(Math.min(BH - 1, 286 + w0 * 270));
    for (let yy = ya; yy <= yb; yy++) { const tt = (yy - 66) / (BH - 66), hw = Math.round(lerp(14, 62, tt)) - 2; for (let xx = PX - hw; xx <= PX + hw; xx++) if ((xx + yy) % (near ? 2 : 4) === 0) P(xx, yy, near ? D : T); }
  }
  if (!demo && userBatting() && !G.swung && (G.phase === 'runup' || G.phase === 'flight')) {
    const ox = 100, oy = 256;
    if (G.shot === 'block') { orect(ox - 6, oy - 9, 13, 13, L); R(ox - 2, oy - 5, 5, 5, K); }
    else {
      const v = { leg: [-22, -14], straight: [0, -22], off: [22, -14] }[G.shot];
      for (let i = 0; i <= 10; i++) if (i % 2 === 0) R(ox + v[0] * i / 12, oy + v[1] * i / 12, 2, 2, K);
      const ex = ox + v[0], ey = oy + v[1], ang = Math.atan2(v[1], v[0]);
      const p1 = [ex + Math.cos(ang + 2.5) * 6, ey + Math.sin(ang + 2.5) * 6], p2 = [ex + Math.cos(ang - 2.5) * 6, ey + Math.sin(ang - 2.5) * 6];
      Ln(ex, ey, p1[0], p1[1], K, 2); Ln(ex, ey, p2[0], p2[1], K, 2);
    }
  }
  const pose = demo ? { hands: HANDS.back, ang: 25 } : batPose();
  drawBatter(pose.hands, pose.ang);
  drawNearStumps(demo ? 0 : G.fx.bowled);
  const d = G.del;
  if (!demo && d && (G.phase === 'flight' || G.phase === 'contact')) {
    const p = G.phase === 'contact' ? G.pc : G.t / d.T;
    if (p >= 0 && p <= 1.14) {
      const bp = ballPos(d, p);
      if (bp.h > .03) ell(bp.x, bp.y + 1, bp.r, Math.max(1, Math.round(bp.r / 2)), D);
      disc(bp.x, bp.hy, bp.r, K);
      if (bp.r >= 2) { P(bp.x - 1, bp.hy - 1, L); if (bp.r >= 3) { P(bp.x - 2, bp.hy - 1, L); Ln(bp.x - bp.r + 1, bp.hy + 1, bp.x + bp.r - 1, bp.hy - 1, D); } }
      if (p >= d.b && p < d.b + .07 && d.b < .97) { const yb = pY(d.b), k = (p - d.b) / .07; [[-1, 0], [1, 0], [-1, -1], [1, -1]].forEach(([sx, sy]) => P(bp.x + sx * (bp.r + 2 + k * 4), yb + sy * (1 + k * 2), T)); }
    }
  }
}
function renderField() {
  b.drawImage(fieldBG, 0, 0);
  drawCrowdF(G.fx.cel > 0);
  const A = G.anim, o = G.out, el = A ? A.t : 0, u = A ? Math.min(1, A.t / A.dur) : 0;
  const caughtDone = o && o.kind === 'caught' && u >= 1;
  FIELD.forEach((f, i) => {
    let p = { x: f.x, y: f.y };
    if (A && o && i === o.chaser && A.start) {
      const catchy = o.kind === 'caught' || (o.end && Math.abs(o.end.x - f.x) < 1e-6 && Math.abs(o.end.y - f.y) < 1e-6);
      if (!catchy) { const dd = dist(A.start, o.end), mv = Math.min(dd, .45 * el / 1000), k = dd ? mv / dd : 0; p = { x: lerp(A.start.x, o.end.x, k), y: lerp(A.start.y, o.end.y, k) }; }
    }
    fieldMan(fxp(p.x), fyp(p.y), L, K, caughtDone && i === o.chaser && Math.floor(blink / 200) % 2 ? 1 : 0, false, !!(A && o && i === o.chaser && !caughtDone && u < 1));
  });
  fieldMan(fxp(-.08), fyp(.27), L, K, 0, false, false, true);
  const runs = o && o.kind === 'runs' ? o.runs : 0, rp = Math.min(runs, el / 550);
  let k = Math.floor(rp), f = rp - k; if (rp >= runs) { k = runs; f = 0; }
  const aY = k % 2 === 0 ? lerp(177, 151, f) : lerp(151, 177, f), bY = k % 2 === 0 ? lerp(151, 177, f) : lerp(177, 151, f);
  fieldMan(92, aY + 3, L, K, 0, true); fieldMan(119, bY + 3, L, K, 0, true);
  if (o && o.end && A) {
    const r = Math.hypot(o.end.x, o.end.y);
    const at = uu => { const e = o.lofted ? uu : 1 - (1 - uu) * (1 - uu); return { px: fxp(o.end.x * e), py: fyp(o.end.y * e), h: o.lofted ? Math.sin(Math.PI * uu) * (14 + 24 * r) : 0 }; };
    if (!caughtDone) {
      for (let j = 4; j >= 1; j--) { const q = at(Math.max(0, u - j * .035)); if (u - j * .035 > 0) P(q.px, q.py - q.h, T); }
      const c = at(u);
      if (c.h > 1) ell(c.px, c.py + 1, 2, 1, D);
      const s = c.h > 14 ? 3 : 2; disc(c.px, c.py - c.h, s - 1, K); P(c.px - 1, c.py - c.h - 1, L);
    }
  }
}

/* ---------- menus (panels) ---------- */
// A card that opens straight out of play ignores A for half a second, so mashing the
// button as the match ends cannot press its first option (which may start an ad).
function panel(p) { G.panel = Object.assign({ sel: 0, lines: [], opts: [], at: blink, fromPlay: G.scr === 'play' || G.scr === 'pens' }, p); G.scr = 'panel'; }
function mainMenu() {
  if (G.superOver) { G.overs = G.superOver.overs; G.maxW = G.superOver.maxW; G.superOver = null; }
  // A resumed cup plays at its own length; back here the player's setting applies again.
  G.overs = prefOvers();
  G.inn = []; G.coin = null; G.paused = false; G.fx.cel = 0;
  const sc = savedCup();
  panel({ kind: 'title', back: () => hooks.exit(), opts: [
    ...(sc ? [{ label: 'CONTINUE CUP', fn: () => resumeCup(sc) }] : []),
    { label: sc ? 'NEW CUP' : 'CUP', fn: () => teamPick('cup') },
    { label: 'QUICK MATCH', fn: () => teamPick('quick') },
    { label: 'OVERS', right: () => String(G.overs), fn: () => { G.overs = G.overs === 2 ? 5 : G.overs === 5 ? 10 : 2; try { localStorage.setItem('ra-cricket-overs', String(G.overs)); } catch (e) {} } },
    { label: 'LEVEL', right: () => diffName, fn: () => { diffName = DIFFS[(DIFFS.indexOf(diffName) + 1) % 3]; try { localStorage.setItem('ra-cricket-diff', diffName); } catch (e) {} } }] });
}
function teamPick(mode) {
  panel({ title: 'PICK YOUR TEAM', back: mainMenu, kind: 'teams', rowH: 56,
    opts: TEAMS.map((t, i) => ({ team: i, fn: () => mode === 'cup' ? startCup(i) : startQuick(i) })) });
}
function startQuick(i) { G.mode = 'quick'; G.you = i; preMatch(pick(TEAMS.map((_, j) => j).filter(j => j !== i))); }
function preMatch(opp) {
  G.opp = opp; G.maxW = G.overs <= 2 ? 3 : G.overs <= 5 ? 5 : 10;
  panel({ kind: 'vs', title: 'THE TOSS', lines: [`${G.overs} OVERS - ${G.maxW} WICKETS`, 'CALL IT'],
    opts: [{ label: 'HEADS', fn: () => tossFlip('HEADS') }, { label: 'TAILS', fn: () => tossFlip('TAILS') }] });
}
function tossFlip(call) {
  const coin = rand() < .5 ? 'HEADS' : 'TAILS';
  G.coin = { t: 0, face: coin, done: false, after: () => {
    if (coin === call) {
      tune([784, 988], .08);
      panel({ kind: 'coin', title: 'YOU WON THE TOSS', lines: [`IT IS ${coin}`], opts: [{ label: 'BAT FIRST', fn: () => startMatch(true) }, { label: 'BOWL FIRST', fn: () => startMatch(false) }] });
    } else {
      const cpuBats = rand() < .5;
      panel({ kind: 'coin', title: 'TOSS LOST', lines: [`IT IS ${coin}`, `${TEAMS[G.opp].code} WILL ${cpuBats ? 'BAT' : 'BOWL'} FIRST`], opts: [{ label: 'START', fn: () => startMatch(!cpuBats) }] });
    }
  } };
  panel({ kind: 'coin', title: 'THE TOSS', lines: [`YOU CALLED ${call}`], opts: [] });
  tone(900, .05);
}
function startMatch(youBatFirst) {
  hooks.started?.();
  const a = youBatFirst ? G.you : G.opp, bb = youBatFirst ? G.opp : G.you;
  G.inn = [{ team: a, bowl: bb, runs: 0, wk: 0, balls: 0, log: [] }, { team: bb, bowl: a, runs: 0, wk: 0, balls: 0, log: [] }];
  G.coin = null; G.superOver = null; beginInnings(0);
}
function beginInnings(i) {
  G.cur = i; G.scr = 'play'; G.panel = null; G.paused = false; G.lastKeys = []; G.shot = 'straight';
  const so = G.superOver ? 'SUPER OVER' : '';
  nextBall(i === 1 ? `${so ? so + ' - ' : ''}TARGET ${G.inn[0].runs + 1}` : so);
}
function inningsBreak() {
  const A = G.inn[0];
  panel({ title: 'INNINGS BREAK', kind: 'card', lines: [`${TEAMS[G.inn[1].team].code} NEED ${A.runs + 1} TO WIN`, `OFF ${G.overs * 6} BALLS`],
    opts: [{ label: 'START CHASE', fn: () => afterAd(hooks.adBreak, () => beginInnings(1)) }] });
}
// A tied match is settled by a super over: one over each, two wickets, the
// side that batted second in the match bats first.
function startSuperOver() {
  const A = G.inn[0], B = G.inn[1];
  G.superOver = { overs: G.overs, maxW: G.maxW, runs: (A.team === G.you ? A : B).runs, score: `${A.runs} ALL` };
  tune([659, 784, 988], .09);
  panel({ title: 'MATCH TIED', kind: 'card', lines: ['SUPER OVER DECIDES IT', '6 BALLS EACH - 2 WICKETS'], opts: [{ label: 'SUPER OVER', fn: () => {
    G.overs = 1; G.maxW = 2;
    G.inn = [{ team: B.team, bowl: A.team, runs: 0, wk: 0, balls: 0, log: [] }, { team: A.team, bowl: B.team, runs: 0, wk: 0, balls: 0, log: [] }];
    beginInnings(0);
  } }] });
}
function endMatch() {
  const A = G.inn[0], B = G.inn[1];
  if (A.runs === B.runs && !G.superOver) return startSuperOver();
  const so = G.superOver; G.superOver = null;
  if (so) { G.overs = so.overs; G.maxW = so.maxW; }
  let win, how;
  if (B.runs > A.runs) { win = B.team; const w = G.maxW - B.wk; how = `WON BY ${w} WICKET${w === 1 ? '' : 'S'}`; }
  else if (A.runs > B.runs) { win = A.team; const r = A.runs - B.runs; how = `WON BY ${r} RUN${r === 1 ? '' : 'S'}`; }
  else if (A.wk !== B.wk) { win = B.wk < A.wk ? B.team : A.team; how = 'TIE - FEWER WICKETS LOST'; }
  else {
    const bnd = I => I.log.filter(v => v === '4' || v === '6').length;
    if (bnd(A) !== bnd(B)) { win = bnd(A) > bnd(B) ? A.team : B.team; how = 'TIE - MORE BOUNDARIES HIT'; }
    else { win = rand() < .5 ? A.team : B.team; how = 'TIE - DECIDED BY A COIN TOSS'; }
  }
  const won = win === G.you;
  won ? tune([523, 659, 784, 1046, 1318], .13) : tune([392, 349, 330, 262], .17);
  // Keep the tied main-match score (e.g. "17 ALL") on the card, same line.
  if (so && !how.startsWith('TIE')) how = `WON SUPER OVER (${so.score})`;
  const lines = [`${TEAMS[win].name}`, how];
  // After a super over, keep the tied main-match score on the card too.
  if (so) lines.push(`MATCH TIED ${so.score}`);
  let opts;
  if (G.mode === 'cup') {
    // A won round is saved at once, so closing the app on the result card does not replay it.
    if (won && G.round < 2) saveCup(G.round + 1);
    if (won) opts = [G.round < 2 ? { label: 'NEXT ROUND', fn: () => afterAd(hooks.adBreak, () => { G.round++; bracket(); }) } : { label: 'LIFT THE CUP', fn: champion }];
    else { clearCup(); lines.push(`OUT IN THE ${['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][G.round]}`); opts = [replayOpt(), { label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }]; }
  } else opts = [{ label: 'PLAY AGAIN', fn: () => afterAd(hooks.adBreak, () => startQuick(G.you)) }, { label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }];
  const myRuns = so ? so.runs : (A.team === G.you ? A : B).runs;
  if (hooks.canShare()) opts.push({ label: 'SHARE SCORE', fn: () => hooks.share(myRuns) });
  G.phase = 'over';
  // A cup keeps its length to the end; the OVERS setting comes back at the main menu.
  hooks.matchOver(myRuns, () => panel({ title: won ? 'YOU WIN!' : 'YOU LOSE', kind: 'card', lines, opts }), diffName !== 'EASY');
}
// Knocked out of a cup: a rewarded video replays the same round (the cup
// was cleared on the loss; bracket() saves it again).
// Runs `fn` after an ad only if the same screen is still up: a late ad must
// not undo a newer tap (PLAY AGAIN, then MAIN MENU before the ad came).
function afterAd(show, fn) { const p = G.panel; show(() => { if (G.panel === p) fn(); }); }
function replayOpt() {
  let shown = null;
  const o = { label: hooks.adFree() ? 'REPLAY MATCH' : 'WATCH AD: REPLAY', fn: () => {
    if (o.busy) return;
    shown = G.panel;
    o.busy = true;
    if (!hooks.adFree()) o.label = 'LOADING AD...';
    hooks.rewarded(() => { if (G.panel === shown) bracket(); }, () => { o.busy = false; o.label = 'NO AD - TRY LATER'; });
  } };
  return o;
}
function simRes(a, bb) { const p = .5 + ((TEAMS[a].bat + TEAMS[a].bowl) - (TEAMS[bb].bat + TEAMS[bb].bowl)) * .06; return rand() < p ? { w: a, l: bb } : { w: bb, l: a }; }
function startCup(i) {
  G.mode = 'cup'; G.you = i;
  const s = [i, ...shuffle(TEAMS.map((_, j) => j).filter(j => j !== i))];
  G.slots = s; G.qf = [[s[2], s[3]], [s[4], s[5]], [s[6], s[7]]].map(([a, bb]) => simRes(a, bb));
  G.sf = simRes(G.qf[1].w, G.qf[2].w); G.round = 0; bracket();
}
function resumeCup(c) {
  G.mode = 'cup'; G.you = c.you; G.slots = c.slots; G.qf = c.qf; G.sf = c.sf; G.round = c.round; G.overs = c.overs;
  if (DIFF[c.diff]) diffName = c.diff;
  bracket();
}
// Quitting loses the cup run, so it asks first.
function quitCupAsk() {
  panel({ title: 'QUIT THE CUP?', kind: 'card', back: bracket, lines: ['YOUR CUP RUN WILL BE LOST'],
    opts: [{ label: 'KEEP PLAYING', fn: bracket }, { label: 'QUIT CUP', fn: () => { clearCup(); mainMenu(); } }] });
}
function bracket() {
  G.inn = []; saveCup();
  const opp = [G.slots[1], G.qf[0].w, G.sf.w][G.round];
  G.opp = opp;
  panel({ kind: 'bracket', title: ['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][G.round], opts: [{ label: 'PLAY', fn: () => preMatch(opp) }, { label: 'QUIT CUP', fn: quitCupAsk }] });
}
function champion() {
  cups++; try { localStorage.setItem('ra-cricket-cups', String(cups)); } catch (e) {}
  clearCup(); hooks.cupWon(cups); hooks.buzz(true);
  tune([523, 659, 784, 1046, 784, 1046, 1318], .12); crowd(1.6, .06);
  panel({ kind: 'trophy', title: 'CHAMPIONS!', lines: [TEAMS[G.you].name, `CUPS WON: ${cups}`], opts: [{ label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }] });
}

/* ---------- screen rendering ---------- */
// Left-handed layout (Settings) mirrors the controls: D-pad right, A/B left.
const LH = hooks.leftHanded();
// The D-pad and the buttons sit the same distance (40) from their side of the screen.
const DPAD = { x: LH ? 372 : 108, y: 932, size: 136 }, BTN_A = { x: LH ? 180 : 300, y: 932 }, BTN_B = { x: LH ? 80 : 400, y: 932 };
let pressFx = null;
function drawControls(aL, bL, hint) {
  const s = DPAD.size, a = s / 3, cx = DPAD.x, cy = DPAD.y;
  x.fillStyle = D; x.strokeStyle = K; x.lineWidth = 3;
  x.fillRect(cx - a / 2, cy - s / 2, a, s); x.strokeRect(cx - a / 2, cy - s / 2, a, s);
  x.fillRect(cx - s / 2, cy - a / 2, s, a); x.strokeRect(cx - s / 2, cy - a / 2, s, a);
  x.fillStyle = K; x.fillRect(cx - a / 2 + 3, cy - a / 2 + 3, a - 6, a - 6);
  const tri = (px, py, ang) => { x.save(); x.translate(px, py); x.rotate(ang); x.fillStyle = T; x.beginPath(); x.moveTo(0, -7); x.lineTo(7, 5); x.lineTo(-7, 5); x.closePath(); x.fill(); x.restore(); };
  tri(cx, cy - s / 2 + a / 2, 0); tri(cx, cy + s / 2 - a / 2, Math.PI); tri(cx - s / 2 + a / 2, cy, -Math.PI / 2); tri(cx + s / 2 - a / 2, cy, Math.PI / 2);
  // Same button size as every other game (radius 40), the action written inside.
  // A button that does nothing on this screen is not drawn at all.
  [[BTN_A, aL, 'A'], [BTN_B, bL, 'B']].forEach(([bt, lab, id]) => {
    if (!lab) return;
    const on = pressFx && pressFx.btn === id;
    x.beginPath(); x.arc(bt.x, bt.y, 40, 0, Math.PI * 2); x.fillStyle = on ? K : D; x.fill(); x.strokeStyle = K; x.lineWidth = 3; x.stroke();
    x.globalAlpha = .3; x.beginPath(); x.arc(bt.x - 11.2, bt.y - 12.8, 12.8, 0, Math.PI * 2); x.fillStyle = M; x.fill(); x.globalAlpha = 1;
    txt(lab, bt.x, bt.y, lab.length > 4 ? 9 : 10, L);
  });
  // The hint sits under the buttons, never under the D-pad or on the screen edge.
  if (hint) txt(hint, LH ? 130 : 350, 1004, hint.length > 22 ? 8 : 9, K);
}
// The app's own pause and help buttons sit in the top-right corner.
function drawTop(title) {
  if (title) txt(title, 220, 37, 10);
}
// Menu buttons are 260 wide like every other menu; only the team list (flag, name, ratings) is wider.
function optRects(n, h = 50, gap = 62, bottom = 770, w = 260) { const top = bottom - (n - 1) * gap - h; return Array.from({ length: n }, (_, i) => ({ x: 240 - w / 2, y: top + i * gap, w, h })); }
// The team list is taller and sits just under its heading (rows of 52 every 62).
// Main menu: name, sub-line and buttons form one block centred between the top buttons and the controls.
function menuTop(n) { const listH = (n - 1) * 62 + 50; return Math.round(460 - (346 + Math.round(156 * BH / BW) + listH - 254) / 2); }
function panelRects() {
  const p = G.panel, n = p.opts.length;
  if (p.kind === 'teams') return optRects(n, 52, 62, 728, 360);
  if (p.kind === 'title') return optRects(n, 50, 62, menuTop(n) + 92 + Math.round(156 * BH / BW) + (n - 1) * 62 + 50);
  return optRects(n);
}
function titleBlock(t, y = 104) { txtS(t, 240, y, t.length > 14 ? 16 : 20); x.fillStyle = D; x.fillRect(110, y + 22, 260, 3); }
function scoreCard(y) {
  const rows = G.inn;
  box(60, y, 360, 112, L, K, 3);
  rows.forEach((I, i) => {
    const ry = y + 16 + i * 46, t = TEAMS[I.team];
    flag(I.team, 76, ry, 36, 24);
    txt(t.code, 126, ry + 13, 14, K, 'left');
    txt(`${I.runs}/${I.wk}`, 330, ry + 13, 14, K, 'right');
    txt(`(${ov(I.balls)})`, 404, ry + 13, 9, D, 'right');
  });
  x.fillStyle = D; x.fillRect(72, y + 55, 336, 2);
}
function drawBracket(y0) {
  const s = G.slots, r = G.round, qf = G.qf;
  const sfTeams = [r >= 1 ? G.you : null, r >= 1 ? qf[0].w : null, r >= 1 ? qf[1].w : null, r >= 1 ? qf[2].w : null];
  const fTeams = [r >= 2 ? G.you : null, r >= 2 ? G.sf.w : null];
  const cols = [{ x: 40, n: 8, w: 84, list: s }, { x: 168, n: 4, w: 84, list: sfTeams }, { x: 296, n: 2, w: 84, list: fTeams }];
  const H = 46, top = y0, span = 8 * H;
  const pos = (c, i) => top + (i + .5) * span / cols[c].n;
  cols.forEach((c, ci) => c.list.forEach((tm, i) => {
    const cy = pos(ci, i), mine = tm === G.you;
    const lost = tm !== null && ((ci === 0 && r >= 1 && !sfTeams.includes(tm)) || (ci === 1 && r >= 2 && !fTeams.includes(tm)));
    box(c.x, cy - 15, c.w, 30, mine ? K : L, K, 2);
    if (tm === null) txt('?', c.x + c.w / 2, cy + 1, 11, D);
    else { flag(tm, c.x + 5, cy - 8, 22, 16); txt(TEAMS[tm].code, c.x + 56, cy + 1, 10, mine ? L : lost ? M : K); if (lost) { x.fillStyle = D; x.fillRect(c.x + 36, cy, 38, 2); } }
    if (ci < 2 && i % 2 === 0) {
      const y1 = cy, y2 = pos(ci, i + 1), xm = c.x + c.w + 22, ny = pos(ci + 1, i / 2);
      x.strokeStyle = K; x.lineWidth = 2; x.beginPath();
      x.moveTo(c.x + c.w, y1); x.lineTo(xm, y1); x.lineTo(xm, y2); x.lineTo(c.x + c.w, y2); x.moveTo(xm, ny); x.lineTo(cols[ci + 1].x, ny); x.stroke();
    }
  }));
  const fy1 = pos(2, 0), fy2 = pos(2, 1), xm = 296 + 84 + 18, my = (fy1 + fy2) / 2;
  x.strokeStyle = K; x.lineWidth = 2; x.beginPath(); x.moveTo(380, fy1); x.lineTo(xm, fy1); x.lineTo(xm, fy2); x.lineTo(380, fy2); x.moveTo(xm, my); x.lineTo(412, my); x.stroke();
  bigSprite(TROPHY, 412, my - 16, 2);
  [['QF', 82], ['SF', 210], ['FINAL', 338]].forEach(([l, cx]) => txt(l, cx, top - 14, 9, D));
}
function drawPanel() {
  const p = G.panel, rects = panelRects();
  drawTop('');
  if (p.kind === 'title') {
    // The same menu as every other game: name, a small framed preview, one line, then the buttons.
    const top = menuTop(p.opts.length);
    txt('RETRO CRICKET', 240, top + 15, 20, K);
    renderPitch(true);
    const w = 156, h = Math.round(w * BH / BW), px = 240 - w / 2, py = top + 44;
    x.imageSmoothingEnabled = false; x.drawImage(BUF, px, py, w, h); x.imageSmoothingEnabled = true;
    box(px - 4, py - 4, w + 8, h + 8, null, K, 3);
    txt(`CUPS WON ${cups}`, 240, py + h + 22, 11, D);
  } else {
    // The heading, picture and text sit as one block, centred in the space
    // above the buttons, so no screen has a hole in the middle.
    const bodyH = { vs: 170, coin: 190, trophy: 200, card: 150 }[p.kind] || 0;
    const blockBottom = 160 + bodyH + Math.max(0, p.lines.length - 1) * 34 + 10;
    const limit = rects.length ? rects[0].y - 34 : 800;
    const dy = p.kind === 'bracket' ? 0 : p.kind === 'teams' ? 76 : Math.max(0, Math.round((70 + limit) / 2 - (84 + blockBottom) / 2));
    titleBlock(p.title, 104 + dy);
    let y = 160 + dy;
    if (p.kind === 'vs') {
      const you = TEAMS[G.you], opp = TEAMS[G.opp];
      [[G.you, you, 120], [G.opp, opp, 360]].forEach(([i, t, cx]) => {
        flag(i, cx - 40, y, 80, 54);
        txt(t.code, cx, y + 76, 14);
        txt('BAT', cx - 52, y + 104, 8, D, 'left'); pips(t.bat, cx - 18, y + 100, K);
        txt('BWL', cx - 52, y + 122, 8, D, 'left'); pips(t.bowl, cx - 18, y + 118, K);
      });
      txt('VS', 243, y + 30, 20, D); txt('VS', 240, y + 27, 20, K);
      y += 170;
    } else if (p.kind === 'coin' && G.coin) {
      const t = G.coin.t, spinning = !G.coin.done, w = spinning ? Math.abs(Math.cos(t / 55)) : 1;
      const cy = y + 80 - (spinning ? Math.sin(Math.PI * Math.min(1, t / 1300)) * 60 : 0);
      x.fillStyle = D; x.beginPath(); x.ellipse(244, cy + 4, Math.max(2, 50 * w), 50, 0, 0, 7); x.fill();
      x.fillStyle = T; x.beginPath(); x.ellipse(240, cy, Math.max(2, 50 * w), 50, 0, 0, 7); x.fill();
      x.strokeStyle = K; x.lineWidth = 3; x.stroke();
      x.strokeStyle = D; x.lineWidth = 2; x.beginPath(); x.ellipse(240, cy, Math.max(1, 40 * w), 40, 0, 0, 7); x.stroke();
      if (w > .45) txt(spinning ? (Math.cos(t / 55) > 0 ? 'H' : 'T') : G.coin.face[0], 240, cy + 2, 28, K);
      y += 190;
    } else if (p.kind === 'trophy') {
      const ty = y + 10;
      for (let i = 0; i < 30; i++) { const cx = (i * 53 + blink / 8 * (i % 3 + 1)) % 400 + 40, cy = (i * 37 + blink / 5) % 230 + ty - 20; x.fillStyle = i % 3 ? K : D; x.fillRect(cx, cy, 6, 6); }
      bigSprite(TROPHY, 240 - 8 * 11, ty, 11);
      x.fillStyle = L; x.fillRect(240 - 8 * 11 + 5 * 11, ty + 2 * 11, 11, 22);
      y += 200;
    } else if (p.kind === 'card') {
      scoreCard(y); y += 150;
    } else if (p.kind === 'bracket') {
      drawBracket(y + 24);
    }
    if (p.kind !== 'bracket') p.lines.forEach((l, i) => txt(l, 240, y + i * 34, 12, i === 0 ? K : D));
  }
  p.opts.forEach((o, i) => {
    const r = rects[i], on = i === p.sel;
    if (o.team !== undefined) {
      const t = TEAMS[o.team];
      button(r, on, '', c => {
        flag(o.team, r.x + 30, r.y + 12, 36, 24);
        txt(t.name, r.x + 78, r.y + 25, 11, c, 'left');
        txt('BAT', r.x + 262, r.y + 16, 7, c, 'left'); pips(t.bat, r.x + 290, r.y + 12, c);
        txt('BWL', r.x + 262, r.y + 34, 7, c, 'left'); pips(t.bowl, r.x + 290, r.y + 30, c);
      });
    } else if (o.right) button(r, on, '', c => { txt(o.label, r.x + 34, r.y + r.h / 2 + 1, 13, c, 'left'); txt(o.right(), r.x + r.w - 20, r.y + r.h / 2 + 1, 13, c, 'right'); });
    else button(r, on, o.label);
  });
  drawControls(p.opts.length ? 'OK' : '', p.back ? 'BACK' : '', p.opts.length ? 'ARROWS MOVE' : '');
}
function drawHelp() {
  titleBlock('HOW TO PLAY');
  const sec = (t, yy) => { txt(t, 60, yy, 12, K, 'left'); x.fillStyle = D; x.fillRect(60, yy + 12, 360, 2); };
  sec('BATTING', 176);
  [['LEFT', 'LEG SIDE SHOT'], ['UP', 'STRAIGHT SHOT'], ['RIGHT', 'OFF SIDE SHOT'], ['DOWN', 'BLOCK'], ['A', 'HIT ALONG THE GROUND'], ['B', 'HIT IN THE AIR']].forEach(([k, v], i) => {
    const yy = 206 + i * 28; box(60, yy - 11, 64, 22, L, K, 2); txt(k, 92, yy + 1, 9); txt(v, 140, yy + 1, 10, D, 'left');
  });
  txt('SWING AS THE BALL REACHES THE BAT', 240, 368, 9); txt('PLAY TO THE SIDE THE BALL IS ON', 240, 383, 9); txt('LOFTS SCORE BIG BUT CAN BE CAUGHT', 240, 398, 9);
  sec('BOWLING', 424);
  [['UP/DOWN', 'LENGTH'], ['LEFT/RIGHT', 'LINE'], ['A', 'BOWL PACE'], ['B', 'BOWL SPIN']].forEach(([k, v], i) => {
    const yy = 454 + i * 28; box(60, yy - 11, 108, 22, L, K, 2); txt(k, 114, yy + 1, 8); txt(v, 184, yy + 1, 10, D, 'left');
  });
  txt('THEN STOP THE MARKER IN THE DARK BAND', 240, 566, 9); txt('MIX IT UP OR THEY READ YOU', 240, 582, 9);
  txt('A SKIPS THE REPLAY AFTER A BALL', 240, 602, 9, D);
  button({ x: 60, y: 720, w: 360, h: 50 }, true, 'CLOSE');
  drawControls('OK', 'BACK', '');
}
function overBalls(I, cx0, cy) {
  const cur = G.phase === 'result' ? Math.max(0, I.balls - 1) : I.balls, list = I.log.slice(Math.floor(cur / 6) * 6);
  for (let i = 0; i < 6; i++) {
    const cx = cx0 + i * 25, v = list[i];
    x.beginPath(); x.arc(cx, cy, 10, 0, 7);
    if (v === 'W') { x.fillStyle = K; x.fill(); txt('W', cx + 1, cy + 1, 8, L); }
    else { x.fillStyle = v === undefined ? L : T; x.fill(); x.strokeStyle = v === undefined ? M : K; x.lineWidth = 2; x.stroke(); if (v === '.') { x.fillStyle = K; x.fillRect(cx - 1.5, cy - 1.5, 3, 3); } else if (v) txt(v, cx + 1, cy + 1, 8, K); }
  }
}
function drawPlay() {
  const I = inn(), A0 = G.inn[0], B0 = G.inn[1];
  drawTop(`${TEAMS[A0.team].code} V ${TEAMS[B0.team].code}`);
  box(PFX - 3, 58, BW * 2 + 6, 26, L, K, 3);   // same width and border as the field frame
  flag(I.team, 38, 63, 24, 16);
  txt(`${TEAMS[I.team].code} ${I.runs}/${I.wk}`, 72, 72, 12, K, 'left');
  txt(`OV ${ov(I.balls)}/${G.overs}`, 442, 72, 11, K, 'right');
  if (G.view === 'field') renderField(); else renderPitch(false);
  x.imageSmoothingEnabled = false; x.drawImage(BUF, PFX, PFY, BW * 2, BH * 2); x.imageSmoothingEnabled = true;
  box(PFX - 3, PFY - 3, BW * 2 + 6, BH * 2 + 6, null, K, 3);
  box(PFX - 3, 782, BW * 2 + 6, 74, L, K, 3);   // same width and border as the field frame
  const big = !!G.banner && G.phase === 'result';
  let top;
  if (G.phase === 'aim') top = `${LENS[G.marker.len].toUpperCase()} - ${['LEG SIDE', 'AT THE STUMPS', 'OUTSIDE OFF'][G.marker.lane + 1]}`;
  else top = big ? G.banner : G.sub;
  if (G.phase === 'meter') {
    // Accuracy bar: dark band in the middle is the sweet spot.
    const bx0 = 90, bw = 300, by0 = 797, bh = 16;
    box(bx0, by0, bw, bh, T, K, 2);
    x.fillStyle = M; x.fillRect(bx0 + bw * .26, by0 + 2, bw * .48, bh - 4);
    x.fillStyle = K; x.fillRect(bx0 + bw * .41, by0 + 2, bw * .18, bh - 4);
    const px0 = bx0 + 3 + meterPos() * (bw - 6);
    x.fillStyle = L; x.fillRect(px0 - 3, by0 - 4, 6, bh + 8); x.strokeStyle = K; x.lineWidth = 2; x.strokeRect(px0 - 3, by0 - 4, 6, bh + 8);
  } else if (big) txtS(top, 240, 806, 18); else txt(top, 240, 805, 10, K);
  if (big && G.sub) txt(G.sub, 240, 838, 10, D);
  else {
    overBalls(I, 52, 837);
    const right = G.cur === 1 ? `NEED ${Math.max(0, A0.runs + 1 - I.runs)} OFF ${G.overs * 6 - I.balls}` : (userBatting() ? 'YOU BAT' : `YOU BOWL`);
    txt(right, 440, 838, 10, D, 'right');
  }
  let aL = '', bL = '', hint = '';
  if (userBatting()) { aL = 'HIT'; bL = 'LOFT'; hint = `SHOT: ${G.shot === 'leg' ? 'LEG SIDE' : G.shot === 'off' ? 'OFF SIDE' : G.shot === 'block' ? 'BLOCK' : 'STRAIGHT'}`; }
  else if (G.phase === 'aim') { aL = 'PACE'; bL = 'SPIN'; hint = 'ARROWS AIM'; }
  else if (G.phase === 'meter') { aL = 'STOP'; bL = 'STOP'; hint = 'STOP IN THE DARK BAND'; }
  else if (G.phase === 'field' || G.phase === 'result') { aL = 'SKIP'; }
  drawControls(aL, bL, hint);
}
function render() {
  x.setTransform(SC, 0, 0, SC, 0, 0);
  x.fillStyle = L; x.fillRect(0, 0, GW, GH);
  if (G.help) drawHelp(); else if (G.scr === 'play') drawPlay(); else drawPanel();
}

/* ---------- input ---------- */
let holdT = null, holdI = null, holdDir = null;
function dir(dx, dy) {
  unlock();
  if (G.help) return;
  if (G.scr === 'panel') { const n = G.panel.opts.length; if (n && dy) { G.panel.sel = (G.panel.sel + dy + n) % n; tone(600, .02); } return; }
  if (G.scr !== 'play' || G.paused) return;
  if (userBatting()) {
    if (G.swung) return;
    const nv = dx < 0 ? 'leg' : dx > 0 ? 'off' : dy < 0 ? 'straight' : 'block';
    if (nv !== G.shot) { G.shot = nv; tone(660, .02); }
  } else if (G.phase === 'aim') {
    G.marker.lane = clamp(G.marker.lane + dx, -1, 1); G.marker.len = clamp(G.marker.len + dy, 0, 3); tone(660, .02); // DOWN = fuller, toward the batter (at the bottom)
  }
}
function btn(id) {
  unlock();
  if (G.help) { G.help = false; tone(600, .03); return; }
  if (G.scr === 'panel') {
    const p = G.panel;
    if (id === 'A' && p.fromPlay && blink - p.at < 500) return;
    if (id === 'A' && p.opts.length) { tone(880, .04); p.opts[p.sel].fn(); }
    else if (id === 'B' && p.back) p.back();
    return;
  }
  // A skips the replay of the ball just played.
  if (id === 'A' && G.phase === 'field' && G.anim) { G.anim.t = G.anim.dur; return; }
  if (id === 'A' && G.phase === 'result' && G.t > 300) { G.t = G.hold; return; }
  if (userBatting()) { if (G.phase === 'flight' && !G.swung) userSwing(id === 'B'); }
  else if (G.phase === 'aim') startMeter(id === 'A' ? 'PACE' : 'SPIN');
  else if (G.phase === 'meter' && G.t > 120) stopMeter();
}
function stopHold() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; }
function pointerDown(gx, gy) {
  if (G.help) { unlock(); G.help = false; return; }
  const a = DPAD.size / 3;
  pressFx = { t: 160 };
  const ddx = gx - DPAD.x, ddy = gy - DPAD.y;
  if (Math.abs(ddx) <= DPAD.size / 2 + 10 && Math.abs(ddy) <= DPAD.size / 2 + 10 && (Math.abs(ddx) <= a / 2 + 10 || Math.abs(ddy) <= a / 2 + 10)) {
    let d = null;
    if (Math.abs(ddx) > Math.abs(ddy)) d = ddx > 0 ? [1, 0] : [-1, 0]; else if (Math.abs(ddy) > 8) d = ddy > 0 ? [0, 1] : [0, -1];
    // stopHold first: a second finger on the D-pad must not leave an old repeat running.
    if (d) { stopHold(); dir(...d); holdDir = d; holdT = setTimeout(() => { holdI = setInterval(() => dir(...holdDir), 140); }, 300); }
    return;
  }
  if (Math.hypot(gx - BTN_A.x, gy - BTN_A.y) <= 44) { pressFx.btn = 'A'; return btn('A'); }
  if (Math.hypot(gx - BTN_B.x, gy - BTN_B.y) <= 44) { pressFx.btn = 'B'; return btn('B'); }
  if (G.scr === 'panel') {
    const rects = panelRects();
    for (let i = 0; i < rects.length; i++) { const r = rects[i]; if (gx >= r.x && gx <= r.x + r.w && gy >= r.y && gy <= r.y + r.h) { G.panel.sel = i; btn('A'); break; } }
  }
}
function keyDown(key, repeat) {
  const map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  if (map[key]) { dir(...map[key]); return true; }
  if (repeat) return false;
  const k = key.toLowerCase();
  if (k === 'z' || k === 'j' || k === ' ' || k === 'enter') { pressFx = { t: 140, btn: 'A' }; btn('A'); return true; }
  if (k === 'x' || k === 'k') { pressFx = { t: 140, btn: 'B' }; btn('B'); return true; }
  return false;
}

return {
  start: mainMenu,
  update(dt) { if (pressFx) { pressFx.t -= dt; if (pressFx.t <= 0) pressFx = null; } update(dt); },
  render,
  pointerDown,
  pointerMove() {},
  pointerUp() { stopHold(); },
  keyDown,
  keyUp() {},
  releaseAll() { stopHold(); },
  showHelp() { G.help = true; },
  back() {
    if (G.help) { G.help = false; return true; }
    if (G.scr === 'panel' && G.panel.back) { G.panel.back(); return true; }
    return false;
  },
  stop() { stopHold(); try { if (AC) AC.close().catch(() => {}); } catch (e) {} AC = null; },
};
}
