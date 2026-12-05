// @ts-nocheck
/* Retro Kick engine, ported from the approved browser prototype.
 * Draws the whole 480x1040 game onto one canvas; the Phaser host scene shows it
 * as a texture and forwards input. Hooks connect it to the app (sound setting,
 * ads, high scores, sharing, back to the lobby). */
import type { EngineHooks, Engine } from "../shared/engine";

export function createKickEngine(canvas: HTMLCanvasElement, hooks: EngineHooks): Engine {
const C = canvas, x = C.getContext('2d');
const GW = 480, GH = 1040;
const K = '#16170f', D = '#545a41', M = '#7e8562', L = '#abb18c', T = '#9ba17c';
const FONT = "'Press Start 2P', monospace";
const rand = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const pick = a => a[Math.floor(rand() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let seed = 7; const srand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hyp = Math.hypot;

// Draw scale: the host's canvas is RENDER_SCALE times the 480x1040 layout.
const SC = C.width / GW;

/* ---------- sound ---------- */
let AC = null, muted = false;
function unlock() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); }
function tone(f, d = .05, type = 'square', vol = .035, delay = 0) {
  if (!AC || !hooks.soundOn()) return;
  vol *= 1.7;
  const t = AC.currentTime + delay, o = AC.createOscillator(), gn = AC.createGain();
  o.type = type; o.frequency.value = f; gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(gn); gn.connect(AC.destination); o.start(t); o.stop(t + d + .02);
}
const tune = (n, len = .1) => n.forEach((f, i) => tone(f, len, 'square', .045, i * len));
function crowd(d = .9, vol = .05) {
  if (!AC || !hooks.soundOn()) return;
  vol *= 1.5;
  const buf = AC.createBuffer(1, Math.floor(AC.sampleRate * d), AC.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (rand() * 2 - 1) * Math.sin(Math.PI * i / ch.length);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), gn = AC.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1100; gn.gain.value = vol;
  s.connect(f); f.connect(gn); gn.connect(AC.destination); s.start();
}
const whistle = (n = 1) => { for (let i = 0; i < n; i++) { tone(2100, .18, 'sine', .04, i * .3); tone(2300, .18, 'sine', .02, i * .3); } };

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

/* ---------- pixel helpers (draw into the current pixel context g) ---------- */
const BW = 210, BH = 342, PFX = 30, PFY = 90;
const BUF = document.createElement('canvas'); BUF.width = BW; BUF.height = BH;
const b = BUF.getContext('2d');
let g = b;
const R = (px, py, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(px), Math.round(py), w, h); };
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
const PAL = { K: K, d: D, m: M, t: T, l: L };
function spr(rows, x0, y0, s = 1, map = PAL) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = map[r[i]]; if (c) R(x0 + i * s, y0 + j * s, s, s, c); } }); }
function heads(xx, yy, s) { R(xx - 1, yy + 2, 4, 2, [L, T, K, L, M][Math.floor(s * 5)]); R(xx, yy, 2, 2, s < .5 ? T : M); P(xx, yy, K); }

/* ---------- teams and levels ---------- */
const TEAMS = [
  { name: 'CORAL COAST', code: 'CCT', atk: 4, def: 3 }, { name: 'NORTHFIELD', code: 'NFD', atk: 3, def: 4 },
  { name: 'SANDHAVEN', code: 'SHV', atk: 5, def: 2 }, { name: 'IRONBRIDGE', code: 'IRB', atk: 2, def: 5 },
  { name: 'MONSOON BAY', code: 'MNB', atk: 4, def: 4 }, { name: 'ZEYLAN', code: 'ZEY', atk: 3, def: 3 },
  { name: 'LAGOON ISLES', code: 'LGI', atk: 2, def: 3 }, { name: 'REDFORT', code: 'RDF', atk: 3, def: 2 }];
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
const TROPHY = [
  '...##########...', '.##.########.##.', '#...#++++++#...#', '#...########...#', '.#..########..#.', '..############..',
  '....########....', '.....######.....', '......####......', '.......##.......', '.......##.......', '......####......',
  '....########....', '....#++++++#....', '....########....'];
function bigSprite(rows, px, py, s, map = { '#': K, '+': M }) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = map[r[i]]; if (c) { x.fillStyle = c; x.fillRect(px + i * s, py + j * s, s, s); } } }); }
const DIFFS = ['EASY', 'NORMAL', 'HARD'];
// cpuSpd is a share of the user's speed and is always below 1: a CPU
// outfielder is never faster than the player's own man.
const DIFF = {
  EASY: { cpuSpd: .84, chase: 1, centreSave: 1.1, cpuTackle: 1, cpuErr: 14, cpuGk: .75, myGk: .76, mySteal: .66, autoSteal: 1.3, gkGuess: .2, cpuShoot: .85, press: .85, mateSteal: .25, cpuRange: 170, cpuPass: .3 },
  NORMAL: { cpuSpd: .88, chase: 1.06, centreSave: 1.22, cpuTackle: 1, cpuErr: 11, cpuGk: .8, myGk: .76, mySteal: .62, autoSteal: 1, gkGuess: .3, cpuShoot: .8, press: .75, mateSteal: .16, cpuRange: 165, cpuPass: .34 },
  HARD: { cpuSpd: .96, chase: 1.1, centreSave: 1.32, cpuTackle: 1.7, cpuErr: 8, cpuGk: .88, myGk: .68, mySteal: .46, autoSteal: .8, gkGuess: .4, cpuShoot: .98, press: .62, mateSteal: .1, cpuRange: 185, cpuPass: .4 } };
let diffName = 'EASY'; try { diffName = localStorage.getItem('ra-football-diff') || 'EASY'; } catch (e) {}
if (!DIFF[diffName]) diffName = 'EASY';
const dif = () => DIFF[diffName];
let cups = 0; try { cups = +(localStorage.getItem('ra-football-cups') || 0); } catch (e) {}
cups = Math.max(cups, hooks.cups());
const CUP_KEY = 'ra-football-cup';
function saveCup(round = G.round) { try { localStorage.setItem(CUP_KEY, JSON.stringify({ you: G.you, slots: G.slots, qf: G.qf, sf: G.sf, round, len: G.len, diff: diffName })); } catch (e) {} }
function clearCup() { try { localStorage.removeItem(CUP_KEY); } catch (e) {} }
function savedCup() { try { const c = JSON.parse(localStorage.getItem(CUP_KEY) || 'null'); return c && Array.isArray(c.slots) && c.slots.length === 8 && c.round >= 0 && c.round <= 2 ? c : null; } catch (e) { return null; } }

/* ---------- pitch (world 210 x 640, user attacks up) ---------- */
const WH = 640, X0 = 16, X1 = 194, Y0 = 20, Y1 = 620, CX = 105, CY = 320, GL = 86, GR = 124, SPD = 60;
const pitchBG = document.createElement('canvas'); pitchBG.width = BW; pitchBG.height = WH;
(() => {
  g = pitchBG.getContext('2d'); seed = 5;
  R(0, 0, BW, WH, D);
  for (let yy = 1; yy < WH - 3; yy += 5) for (const xx of [2, 6, 202, 206]) heads(xx, yy, srand());
  for (let xx = 12; xx < 198; xx += 5) for (const yy of [1, 633]) heads(xx, yy, srand());
  for (let yy = 10, i = 0; yy < WH - 10; yy += 20, i++) { R(10, yy, 4, 20, i % 2 ? L : D); R(196, yy, 4, 20, i % 2 ? D : L); P(10, yy, K); P(196, yy, K); }
  for (let yy = 8; yy < WH - 8; yy++) R(14, yy, 182, 1, Math.floor((yy - 8) / 24) % 2 ? M : T);
  const LW = (x0, y0, w, h) => R(x0, y0, w, h, L);
  LW(X0, Y0, X1 - X0 + 1, 1); LW(X0, Y1, X1 - X0 + 1, 1); LW(X0, Y0, 1, Y1 - Y0); LW(X1, Y0, 1, Y1 - Y0 + 1);
  LW(X0, CY, X1 - X0, 1);
  for (let a = 0; a < 360; a += 2) P(CX + Math.cos(a * Math.PI / 180) * 26, CY + Math.sin(a * Math.PI / 180) * 26, L);
  R(CX - 1, CY - 1, 3, 3, L);
  const rect = (x0, y0, w, h) => { LW(x0, y0, w, 1); LW(x0, y0 + h, w + 1, 1); LW(x0, y0, 1, h); LW(x0 + w, y0, 1, h); };
  rect(56, Y0, 98, 64); rect(56, Y1 - 64, 98, 64); rect(80, Y0, 50, 20); rect(80, Y1 - 20, 50, 20);
  R(CX, Y0 + 44, 1, 1, L); R(CX, Y1 - 44, 1, 1, L);
  for (let a = 0; a < 360; a += 4) { const px = CX + Math.cos(a * Math.PI / 180) * 22, py = Math.sin(a * Math.PI / 180) * 22; if (Y0 + 44 + py > Y0 + 64) P(px, Y0 + 44 + py, L); if (Y1 - 44 + py < Y1 - 64) P(px, Y1 - 44 + py, L); }
  [[X0, Y0, 1, 1], [X1, Y0, -1, 1], [X0, Y1, 1, -1], [X1, Y1, -1, -1]].forEach(([cx, cy, sx, sy]) => { for (let a = 0; a <= 90; a += 15) P(cx + sx * Math.cos(a * Math.PI / 180) * 4, cy + sy * Math.sin(a * Math.PI / 180) * 4, L); });
  [[Y0 - 11, Y0], [Y1, Y1 + 11]].forEach(([ya, yb]) => {
    R(GL, ya, GR - GL, yb - ya, D);
    for (let xx = GL; xx < GR; xx += 3) Ln(xx, ya, xx, yb, T);
    for (let yy = ya; yy < yb; yy += 3) Ln(GL, yy, GR, yy, T);
    R(GL - 2, ya, 2, yb - ya + 1, L); R(GR, ya, 2, yb - ya + 1, L); R(GL - 2, ya === Y0 - 11 ? ya : yb, GR - GL + 4, 1, L);
    P(GL - 2, ya, K); P(GR + 1, ya, K);
  });
  g = b;
})();
const penBG = document.createElement('canvas'); penBG.width = BW; penBG.height = BH;
(() => {
  g = penBG.getContext('2d'); seed = 9;
  R(0, 0, BW, BH, M);
  R(0, 0, BW, 58, D); R(0, 0, BW, 4, K);
  for (let t = 0; t < 5; t++) { R(0, 4 + t * 10 + 9, BW, 1, K); for (let xx = 2 + (t % 2) * 2; xx < BW - 3; xx += 5) heads(xx, 6 + t * 10, srand()); }
  for (let i = 0, xx = 0; xx < BW; xx += 21, i++) { orect(xx, 58, 21, 9, i % 2 ? L : D); R(xx + 6, 61, 9, 3, i % 2 ? D : T); }
  let yy = 68, k = 0; while (yy < BH) { const h = Math.round(6 + k * 5); R(0, yy, BW, Math.min(h, BH - yy), k % 2 ? M : T); yy += h; k++; }
  R(36, 94, 138, 112, D);
  for (let xx = 38; xx < 174; xx += 6) Ln(xx, 96, xx, 205, T);
  for (let y2 = 98; y2 < 206; y2 += 6) Ln(36, y2, 173, y2, T);
  R(0, 206, BW, 2, L);
  orect(30, 88, 8, 120, L); orect(172, 88, 8, 120, L); orect(30, 86, 150, 8, L);
  R(36, 92, 2, 114, T); R(178, 92, 1, 114, T);
  Ln(30, 208, 12, 252, L, 2); Ln(180, 208, 198, 252, L, 2); Ln(12, 252, 198, 252, L, 2);
  disc(CX, 300, 2, L);
  g = b;
})();

/* ---------- player sprites ---------- */
const PT = {
  stand: ['..KKK..', '.KdddK.', '.KmmmK.', '..KmK..', '.KsssK.', 'KsssssK', 'KmKsKmK', '.KhhhK.', '.KmKmK.', '.KoKoK.', '.KK.KK.'],
  run1: ['..KKK..', '.KdddK.', '.KmmmK.', '..KmK..', '.KsssK.', 'KsssssK', 'mKsssKm', '.KhhhK.', 'KmK.KoK', 'KK..KKK', '.......'],
  run2: ['..KKK..', '.KdddK.', '.KmmmK.', '..KmK..', '.KsssK.', 'KsssssK', 'KmKsKmK', '.KhhhK.', '.KoKmK.', '.KKKmK.', '...KK..'],
  cheer: ['m.KKK.m', 'KKdddKK', '.KmmmK.', '..KmK..', '.KsssK.', '.KsssK.', '.KsssK.', '.KhhhK.', '.KmKmK.', '.KoKoK.', '.KK.KK.'] };
const KIT = [{ s: L, h: K, o: L }, { s: D, h: L, o: D }], GKIT = [{ s: T, h: K, o: T }, { s: K, h: D, o: K }];
const kitMap = (team, gk) => { const k = gk ? GKIT[team] : KIT[team]; return { K: K, d: D, m: M, s: k.s, h: k.h, o: k.o }; };
const KICKER = ['.....KKKK.....', '....KddddK....', '....KddddK....', '....KdmmdK....', '.....KmmK.....', '...KKssssKK...', '..KssssssssK..', '.KssssssssssK.',
  '.KsKssssssKsK.', '.KsKssssssKsK.', '.KmKssssssKmK.', '.KmKssssssKmK.', '..K.KKKKKK.K..', '....KhhhhK....', '....KhhhhK....', '....KmK.KmK...',
  '....KoK.KoK...', '....KoK.KoK...', '....KoK.KoK...', '...KKK..KKK...'];
const KEEPER = ['......KKKK......', '.....KddddK.....', '.....KmmmmK.....', '.....KmKKmK.....', '......KmmK......', '.KK.KKssssKK.KK.', 'KllKKssssssKKllK',
  'KllKssssssssKllK', '.KKKssssssssKKK.', '....KssssssK....', '....KssssssK....', '....KhhhhhhK....', '....KhhhhhhK....', '....KmK..KmK....', '....KoK..KoK....', '....KoK..KoK....', '...KKK....KKK...'];

/* ---------- match state ---------- */
const FORM = [{ r: 'gk', x: 105, y: 612 }, { r: 'df', x: 70, y: 548 }, { r: 'df', x: 140, y: 548 }, { r: 'md', x: 58, y: 455 }, { r: 'md', x: 152, y: 455 }, { r: 'fw', x: 105, y: 380 }];
const G = { scr: 'title', panel: null, len: 2, mode: 'quick', you: 0, opp: 1, score: [0, 0], min: 0, half: false, pause: 0, after: null,
  ctrl: 3, switchCool: 0, grace: 0, cam: CY, camX: CX, banner: '', bannerT: 0, sub: '', paused: false, cel: 0, pens: null, shots: [0, 0] };
let PL = [];
const ball = { x: CX, y: CY, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: 0, tried: {} };
const held = { x: 0, y: 0 };
let blink = 0;
const home = (t, i) => { const f = FORM[i]; return { x: t ? 210 - f.x : f.x, y: t ? Y0 + Y1 - f.y : f.y }; };
const teamSkill = t => t === 0 ? TEAMS[G.you] : TEAMS[G.opp];
function makePlayers() { PL = []; [0, 1].forEach(t => FORM.forEach((f, i) => { const h = home(t, i); PL.push({ idx: PL.length, team: t, i, gk: f.r === 'gk', x: h.x, y: h.y, vx: 0, vy: 0, fx: 0, fy: t ? 1 : -1, stun: 0, kcool: 0, anim: 0, think: 0, weave: 0, hold: 0 }); })); }
function say(text, sub = '', ms = 1400) { G.banner = text; G.sub = sub; G.bannerT = ms; }
function give(p) { ball.owner = p.idx; ball.vx = ball.vy = ball.vz = 0; ball.z = 0; ball.x = p.x; ball.y = p.y + (p.team ? 4 : -4); ball.last = p.team; ball.tried = {}; }
function kickoff(team) {
  PL.forEach(p => { const h = home(p.team, p.i); p.x = h.x; p.y = h.y; p.vx = p.vy = 0; p.stun = 0; p.kcool = 0; p.hold = 0; });
  const fw = PL.find(p => p.team === team && p.i === 5); fw.x = CX; fw.y = CY + (team ? -4 : 4);
  ball.x = CX; ball.y = CY; give(fw);
  if (team === 0) G.ctrl = fw.idx;
  G.grace = 900; G.pause = 700; G.after = null; G.cam = CY; G.camX = CX;
}
function startMatch() { hooks.started?.(); G.score = [0, 0]; G.min = 0; G.half = false; G.shots = [0, 0]; makePlayers(); G.scr = 'play'; G.panel = null; G.paused = false; G.cel = 0; kickoff(0); say('KICK OFF', '', 1200); whistle(); }

/* ---------- match logic ---------- */
const own = t => t === 0 ? Y1 : Y0, att = t => t === 0 ? Y0 : Y1, fwd = t => t === 0 ? -1 : 1;
function nearestTo(px, py, team, outfield = true, except = -1) { let bi = -1, bd = 1e9; PL.forEach(p => { if (p.team !== team || (outfield && p.gk) || p.idx === except) return; const d = hyp(p.x - px, p.y - py); if (d < bd) { bd = d; bi = p.idx; } }); return [bi, bd]; }
function oppDist(p) { let bd = 1e9; PL.forEach(q => { if (q.team !== p.team) bd = Math.min(bd, hyp(q.x - p.x, q.y - p.y)); }); return bd; }
function target(p) {
  const h = home(p.team, p.i), poss = ball.owner >= 0 ? PL[ball.owner].team : -1;
  let ty = h.y + (ball.y - CY) * .55, tx = h.x + (ball.x - CX) * .35;
  if (poss === p.team) ty += fwd(p.team) * 45; else if (poss >= 0) ty -= fwd(p.team) * 18;
  return { x: clamp(tx, X0 + 6, X1 - 6), y: clamp(ty, Y0 + 12, Y1 - 12) };
}
function steer(p, tx, ty, spd) { const dx = tx - p.x, dy = ty - p.y, d = hyp(dx, dy); if (d < 1.2) { p.vx = p.vy = 0; return; } const s = Math.min(spd, d * 6); p.vx = dx / d * s; p.vy = dy / d * s; }
function kick(p, tx, ty, sp, lob = 0) {
  const dx = tx - ball.x, dy = ty - ball.y, d = hyp(dx, dy) || 1;
  ball.owner = -1; ball.vx = dx / d * sp; ball.vy = dy / d * sp; ball.vz = lob; ball.z = lob ? 1 : 0; ball.last = p.team; ball.tried = {}; ball.unaimed = false;
  p.kcool = 320; tone(lob ? 300 : 420, .05, 'square', .04);
}
function bestPass(p, dir) {
  let best = -1, bs = -1e9;
  PL.forEach(q => {
    if (q.team !== p.team || q.idx === p.idx || q.gk) return;
    const dx = q.x - p.x, dy = q.y - p.y, d = hyp(dx, dy); if (d < 14 || d > 190) return;
    let s = (fwd(p.team) * dy) * .5 - d * .12 + Math.min(34, oppDist(q)) * 1.3;
    // Lane check: an opponent close to the line of the pass will cut it out.
    PL.forEach(o => {
      if (o.team === p.team) return;
      const t = clamp(((o.x - p.x) * dx + (o.y - p.y) * dy) / (d * d), 0, 1);
      const off = hyp(p.x + dx * t - o.x, p.y + dy * t - o.y);
      if (t > .05 && t < .95 && off < 14) s -= (14 - off) * 6;
    });
    if (dir && (dir.x || dir.y)) s += ((dx * dir.x + dy * dir.y) / (d * hyp(dir.x, dir.y))) * 70;
    if (s > bs) { bs = s; best = q.idx; }
  });
  return best;
}
function pass(p, q) { const d = hyp(q.x - p.x, q.y - p.y); kick(p, q.x + q.vx * .3, q.y + q.vy * .3, clamp(d * 2.3, 110, 205), d > 120 ? 70 : 0); }
function shoot(p, aimX, err) { const tx = aimX + (rand() - .5) * 2 * err; const dg = Math.abs(att(p.team) - p.y); G.shots[p.team]++; ball.shotFrom = hyp(CX - p.x, att(p.team) - p.y); kick(p, tx, att(p.team) + fwd(p.team) * 6, dg > 220 ? 250 : 235, dg > 160 ? 40 : 0); }
function steal(by, from) { give(by); from.stun = 420; by.kcool = 0; G.grace = 450; tone(250, .06, 'triangle'); if (by.team === 0) G.ctrl = by.idx; }
function goal(team) {
  G.score[team]++; G.cel = 2200; hooks.buzz(true); G.lastGoal = team; crowd(1.6, .07); tune([523, 659, 784, 1046, 784, 1046], .1);
  say('GOAL!', `${TEAMS[team === 0 ? G.you : G.opp].code} ${G.score[0]} - ${G.score[1]}`, 1900);
  ball.vx = ball.vy = 0; ball.owner = -1;
  G.pause = 2000; G.after = () => kickoff(1 - team);
}
function restartFrom(team, px, py, label) {
  const [qi] = nearestTo(px, py, team);
  const q = PL[qi]; q.x = px; q.y = py; give(q); G.grace = 800; G.pause = 500; G.after = null;
  if (team === 0) G.ctrl = q.idx;
  say(label, '', 900); whistle();
}
function goalKick(team) { const k = PL.find(p => p.team === team && p.gk); k.x = CX; k.y = own(team) + fwd(team) * 8; give(k); k.hold = 900; G.grace = 900; G.pause = 400; say('GOAL KICK', '', 900); }
function ballOut() {
  if (ball.y < Y0 - 1) {
    if (ball.x > GL && ball.x < GR && ball.z < 10) return goal(0);
    if (ball.last === 0) return goalKick(1);
    return restartFrom(0, ball.x < CX ? X0 + 2 : X1 - 2, Y0 + 2, 'CORNER');
  }
  if (ball.y > Y1 + 1) {
    if (ball.x > GL && ball.x < GR && ball.z < 10) return goal(1);
    if (ball.last === 1) return goalKick(0);
    return restartFrom(1, ball.x < CX ? X0 + 2 : X1 - 2, Y1 - 2, 'CORNER');
  }
  restartFrom(1 - ball.last, clamp(ball.x, X0 + 2, X1 - 2), clamp(ball.y, Y0 + 6, Y1 - 6), 'THROW-IN');
}
// The penalty area: a keeper holding the ball in here cannot be tackled.
const inOwnBox = p => Math.abs(p.y - own(p.team)) < 46 && p.x > 58 && p.x < 152;
function gkSkill(t) { const d = dif(); return t === 0 ? d.myGk + (TEAMS[G.you].def - 3) * .03 : d.cpuGk + (TEAMS[G.opp].def - 3) * .04; }

function matchUpdate(dt) {
  const s = dt / 1000, d = dif();
  if (G.bannerT > 0) G.bannerT -= dt;
  if (G.cel > 0) G.cel -= dt;
  if (G.pause > 0) { G.pause -= dt; if (G.pause <= 0 && G.after) { const f = G.after; G.after = null; f(); } return; }
  G.min += s * 90 / (G.len * 60);
  if (!G.half && G.min >= 45) { G.half = true; whistle(2); say('HALF TIME', `${G.score[0]} - ${G.score[1]}`, 1800); G.pause = 1900; G.after = () => kickoff(1); return; }
  if (G.min >= 90) { G.min = 90; whistle(3); return fullTime(); }
  if (G.grace > 0) G.grace -= dt;
  if (G.switchCool > 0) G.switchCool -= dt;
  // who is the user's player
  if (ball.owner >= 0 && PL[ball.owner].team === 0) G.ctrl = ball.owner;
  else if (G.switchCool <= 0) {
    const [ni, nd] = nearestTo(ball.x, ball.y, 0); const c = PL[G.ctrl];
    if (ni >= 0 && ni !== G.ctrl && (c.gk || nd + 8 < hyp(c.x - ball.x, c.y - ball.y))) { G.ctrl = ni; G.switchCool = 350; }
  }
  const owner = ball.owner >= 0 ? PL[ball.owner] : null;
  const [chase1] = nearestTo(ball.x, ball.y, 1);
  // The user's nearest team-mate (not the one being controlled) presses the
  // ball whenever the user's side does not have it.
  const [chase0] = nearestTo(ball.x, ball.y, 0, true, G.ctrl);
  // A second CPU player drops goal-side of the user's carrier to cover.
  const [cover1] = nearestTo(ball.x, ball.y - 30, 1, true, chase1);
  const myAtk = 1 + (TEAMS[G.you].atk - 3) * .02;
  PL.forEach(p => {
    if (p.kcool > 0) p.kcool -= dt;
    if (p.stun > 0) { p.stun -= dt; p.vx *= .8; p.vy *= .8; return; }
    const base = p.team === 1 ? Math.min(SPD * .99, SPD * d.cpuSpd * (1 + (TEAMS[G.opp].atk - 3) * .02)) : SPD;
    if (p.team === 0 && p.idx === G.ctrl) {
      // A keeper the player is holding the ball with clears it after 3 s.
      if (p.gk && owner === p) {
        p.userHold = (p.userHold || 0) + dt;
        if (p.userHold > 3000) { p.userHold = 0; const q = bestPass(p); if (q >= 0) pass(p, PL[q]); else kick(p, CX + (rand() - .5) * 80, CY, 190, 80); return; }
      } else p.userHold = 0;
      const mx = held.x, my = held.y, m = hyp(mx, my);
      const spd = owner === p ? SPD * .9 * myAtk : SPD;
      if (m) { p.vx = mx / m * spd; p.vy = my / m * spd; } else { p.vx = p.vy = 0; }
      return;
    }
    if (p.gk) {
      const sk = gkSkill(p.team), line = own(p.team) + fwd(p.team) * 3;
      if (owner === p) { p.vx = p.vy = 0; p.hold -= dt; if (p.hold <= 0) { const q = bestPass(p); if (q >= 0) pass(p, PL[q]); else kick(p, CX + (rand() - .5) * 80, CY, 190, 80); } return; }
      const toward = ball.owner < 0 && (p.team === 0 ? ball.vy > 60 : ball.vy < -60);
      if (toward) { const tt = (own(p.team) - ball.y) / ball.vy, cx = ball.x + ball.vx * tt; steer(p, clamp(cx, GL - 3, GR + 3), line, SPD * (.7 + sk)); }
      else if (ball.owner < 0 && Math.abs(ball.y - own(p.team)) < 46 && ball.x > 60 && ball.x < 150) steer(p, ball.x, ball.y, SPD * .9);
      // One-on-one: come off the line to narrow the angle.
      else if (owner && owner.team !== p.team && hyp(owner.x - CX, owner.y - own(p.team)) < 70) { const k = clamp(1 - hyp(owner.x - CX, owner.y - own(p.team)) / 70, 0, 1) * .45 + .12; steer(p, lerp(CX, owner.x, k), lerp(own(p.team), owner.y, k), SPD * .85); }
      else steer(p, clamp(CX + (ball.x - CX) * .22, GL + 4, GR - 4), line, SPD * .8);
      return;
    }
    if (owner === p) { // CPU carrier (team 1)
      p.think -= dt;
      if (p.think <= 0) {
        p.think = 260;
        const dg = hyp(CX - p.x, own(0) - p.y);
        if (dg < d.cpuRange && rand() < (dg < 90 ? .55 : dg < 150 ? .25 : .1) * d.cpuShoot) { const gk0 = PL.find(q => q.team === 0 && q.gk); const far = gk0 && gk0.x > CX ? GL + 5 : GR - 5; shoot(p, rand() < .7 ? far : pick([GL + 5, GR - 5]), d.cpuErr); return; }
        // An open team-mate further up the pitch gets the ball.
        if (rand() < d.cpuPass) { const q = bestPass(p); if (q >= 0 && PL[q].y > p.y + 20 && oppDist(PL[q]) > 18) { pass(p, PL[q]); return; } }
        if (oppDist(p) < 16 && rand() < .6) { const q = bestPass(p); if (q >= 0) { pass(p, PL[q]); return; } }
        p.weave = (rand() - .5) * 70;
      }
      steer(p, clamp(CX + p.weave, X0 + 10, X1 - 10), own(0) - 18, base * .9);
      return;
    }
    // Defenders chasing the user's carrier get a burst on NORMAL and HARD, so a
    // straight run at goal can be caught.
    const chaseSpd = owner && owner.team === 0 ? Math.min(SPD * .99, base * d.chase) : base;
    if (p.team === 1 && p.idx === chase1 && (!owner || owner.team === 0)) { steer(p, ball.x + ball.vx * .2, ball.y + ball.vy * .2, chaseSpd); return; }
    if (p.team === 1 && p.idx === cover1 && owner && owner.team === 0 && !owner.gk) {
      const near = hyp(owner.x - p.x, owner.y - p.y) < 14;
      steer(p, near ? owner.x : lerp(owner.x, CX, .3), near ? owner.y : Math.max(Y0 + 14, owner.y - 24), chaseSpd); return;
    }
    if (p.team === 0 && p.idx === chase0 && (!owner || owner.team === 1)) {
      // Get goal-side of the carrier, then close in.
      const gx = owner ? owner.x + (CX - owner.x) * .15 : ball.x + ball.vx * .2, gy = owner ? owner.y + 7 : ball.y + ball.vy * .2;
      steer(p, gx, gy, base * d.press); return;
    }
    const t = target(p); steer(p, t.x, t.y, base * .85);
  });
  PL.forEach(p => {
    p.x = clamp(p.x + p.vx * s, X0 - 6, X1 + 6); p.y = clamp(p.y + p.vy * s, Y0 - 8, Y1 + 8);
    const sp = hyp(p.vx, p.vy); if (sp > 4) { p.fx = p.vx / sp; p.fy = p.vy / sp; p.anim += sp * s; }
  });
  // ball
  if (ball.owner >= 0) {
    const o = PL[ball.owner]; ball.x = o.x + o.fx * 4; ball.y = o.y + o.fy * 4 + 1; ball.z = 0;
    if (G.grace <= 0) PL.forEach(q => {
      if ((o.gk && inOwnBox(o)) || q.team === o.team || q.gk || q.stun > 0 || hyp(q.x - o.x, q.y - o.y) > 6) return;
      const rate = q.team === 1 ? d.cpuTackle : (q.idx === G.ctrl ? d.autoSteal : d.mateSteal);
      if (ball.owner === o.idx && rand() < rate * s) steal(q, o);
    });
  } else {
    ball.x += ball.vx * s; ball.y += ball.vy * s;
    const k = Math.exp(-1.25 * s); ball.vx *= k; ball.vy *= k;
    if (ball.z > 0 || ball.vz > 0) { ball.z += ball.vz * s; ball.vz -= 220 * s; if (ball.z <= 0) { ball.z = 0; ball.vz = ball.vz < -40 ? -ball.vz * .35 : 0; } }
    if (ball.y < Y0 - 1 || ball.y > Y1 + 1 || ball.x < X0 - 1 || ball.x > X1 + 1) return ballOut();
    const sp = hyp(ball.vx, ball.vy);
    for (const p of PL) {
      if (p.kcool > 0 || p.stun > 0 || ball.z > 7) continue;
      const dd = hyp(p.x - ball.x, p.y - ball.y);
      if (p.gk && dd < (ball.shotFrom < 80 ? 11 : 9) && sp > 100 && ball.last !== p.team && !ball.tried[p.idx]) {
        ball.tried[p.idx] = 1;
        if (rand() < gkSkill(p.team) * (sp > 215 ? .85 : 1.05) * (ball.shotFrom < 30 ? .85 : 1) * (p.team === 1 && ball.unaimed ? d.centreSave : 1)) {
          if (sp < 225 && rand() < .6) { give(p); p.hold = 800; G.grace = 1200; say('SAVED!', '', 900); }
          else { ball.vy = -ball.vy * .3; ball.vx = (rand() - .5) * 120; ball.last = p.team; p.kcool = 300; say('GREAT SAVE!', '', 900); }
          tone(700, .06); return;
        }
        p.kcool = 200; continue;
      }
      if (dd < (p.gk ? 7 : 5)) {
        if (sp > 150 && ball.last !== p.team) { if (ball.tried[p.idx]) continue; ball.tried[p.idx] = 1; if (rand() > .4) continue; }
        give(p); if (p.gk) p.hold = 700;
        if (p.team === 0 && !p.gk) G.ctrl = p.idx;
        break;
      }
    }
  }
  G.cam = lerp(G.cam, ball.y, .14); G.camX = lerp(G.camX, ball.x, .14);
}
/** The team-mate a pass would go to right now (null when the user is not on the ball). */
function passTarget() {
  const c = PL[G.ctrl];
  if (!c || ball.owner !== c.idx || G.scr !== 'play') return null;
  const q = bestPass(c, { x: held.x || c.fx, y: held.y || c.fy });
  return q >= 0 ? PL[q] : null;
}
function userA() {
  const c = PL[G.ctrl];
  if (ball.owner === c.idx) { const q = bestPass(c, { x: held.x || c.fx, y: held.y || c.fy }); if (q >= 0) pass(c, PL[q]); }
  else if (c.stun <= 0) {
    const o = ball.owner >= 0 ? PL[ball.owner] : null;
    if (o && o.team === 1 && !(o.gk && inOwnBox(o)) && hyp(o.x - c.x, o.y - c.y) < 12 && G.grace <= 0) {
      if (rand() < dif().mySteal + (hyp(o.x - c.x, o.y - c.y) < 6 ? .15 : 0)) steal(c, o);
      else { c.stun = 450; c.x += (o.x - c.x) * .5; c.y += (o.y - c.y) * .5; tone(140, .08, 'triangle'); }
    } else { c.x += c.fx * 5; c.y += c.fy * 5; }
  }
}
function userB() {
  const c = PL[G.ctrl];
  if (ball.owner === c.idx) { const aim = held.x < 0 ? GL + 5 : held.x > 0 ? GR - 5 : CX + (rand() - .5) * 18; shoot(c, aim, clamp(4.5 + (3 - TEAMS[G.you].atk) * .8, 2, 7) * (1 + hyp(CX - c.x, Y0 - c.y) / 110));
    // A shot not aimed left or right goes at the keeper, who saves it more often.
    ball.unaimed = !held.x; }
  else {
    // Prefer the nearest team-mate who is goal-side of the ball; the pick
    // then stays put until the ball is won (no automatic switch-back).
    let ni = -1, bd = 1e9;
    PL.forEach(q => { if (q.team !== 0 || q.gk || q.idx === G.ctrl) return; const dd = hyp(q.x - ball.x, q.y - ball.y) + (q.y < ball.y - 4 ? 60 : 0); if (dd < bd) { bd = dd; ni = q.idx; } });
    if (ni >= 0) { G.ctrl = ni; G.switchCool = 2600; tone(880, .03); }
  }
}

/* ---------- penalties ---------- */
const ZX = [64, 105, 146], ZY = [192, 132];
function startPens() {
  G.scr = 'pens'; G.pens = { kicks: [[], []], turn: 0, phase: 'aim', t: 0, zone: { c: 1, r: 0 }, dive: null, kz: null, res: '', saved: false };
  say('PENALTIES', 'YOU SHOOT FIRST', 1500);
}
function pensTally(k) { return k.reduce((a, v) => a + v, 0); }
function pensDecided() {
  const [a, bb] = G.pens.kicks, ga = pensTally(a), gb = pensTally(bb), na = a.length, nb = bb.length;
  if (na <= 5 && nb <= 5) { if (ga > gb + (5 - nb)) return 0; if (gb > ga + (5 - na)) return 1; }
  if (na === nb && na >= 5 && ga !== gb) return ga > gb ? 0 : 1;
  return -1;
}
function pensShoot() {
  const pn = G.pens; pn.phase = 'run'; pn.t = 0;
  if (pn.turn === 0) {
    pn.kz = { ...pn.zone };
    // The keeper cannot see the aim; he leans toward where you have been
    // putting your kicks, so varying them pays.
    const hist = pn.hist || (pn.hist = []);
    const counts = [0, 0, 0]; hist.forEach(k => counts[k.c]++);
    const fav = counts.indexOf(Math.max(...counts));
    const guess = hist.length && rand() < dif().gkGuess * 1.6 ? (rand() < .6 ? fav : pick(hist.slice(-3)).c) : Math.floor(rand() * 3);
    const gr = hist.length && rand() < .5 ? pick(hist.slice(-2)).r : (rand() < .4 ? 1 : 0);
    pn.dive = { c: guess, r: gr }; hist.push({ ...pn.kz });
  }
  else { pn.kz = { c: pick([0, 0, 1, 2, 2]), r: rand() < .35 ? 1 : 0 }; pn.dive = null; }
}
function pensResolve() {
  const pn = G.pens, kz = pn.kz, dv = pn.dive || { c: 1, r: 0 };
  let goalIn = true, txt2 = '';
  const missP = pn.turn === 0 ? (kz.r === 1 ? (kz.c !== 1 ? .12 : .1) : .03) : .08;
  if (rand() < missP) { goalIn = false; txt2 = kz.r ? 'OVER THE BAR' : 'WIDE'; }
  else if (dv.c === kz.c && rand() < (dv.r === kz.r ? .88 : .3)) { goalIn = false; txt2 = 'SAVED'; }
  pn.kicks[pn.turn].push(goalIn ? 1 : 0); pn.saved = !goalIn && txt2 === 'SAVED'; pn.missed = !goalIn && !pn.saved;
  if (goalIn) { hooks.buzz(false); crowd(1, .06); tune([523, 659, 784], .1); say('GOAL!', '', 1200); }
  else { tone(160, .2, 'triangle'); say(txt2 === 'SAVED' ? 'SAVED!' : 'MISSED!', txt2 === 'SAVED' ? '' : txt2, 1200); }
  pn.phase = 'res'; pn.t = 0;
}
function pensUpdate(dt) {
  const pn = G.pens; if (!pn) return;
  if (G.bannerT > 0) G.bannerT -= dt;
  pn.t += dt;
  if (pn.phase === 'aim' && pn.turn === 1) { pn.phase = 'run'; pn.t = 0; pensShoot(); }
  if (pn.phase === 'run' && pn.t >= 650) { pn.phase = 'fly'; pn.t = 0; tone(420, .05); }
  else if (pn.phase === 'fly' && pn.t >= 520) pensResolve();
  else if (pn.phase === 'res' && pn.t >= 1500) {
    const w = pensDecided();
    if (w >= 0) { G.pensWinner = w; return endMatch(); }
    pn.turn = 1 - pn.turn; pn.phase = 'aim'; pn.t = 0; pn.dive = null; pn.zone = { c: 1, r: 0 };
    if (pn.turn === 0) say('YOUR KICK', '', 900); else say('SAVE IT', 'PICK A SIDE TO DIVE', 1100);
  }
}

/* ---------- menus ---------- */
// A card that opens straight out of play ignores A for half a second, so mashing the
// button as the match ends cannot press its first option (which may start an ad).
function panel(p) { G.panel = Object.assign({ sel: 0, lines: [], opts: [], at: blink, fromPlay: G.scr === 'play' || G.scr === 'pens' }, p); G.scr = 'panel'; }
function mainMenu() {
  // A resumed cup plays at its own length; back here the player's setting applies again.
  let l = 0; try { l = +(localStorage.getItem('ra-football-len') || 0); } catch (e) {} G.len = l === 2 || l === 3 || l === 5 ? l : 2;
  G.paused = false; G.cel = 0; G.pens = null; makePlayers(); kickoff(0); G.pause = 0;
  const sc = savedCup();
  panel({ kind: 'title', back: () => hooks.exit(), opts: [
    ...(sc ? [{ label: 'CONTINUE CUP', fn: () => resumeCup(sc) }] : []),
    { label: sc ? 'NEW CUP' : 'CUP', fn: () => teamPick('cup') },
    { label: 'QUICK MATCH', fn: () => teamPick('quick') },
    { label: 'MATCH', right: () => `${G.len} MIN`, fn: () => { G.len = G.len === 2 ? 3 : G.len === 3 ? 5 : 2; try { localStorage.setItem('ra-football-len', String(G.len)); } catch (e) {} } },
    { label: 'LEVEL', right: () => diffName, fn: () => { diffName = DIFFS[(DIFFS.indexOf(diffName) + 1) % 3]; try { localStorage.setItem('ra-football-diff', diffName); } catch (e) {} } }] });
}
function teamPick(mode) { panel({ title: 'PICK YOUR TEAM', back: mainMenu, kind: 'teams', opts: TEAMS.map((t, i) => ({ team: i, fn: () => mode === 'cup' ? startCup(i) : startQuick(i) })) }); }
try { const l = +(localStorage.getItem('ra-football-len') || 0); if (l === 2 || l === 3 || l === 5) G.len = l; } catch (e) {}
function startQuick(i) { G.mode = 'quick'; G.you = i; G.opp = pick(TEAMS.map((_, j) => j).filter(j => j !== i)); preMatch(); }
function preMatch() { panel({ kind: 'vs', title: G.mode === 'cup' ? ['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][G.round] : 'MATCH DAY', lines: [`${G.len} MINUTES - ${diffName}`, 'YOU KICK OFF'], opts: [{ label: 'KICK OFF', fn: startMatch }] }); }
function fullTime() {
  if (G.mode === 'cup' && G.score[0] === G.score[1]) { G.pause = 0; panel({ kind: 'card', title: 'FULL TIME', lines: ['ALL SQUARE', 'PENALTIES DECIDE IT'], opts: [{ label: 'TO PENALTIES', fn: startPens }] }); return; }
  G.pensWinner = -1; endMatch();
}
function endMatch() {
  const pw = G.pensWinner, [a, bb] = G.score;
  const result = pw >= 0 ? (pw === 0 ? 1 : -1) : Math.sign(a - bb);
  const lines = [];
  if (pw >= 0) lines.push(`PENALTIES ${pensTally(G.pens.kicks[0])} - ${pensTally(G.pens.kicks[1])}`);
  lines.push(result > 0 ? `${TEAMS[G.you].name} WIN` : result < 0 ? `${TEAMS[G.opp].name} WIN` : 'A DRAW');
  result > 0 ? tune([523, 659, 784, 1046, 1318], .13) : result < 0 ? tune([392, 349, 330, 262], .17) : tone(500, .2);
  let opts;
  if (G.mode === 'cup') {
    // A won round is saved at once, so closing the app on the result card does not replay it.
    if (result > 0 && G.round < 2) saveCup(G.round + 1);
    if (result > 0) opts = [G.round < 2 ? { label: 'NEXT ROUND', fn: () => afterAd(hooks.adBreak, () => { G.round++; bracket(); }) } : { label: 'LIFT THE CUP', fn: champion }];
    else { clearCup(); lines.push(`OUT IN THE ${['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][G.round]}`); opts = [replayOpt(), { label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }]; }
  } else opts = [{ label: 'PLAY AGAIN', fn: () => afterAd(hooks.adBreak, () => startQuick(G.you)) }, { label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }];
  G.pensWinner = -1;
  const myGoals = G.score[0];
  if (hooks.canShare()) opts.push({ label: 'SHARE SCORE', fn: () => hooks.share(myGoals) });
  // Freeze the match (or shootout) behind the result card.
  G.pause = 1e9; G.after = null; if (G.pens) G.pens.phase = 'done';
  hooks.matchOver(myGoals, () => panel({ title: result > 0 ? 'YOU WIN!' : result < 0 ? 'YOU LOSE' : 'FULL TIME', kind: 'card', lines, opts }), diffName !== 'EASY');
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
function simRes(a, bb) { const p = .5 + ((TEAMS[a].atk + TEAMS[a].def) - (TEAMS[bb].atk + TEAMS[bb].def)) * .06; return rand() < p ? { w: a, l: bb } : { w: bb, l: a }; }
function startCup(i) {
  G.mode = 'cup'; G.you = i;
  const s = [i, ...shuffle(TEAMS.map((_, j) => j).filter(j => j !== i))];
  G.slots = s; G.qf = [[s[2], s[3]], [s[4], s[5]], [s[6], s[7]]].map(([a, bb]) => simRes(a, bb));
  G.sf = simRes(G.qf[1].w, G.qf[2].w); G.round = 0; bracket();
}
function resumeCup(c) {
  G.mode = 'cup'; G.you = c.you; G.slots = c.slots; G.qf = c.qf; G.sf = c.sf; G.round = c.round; G.len = c.len;
  if (DIFF[c.diff]) diffName = c.diff;
  bracket();
}
// Quitting loses the cup run, so it asks first.
function quitCupAsk() {
  panel({ title: 'QUIT THE CUP?', kind: 'card', back: bracket, lines: ['YOUR CUP RUN WILL BE LOST'],
    opts: [{ label: 'KEEP PLAYING', fn: bracket }, { label: 'QUIT CUP', fn: () => { clearCup(); mainMenu(); } }] });
}
function bracket() { saveCup(); G.opp = [G.slots[1], G.qf[0].w, G.sf.w][G.round]; panel({ kind: 'bracket', title: ['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][G.round], opts: [{ label: 'PLAY', fn: preMatch }, { label: 'QUIT CUP', fn: quitCupAsk }] }); }
function champion() {
  cups++; try { localStorage.setItem('ra-football-cups', String(cups)); } catch (e) {}
  clearCup(); hooks.cupWon(cups); hooks.buzz(true);
  tune([523, 659, 784, 1046, 784, 1046, 1318], .12); crowd(1.6, .06);
  panel({ kind: 'trophy', title: 'CHAMPIONS!', lines: [TEAMS[G.you].name, `CUPS WON: ${cups}`], opts: [{ label: 'MAIN MENU', fn: () => afterAd(hooks.leaveResult, mainMenu) }] });
}

/* ---------- rendering: match ---------- */
const VW = 105, VH = 171;
function drawPlayer(p, cx0, cy0, cheer) {
  const px = Math.round((p.x - cx0) * 2), py = Math.round((p.y - cy0) * 2);
  if (py < -26 || py > BH + 8 || px < -10 || px > BW + 10) return;
  ell(px, py, 7, 2, D);
  const moving = hyp(p.vx, p.vy) > 5;
  const rows = cheer ? PT.cheer : moving ? (Math.floor(p.anim / 7) % 2 ? PT.run1 : PT.run2) : PT.stand;
  spr(rows, px - 7, py - 21, 2, kitMap(p.team, p.gk));
  if (p.stun > 0 && Math.floor(blink / 100) % 2) { R(px - 5, py - 26, 2, 2, K); R(px + 3, py - 26, 2, 2, K); }
}
function camFor(fx, fy) { return { x: Math.round(clamp(fx - VW / 2, 0, BW - VW)), y: Math.round(clamp(fy - VH / 2, 0, WH - VH)) }; }
function renderMatch() {
  g = b;
  const cm = camFor(G.camX, G.cam);
  b.imageSmoothingEnabled = false; b.drawImage(pitchBG, cm.x, cm.y, VW, VH, 0, 0, BW, BH);
  PL.slice().sort((a, c) => a.y - c.y).forEach(p => drawPlayer(p, cm.x, cm.y, G.cel > 0 && p.team === (G.lastGoal ?? -1)));
  const bx = Math.round((ball.x - cm.x) * 2), by = Math.round((ball.y - cm.y) * 2), bz = Math.round(ball.z * 2);
  ell(bx, by + 2, 4, 1, D);
  disc(bx, by - bz, 4, K); disc(bx, by - bz, 3, L); R(bx - 1, by - bz - 1, 2, 2, K); P(bx + 2, by - bz + 1, K); P(bx - 2, by - bz + 2, K);
  const c = PL[G.ctrl];
  if (c) { const mx = Math.round((c.x - cm.x) * 2), my = Math.round((c.y - cm.y) * 2) - 32; if (Math.floor(blink / 250) % 3) { R(mx - 5, my, 11, 2, K); R(mx - 3, my + 2, 7, 2, K); R(mx - 1, my + 4, 3, 2, K); R(mx - 3, my, 7, 2, L); } }
  // Pass target: a bar over the receiver, or a marker on the screen edge
  // pointing to him when he is out of view.
  const pt = passTarget();
  if (pt) {
    const tx = Math.round((pt.x - cm.x) * 2), ty = Math.round((pt.y - cm.y) * 2);
    if (tx >= 0 && tx <= BW && ty >= 26 && ty <= BH) { R(tx - 5, ty - 29, 11, 3, K); R(tx - 4, ty - 28, 9, 1, L); }
    else { const ex = clamp(tx, 7, BW - 7), ey = clamp(ty, 7, BH - 7); R(ex - 4, ey - 4, 9, 9, K); R(ex - 2, ey - 2, 5, 5, L); }
  }
  // off-screen arrow toward the ball when the camera lags
  if (bx < 0 || bx > BW || by < 0 || by > BH) { const ax = clamp(bx, 6, BW - 6), ay = clamp(by, 6, BH - 6); disc(ax, ay, 3, K); }
}
function renderTitleScene() {
  g = b; const cm = camFor(CX, CY - 20);
  b.imageSmoothingEnabled = false; b.drawImage(pitchBG, cm.x, cm.y, VW, VH, 0, 0, BW, BH);
  PL.slice().sort((a, c) => a.y - c.y).forEach(p => { const was = p.anim; p.anim = blink / 20; p.vx = 10; drawPlayer(p, cm.x, cm.y, false); p.vx = 0; p.anim = was; });
  const bx = (CX - cm.x) * 2, by = (CY - cm.y) * 2; ell(bx, by + 2, 4, 1, D); disc(bx, by - 2, 4, K); disc(bx, by - 2, 3, L);
}
function drawKeeper(px, py, pose, team) {
  const map = kitMap(team, true); map.l = L;
  if (pose === 'stand') { spr(KEEPER, px - 16, py - 34, 2, map); return; }
  const dir = pose === 'left' ? -1 : pose === 'right' ? 1 : 0;
  if (dir === 0) { spr(KEEPER, px - 16, py - 44, 2, map); return; }
  ell(px, py + 2, 18, 2, D);
  const bx0 = px - 14, by0 = py - 20;
  orect(bx0, by0, 28, 12, map.s); R(bx0 + 2, by0 + 8, 24, 2, T);
  orect(px - dir * 20 - 6, by0 + 2, 12, 9, map.h);
  orect(px - dir * 30 - 4, by0 + 3, 8, 6, map.o);
  disc(px + dir * 18, by0 + 4, 5, K); disc(px + dir * 18, by0 + 4, 4, M);
  limb(px + dir * 12, by0 + 2, px + dir * 30, by0 - 6, map.s, 3);
  orect(px + dir * 30 - 4, by0 - 10, 8, 8, L);
}
function renderPens() {
  g = b; const pn = G.pens;
  b.drawImage(penBG, 0, 0);
  if (G.cel > 0) { /* crowd stays static in shootout */ }
  const keeperTeam = pn.turn === 0 ? 1 : 0;
  // keeper
  let kx = CX, kpose = 'stand';
  if (pn.dive && (pn.phase === 'fly' || pn.phase === 'res')) {
    const k = pn.phase === 'res' ? 1 : Math.min(1, pn.t / 380);
    kpose = pn.dive.c === 0 ? 'left' : pn.dive.c === 2 ? 'right' : (pn.dive.r ? 'up' : 'stand');
    kx = lerp(CX, ZX[pn.dive.c], k);
  }
  drawKeeper(kx, 206, kpose, keeperTeam);
  // aim cursor
  if (pn.phase === 'aim' && pn.turn === 0) {
    const cx = ZX[pn.zone.c], cy = ZY[pn.zone.r], on = Math.floor(blink / 220) % 2 === 0, s = 14;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => { Ln(cx + sx * s, cy + sy * s, cx + sx * (s - 5), cy + sy * s, K, 2); Ln(cx + sx * s, cy + sy * s, cx + sx * s, cy + sy * (s - 5), K, 2); });
    if (on) disc(cx, cy, 1, K);
  }
  // ball
  let bx = CX, by = 300, br = 5;
  if (pn.phase === 'fly' || pn.phase === 'res') {
    const k = pn.phase === 'res' ? 1 : Math.min(1, pn.t / 520);
    let tx = ZX[pn.kz.c], ty = ZY[pn.kz.r];
    if (pn.phase === 'res' && pn.missed) { tx = pn.kz.r ? tx : (pn.kz.c === 0 ? 20 : pn.kz.c === 2 ? 190 : tx); ty = pn.kz.r ? 70 : ty; }
    if (pn.phase === 'res' && pn.saved) { tx = kx + (pn.kz.c - 1) * 20; ty = 220; }
    bx = lerp(CX, tx, k); by = lerp(300, ty, k) - Math.sin(Math.PI * k) * 18; br = Math.round(lerp(5, 3, k));
    ell(lerp(CX, tx, k), lerp(304, Math.max(ty + 10, 206), k), br, 1, D);
  } else ell(CX, 304, 5, 1, D);
  disc(bx, by, br + 1, K); disc(bx, by, br, L); if (br >= 3) { R(bx - 1, by - 1, 2, 2, K); P(bx + 2, by + 1, K); P(bx - 2, by + 2, K); }
  // kicker
  const kickerTeam = pn.turn === 0 ? 0 : 1;
  const run = pn.phase === 'run' ? Math.min(1, pn.t / 650) : (pn.phase === 'aim' ? 0 : 1);
  const kxk = Math.round(lerp(64, 84, run)), kyk = Math.round(lerp(342, 330, run));
  spr(KICKER, kxk - 14, kyk - 40, 2, kitMap(kickerTeam, false));
}
function radar() {
  const rx = 410, ry = 785, rw = 34, rh = 68;
  box(rx, ry, rw, rh, T, K, 2);
  const mx = v => rx + 2 + (v - X0) / (X1 - X0) * (rw - 4), my = v => ry + 2 + (v - Y0) / (Y1 - Y0) * (rh - 4);
  PL.forEach(p => { x.fillStyle = p.team ? D : K; x.fillRect(Math.round(mx(p.x)) - 1, Math.round(my(p.y)) - 1, 3, 3); });
  const pt = passTarget(); if (pt) { x.strokeStyle = K; x.lineWidth = 1; x.strokeRect(Math.round(mx(pt.x)) - 3.5, Math.round(my(pt.y)) - 3.5, 7, 7); }
  if (Math.floor(blink / 200) % 2) { x.fillStyle = L; x.fillRect(Math.round(mx(ball.x)) - 2, Math.round(my(ball.y)) - 2, 4, 4); }
  const cm = camFor(G.camX, G.cam); x.strokeStyle = D; x.lineWidth = 1; x.strokeRect(mx(Math.max(X0, cm.x)), my(Math.max(Y0, cm.y)), (Math.min(X1, cm.x + VW) - Math.max(X0, cm.x)) / (X1 - X0) * (rw - 4), VH / (Y1 - Y0) * (rh - 4));
}

/* ---------- screens ---------- */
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
  const tri = (px, py, ang, on) => { x.save(); x.translate(px, py); x.rotate(ang); x.fillStyle = on ? L : T; x.beginPath(); x.moveTo(0, -7); x.lineTo(7, 5); x.lineTo(-7, 5); x.closePath(); x.fill(); x.restore(); };
  tri(cx, cy - s / 2 + a / 2, 0, held.y < 0); tri(cx, cy + s / 2 - a / 2, Math.PI, held.y > 0); tri(cx - s / 2 + a / 2, cy, -Math.PI / 2, held.x < 0); tri(cx + s / 2 - a / 2, cy, Math.PI / 2, held.x > 0);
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
  box(60, y, 360, 112, L, K, 3);
  [[G.you, G.score[0]], [G.opp, G.score[1]]].forEach(([tm, sc], i) => {
    const ry = y + 16 + i * 46; flag(tm, 76, ry, 36, 24); txt(TEAMS[tm].code, 126, ry + 13, 14, K, 'left'); txt(String(sc), 400, ry + 13, 16, K, 'right');
  });
  x.fillStyle = D; x.fillRect(72, y + 55, 336, 2);
}
function drawBracket(y0) {
  const s = G.slots, r = G.round, qf = G.qf;
  const sfTeams = [r >= 1 ? G.you : null, r >= 1 ? qf[0].w : null, r >= 1 ? qf[1].w : null, r >= 1 ? qf[2].w : null];
  const fTeams = [r >= 2 ? G.you : null, r >= 2 ? G.sf.w : null];
  const cols = [{ x: 40, n: 8, w: 84, list: s }, { x: 168, n: 4, w: 84, list: sfTeams }, { x: 296, n: 2, w: 84, list: fTeams }];
  const span = 8 * 46, pos = (c, i) => y0 + (i + .5) * span / cols[c].n;
  cols.forEach((c, ci) => c.list.forEach((tm, i) => {
    const cy = pos(ci, i), mine = tm === G.you;
    const lost = tm !== null && ((ci === 0 && r >= 1 && !sfTeams.includes(tm)) || (ci === 1 && r >= 2 && !fTeams.includes(tm)));
    box(c.x, cy - 15, c.w, 30, mine ? K : L, K, 2);
    if (tm === null) txt('?', c.x + c.w / 2, cy + 1, 11, D);
    else { flag(tm, c.x + 5, cy - 8, 22, 16); txt(TEAMS[tm].code, c.x + 56, cy + 1, 10, mine ? L : lost ? M : K); if (lost) { x.fillStyle = D; x.fillRect(c.x + 36, cy, 38, 2); } }
    if (ci < 2 && i % 2 === 0) {
      const y1 = cy, y2 = pos(ci, i + 1), xm = c.x + c.w + 22, ny = pos(ci + 1, i / 2);
      x.strokeStyle = K; x.lineWidth = 2; x.beginPath(); x.moveTo(c.x + c.w, y1); x.lineTo(xm, y1); x.lineTo(xm, y2); x.lineTo(c.x + c.w, y2); x.moveTo(xm, ny); x.lineTo(cols[ci + 1].x, ny); x.stroke();
    }
  }));
  const fy1 = pos(2, 0), fy2 = pos(2, 1), xm = 398, my = (fy1 + fy2) / 2;
  x.strokeStyle = K; x.lineWidth = 2; x.beginPath(); x.moveTo(380, fy1); x.lineTo(xm, fy1); x.lineTo(xm, fy2); x.lineTo(380, fy2); x.moveTo(xm, my); x.lineTo(412, my); x.stroke();
  bigSprite(TROPHY, 412, my - 16, 2);
  [['QF', 82], ['SF', 210], ['FINAL', 338]].forEach(([l, cx]) => txt(l, cx, y0 - 14, 9, D));
}
function drawPanel() {
  const p = G.panel, rects = panelRects();
  drawTop('');
  if (p.kind === 'title') {
    // The same menu as every other game: name, a small framed preview, one line, then the buttons.
    const top = menuTop(p.opts.length);
    txt('RETRO KICK', 240, top + 15, 20, K);
    renderTitleScene();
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
      [[G.you, 120], [G.opp, 360]].forEach(([i, cx]) => {
        const t = TEAMS[i]; flag(i, cx - 40, y, 80, 54); txt(t.code, cx, y + 76, 14);
        txt('ATK', cx - 52, y + 104, 8, D, 'left'); pips(t.atk, cx - 18, y + 100, K);
        txt('DEF', cx - 52, y + 122, 8, D, 'left'); pips(t.def, cx - 18, y + 118, K);
      });
      txt('VS', 243, y + 30, 20, D); txt('VS', 240, y + 27, 20, K);
      y += 170;
    } else if (p.kind === 'trophy') {
      const ty = y + 10;
      for (let i = 0; i < 30; i++) { const cx = (i * 53 + blink / 8 * (i % 3 + 1)) % 400 + 40, cy = (i * 37 + blink / 5) % 230 + ty - 20; x.fillStyle = i % 3 ? K : D; x.fillRect(cx, cy, 6, 6); }
      bigSprite(TROPHY, 240 - 8 * 11, ty, 11); x.fillStyle = L; x.fillRect(240 - 8 * 11 + 5 * 11, ty + 22, 11, 22);
      y += 200;
    } else if (p.kind === 'card') { scoreCard(y); y += 150; }
    else if (p.kind === 'bracket') drawBracket(y + 24);
    if (p.kind !== 'bracket') p.lines.forEach((l, i) => txt(l, 240, y + i * 34, 12, i === 0 ? K : D));
  }
  p.opts.forEach((o, i) => {
    const r = rects[i], on = i === p.sel;
    if (o.team !== undefined) {
      const t = TEAMS[o.team];
      button(r, on, '', c => {
        flag(o.team, r.x + 30, r.y + 12, 36, 24); txt(t.name, r.x + 78, r.y + 25, 11, c, 'left');
        txt('ATK', r.x + 262, r.y + 16, 7, c, 'left'); pips(t.atk, r.x + 290, r.y + 12, c);
        txt('DEF', r.x + 262, r.y + 34, 7, c, 'left'); pips(t.def, r.x + 290, r.y + 30, c);
      });
    } else if (o.right) button(r, on, '', c => { txt(o.label, r.x + 34, r.y + r.h / 2 + 1, 13, c, 'left'); txt(o.right(), r.x + r.w - 20, r.y + r.h / 2 + 1, 13, c, 'right'); });
    else button(r, on, o.label);
  });
  drawControls(p.opts.length ? 'OK' : '', p.back ? 'BACK' : '', p.opts.length ? 'ARROWS MOVE' : '');
}
function drawHelp() {
  titleBlock('HOW TO PLAY');
  const sec = (t, yy) => { txt(t, 60, yy, 12, K, 'left'); x.fillStyle = D; x.fillRect(60, yy + 12, 360, 2); };
  const rows = (list, y0, kw) => list.forEach(([k, v], i) => { const yy = y0 + i * 28; box(60, yy - 11, kw, 22, L, K, 2); txt(k, 60 + kw / 2, yy + 1, 8); txt(v, 76 + kw, yy + 1, 10, D, 'left'); });
  sec('ON THE BALL', 176); rows([['ARROWS', 'RUN WITH THE BALL'], ['A', 'PASS THE WAY YOU FACE'], ['B', 'SHOOT'], ['B + LEFT', 'AIM AT THE LEFT POST']], 206, 84);
  sec('DEFENDING', 340); rows([['A', 'TACKLE'], ['B', 'SWITCH PLAYER']], 370, 84);
  txt('THE ARROW SHOWS YOUR PLAYER', 240, 436, 10); txt('YOUR NEAREST TEAM-MATE HELPS DEFEND', 240, 454, 9, D);
  sec('PENALTIES', 480); rows([['ARROWS', 'AIM, A TO SHOOT'], ['ARROWS', 'DIVE AS THE KICKER RUNS IN']], 510, 84);
  button({ x: 60, y: 720, w: 360, h: 50 }, true, 'CLOSE');
  drawControls('OK', 'BACK', '');
}
function scoreStrip(clock) {
  drawTop(clock);
  box(PFX - 3, 58, BW * 2 + 6, 26, L, K, 3);   // same width and border as the field frame
  flag(G.you, 38, 63, 24, 16); txt(TEAMS[G.you].code, 70, 72, 12, K, 'left');
  flag(G.opp, 418, 63, 24, 16); txt(TEAMS[G.opp].code, 410, 72, 12, K, 'right');
  txt(`${G.score[0]} - ${G.score[1]}`, 240, 72, 14);
}
function drawPlay() {
  scoreStrip(`${Math.floor(G.min)}'`);
  renderMatch();
  x.imageSmoothingEnabled = false; x.drawImage(BUF, PFX, PFY, BW * 2, BH * 2); x.imageSmoothingEnabled = true;
  box(PFX - 3, PFY - 3, BW * 2 + 6, BH * 2 + 6, null, K, 3);
  box(PFX - 3, 782, BW * 2 + 6, 74, L, K, 3);   // same width and border as the field frame
  radar();
  const mine = ball.owner >= 0 && PL[ball.owner].team === 0;
  if (G.bannerT > 0 && G.banner) { txtS(G.banner, 222, 806, G.banner.length > 9 ? 14 : 18); if (G.sub) txt(G.sub, 222, 838, 10, D); }
  else { txt(mine ? 'YOUR BALL' : ball.owner >= 0 ? 'DEFEND' : 'LOOSE BALL', 222, 806, 12); txt(`SHOTS ${G.shots[0]} - ${G.shots[1]}`, 222, 838, 10, D); }
  let aL = 'TACKLE', bL = 'SWITCH', hint = 'ARROWS RUN';
  if (mine) { aL = 'PASS'; bL = 'SHOOT'; hint = 'HOLD LEFT/RIGHT TO AIM'; }
  drawControls(aL, bL, hint);
}
function drawPensScreen() {
  scoreStrip('PENALTIES');
  renderPens();
  x.imageSmoothingEnabled = false; x.drawImage(BUF, PFX, PFY, BW * 2, BH * 2); x.imageSmoothingEnabled = true;
  box(PFX - 3, PFY - 3, BW * 2 + 6, BH * 2 + 6, null, K, 3);
  box(PFX - 3, 782, BW * 2 + 6, 74, L, K, 3);   // same width and border as the field frame
  const pn = G.pens;
  [[0, G.you, 800], [1, G.opp, 836]].forEach(([t, tm, yy]) => {
    txt(TEAMS[tm].code, 44, yy, 10, K, 'left');
    const list = pn.kicks[t], start = Math.max(0, Math.max(pn.kicks[0].length, pn.kicks[1].length) - 5);
    for (let i = 0; i < 5; i++) {
      const v = list[start + i], cx = 112 + i * 24;
      x.beginPath(); x.arc(cx, yy, 9, 0, 7);
      if (v === 1) { x.fillStyle = K; x.fill(); } else { x.fillStyle = v === 0 ? T : L; x.fill(); x.strokeStyle = v === undefined ? M : K; x.lineWidth = 2; x.stroke(); if (v === 0) { x.strokeStyle = K; x.beginPath(); x.moveTo(cx - 4, yy - 4); x.lineTo(cx + 4, yy + 4); x.moveTo(cx + 4, yy - 4); x.lineTo(cx - 4, yy + 4); x.stroke(); } }
    }
  });
  if (G.bannerT > 0 && G.banner) { txtS(G.banner, 340, 806, 14); if (G.sub) txt(G.sub, 340, 838, 8, D); }
  else txt(pn.turn === 0 ? 'YOUR KICK' : 'YOU IN GOAL', 340, 818, 10);
  let aL = '', bL = '', hint = '';
  if (pn.turn === 0 && pn.phase === 'aim') { aL = 'SHOOT'; hint = 'ARROWS AIM'; }
  else if (pn.turn === 1 && pn.phase === 'run') { aL = 'STAY'; hint = 'DIVE LEFT/RIGHT, UP = HIGH'; }
  drawControls(aL, bL, hint);
}
function render() {
  x.setTransform(SC, 0, 0, SC, 0, 0);
  x.fillStyle = L; x.fillRect(0, 0, GW, GH);
  if (G.help) drawHelp(); else if (G.scr === 'play') drawPlay(); else if (G.scr === 'pens') drawPensScreen(); else drawPanel();
}

/* ---------- input ---------- */
let holdT = null, holdI = null, dpadDown = false;
function menuDir(dx, dy) {
  unlock();
  if (G.help) return;
  if (G.scr === 'panel') { const n = G.panel.opts.length; if (n && dy) { G.panel.sel = (G.panel.sel + dy + n) % n; tone(600, .02); } return; }
  if (G.scr === 'pens' && !G.paused) {
    const pn = G.pens;
    if (pn.turn === 0 && pn.phase === 'aim') { pn.zone.c = clamp(pn.zone.c + dx, 0, 2); pn.zone.r = clamp(pn.zone.r - dy, 0, 1); tone(660, .02); }
    else if (pn.turn === 1 && !pn.dive && pn.phase === 'run') { pn.dive = dx < 0 ? { c: 0, r: 0 } : dx > 0 ? { c: 2, r: 0 } : { c: 1, r: dy < 0 ? 1 : 0 }; tone(500, .03); }
    // A second press of UP during the dive makes it a high dive.
    else if (pn.turn === 1 && pn.dive && dy < 0 && pn.phase === 'run') { pn.dive.r = 1; tone(560, .03); }
  }
}
function btn(id) {
  unlock();
  if (G.help) { G.help = false; tone(600, .03); return; }
  if (G.scr === 'panel') { const p = G.panel; if (id === 'A' && p.fromPlay && blink - p.at < 500) return; if (id === 'A' && p.opts.length) { tone(880, .04); p.opts[p.sel].fn(); } else if (id === 'B' && p.back) p.back(); return; }
  if (G.scr === 'pens') {
    const pn = G.pens;
    if (id === 'A' && pn.turn === 0 && pn.phase === 'aim') pensShoot();
    else if (id === 'A' && pn.turn === 1 && !pn.dive && pn.phase === 'run') pn.dive = { c: 1, r: 0 };
    return;
  }
  if (G.scr === 'play' && G.pause <= 0) { if (id === 'A') userA(); else userB(); }
}
function dpadVec(gx, gy) { const dx = gx - DPAD.x, dy = gy - DPAD.y; if (hyp(dx, dy) < 10) return null; const a = Math.atan2(dy, dx), oct = Math.round(a / (Math.PI / 4)); const v = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][(oct + 8) % 8]; return v; }
function inDpad(gx, gy) { return Math.abs(gx - DPAD.x) <= DPAD.size / 2 + 14 && Math.abs(gy - DPAD.y) <= DPAD.size / 2 + 14; }
function stopHold() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; }
function pointerDown(gx, gy, id) {
  if (G.help) { unlock(); G.help = false; return; }
  pressFx = { t: 160 };
  if (inDpad(gx, gy)) {
    const v = dpadVec(gx, gy); if (!v) return;
    dpadDown = id; held.x = v[0]; held.y = v[1];
    const md = Math.abs(v[0]) >= Math.abs(v[1]) && v[0] ? [v[0], 0] : [0, v[1]];
    menuDir(...md); stopHold(); holdT = setTimeout(() => { holdI = setInterval(() => { if (G.scr === 'panel') menuDir(...md); }, 150); }, 320);
    return;
  }
  if (hyp(gx - BTN_A.x, gy - BTN_A.y) <= 44) { pressFx.btn = 'A'; return btn('A'); }
  if (hyp(gx - BTN_B.x, gy - BTN_B.y) <= 44) { pressFx.btn = 'B'; return btn('B'); }
  if (G.scr === 'panel') {
    const rects = panelRects();
    for (let i = 0; i < rects.length; i++) { const r = rects[i]; if (gx >= r.x && gx <= r.x + r.w && gy >= r.y && gy <= r.y + r.h) { G.panel.sel = i; btn('A'); break; } }
  }
}
function pointerMove(gx, gy, id) { if (dpadDown === false || id !== dpadDown) return; const v = dpadVec(gx, gy); if (v) { held.x = v[0]; held.y = v[1]; } }
function pointerUp(id) { if (id === dpadDown) { dpadDown = false; held.x = 0; held.y = 0; } stopHold(); }
const keys = {};
function keyHeld() { held.x = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0); held.y = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0); }
function keyDown(key, repeat) {
  const map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  if (map[key]) { keys[key] = true; keyHeld(); if (!repeat || G.scr === 'panel') menuDir(...map[key]); return true; }
  if (repeat) return false;
  const k = key.toLowerCase();
  if (k === 'z' || k === 'j' || k === ' ' || k === 'enter') { pressFx = { t: 140, btn: 'A' }; btn('A'); return true; }
  if (k === 'x' || k === 'k') { pressFx = { t: 140, btn: 'B' }; btn('B'); return true; }
  return false;
}
function keyUp(key) { if (key in keys) { keys[key] = false; keyHeld(); } }
function update(dt) {
  blink += dt;
  if (G.paused || G.help) return;
  if (G.scr === 'play') matchUpdate(dt);
  else if (G.scr === 'pens') pensUpdate(dt);
}

return {
  start: mainMenu,
  update(dt) { if (pressFx) { pressFx.t -= dt; if (pressFx.t <= 0) pressFx = null; } update(dt); },
  render,
  pointerDown,
  pointerMove,
  pointerUp,
  keyDown,
  keyUp,
  // Drop every held direction: a finger or key lifted while the app's pause
  // or help card is open never reaches the engine.
  releaseAll() { dpadDown = false; held.x = 0; held.y = 0; for (const k in keys) keys[k] = false; stopHold(); },
  showHelp() { G.help = true; },
  back() {
    if (G.help) { G.help = false; return true; }
    if (G.scr === 'panel' && G.panel.back) { G.panel.back(); return true; }
    return false;
  },
  stop() { stopHold(); try { if (AC) AC.close().catch(() => {}); } catch (e) {} AC = null; },
};
}
