import type Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, CONTENT_MARGIN } from "../config/AppConfig";

/**
 * Fits the 480x1040 game canvas INSIDE the real screen ("contain"), centred,
 * so nothing is ever cropped on any screen shape: 16:9 phones, very tall flip
 * phones, foldables and tablets all show the whole layout. Spare space
 * around the canvas shows the page background (index.html), which has the
 * same LCD colour and grid, so it reads as more screen, not as a frame.
 *
 * Camera cut-outs / notches: every scene keeps its content CONTENT_MARGIN
 * game units clear of the canvas edges, so the canvas itself may sit under a
 * cut-out as long as that content rectangle stays inside the safe area. The
 * fit therefore also requires the content rectangle to fit the safe area,
 * and nudges the canvas when a cut-out would otherwise touch content.
 */

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let probe: HTMLDivElement | null = null;

/** Safe-area insets in CSS px, read from env(safe-area-inset-*). */
function safeInsets(): Insets {
  if (!probe) {
    probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
      "padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);" +
      "padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px);";
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const px = (v: string): number => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return {
    top: px(cs.paddingTop),
    right: px(cs.paddingRight),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
  };
}

export interface CanvasFit {
  scale: number;
  left: number;
  top: number;
}

/** Pure fit maths, exported for tests. All inputs and outputs are CSS px. */
export function computeFit(screenW: number, screenH: number, insets: Insets): CanvasFit {
  const safeW = Math.max(1, screenW - insets.left - insets.right);
  const safeH = Math.max(1, screenH - insets.top - insets.bottom);
  const contentW = GAME_WIDTH - CONTENT_MARGIN * 2;
  const contentH = GAME_HEIGHT - CONTENT_MARGIN * 2;

  const scale = Math.min(screenW / GAME_WIDTH, screenH / GAME_HEIGHT, safeW / contentW, safeH / contentH);
  const displayW = GAME_WIDTH * scale;
  const displayH = GAME_HEIGHT * scale;
  const margin = CONTENT_MARGIN * scale;

  // Centre on the screen, then move just enough that the content rectangle
  // (canvas minus its own margin) lies inside the safe area.
  const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const left = clamp((screenW - displayW) / 2, insets.left - margin, screenW - insets.right - displayW + margin);
  const top = clamp((screenH - displayH) / 2, insets.top - margin, screenH - insets.bottom - displayH + margin);
  return { scale, left, top };
}

let current: CanvasFit = { scale: 1, left: 0, top: 0 };

/**
 * Game-unit y of the line `cssPxFromBottom` CSS px above the bottom of the
 * real screen. Used to keep buttons clear of the banner ad, which the
 * native side draws over the bottom of the screen.
 */
export function gameYAboveScreenBottom(cssPxFromBottom: number): number {
  return (window.innerHeight - cssPxFromBottom - current.top) / current.scale;
}

// Must match LcdOverlayScene: a 1-unit line every 4 game units, black at 5%.
const LCD_CELL = 4;
const LCD_LINE = "rgba(0, 0, 0, 0.05)";

/**
 * Any screen space around the canvas (taller or wider screens, the strip
 * beside a camera cut-out) shows the canvas's parent. It gets the same LCD
 * grid as the canvas, at the same scale and starting from the canvas's own
 * corner, so the texture runs unbroken from edge to edge of the screen.
 */
function paintSurroundTexture(canvas: HTMLCanvasElement, left: number, top: number, width: number, height: number): void {
  const root = canvas.parentElement;
  if (!root) return;
  // Use the canvas's real (rounded) size, so the grid outside lines up with
  // the grid inside at every edge, not only at the top-left corner.
  const cellX = (LCD_CELL * width) / GAME_WIDTH;
  const cellY = (LCD_CELL * height) / GAME_HEIGHT;
  const lineX = width / GAME_WIDTH;
  const lineY = height / GAME_HEIGHT;
  root.style.backgroundColor = "#abb18c";
  root.style.backgroundImage =
    `linear-gradient(to right, ${LCD_LINE} 0, ${LCD_LINE} ${lineX}px, transparent ${lineX}px),` +
    `linear-gradient(to bottom, ${LCD_LINE} 0, ${LCD_LINE} ${lineY}px, transparent ${lineY}px)`;
  root.style.backgroundSize = `${cellX}px ${cellX}px, ${cellY}px ${cellY}px`;
  root.style.backgroundPosition = `${left}px ${top}px`;
  root.style.backgroundRepeat = "repeat";
}

// Cards that dim the whole game behind them, and how dark (alpha of #16170f).
const DIM_SCENES: Record<string, number> = { Pause: 0.55, HowToPlay: 0.55, RemoveAds: 0.95, Update: 0.55, RateShare: 0.6 };

// Dim drawn inside a canvas game itself (its help, second-chance and result cards).
let canvasDim = 0;
export function setCanvasDim(alpha: number): void {
  canvasDim = alpha;
}

/** The space around the canvas dims together with Pause, help and the No
 * Ads offer, so no light frame shows round a darkened game. */
function syncSurroundDim(game: Phaser.Game, root: HTMLElement): void {
  let alpha = 0;
  for (const [key, a] of Object.entries(DIM_SCENES)) {
    if (game.scene.isActive(key)) alpha = Math.max(alpha, a);
  }
  // Settings opened from Pause covers the dimmed game with a light page, so
  // the surround must be light too (else a dark strip shows at the cut-out).
  if (game.scene.isActive("Settings")) alpha = 0;
  else alpha = Math.max(alpha, canvasDim);
  // The No Ads offer opens on top of everything, Settings included.
  if (game.scene.isActive("RemoveAds")) alpha = DIM_SCENES.RemoveAds;
  const shadow = alpha ? `inset 0 0 0 100vmax rgba(22, 23, 15, ${alpha})` : "";
  if (root.style.boxShadow !== shadow) root.style.boxShadow = shadow;
}

export function applyResponsiveScale(game: Phaser.Game): void {
  // "poststep" = Phaser.Core.Events.POST_STEP (a string, so this module
  // does not load Phaser itself and stays testable).
  game.events.on("poststep", () => {
    const root = game.canvas?.parentElement;
    if (root) syncSurroundDim(game, root);
  });
  const layout = (): void => {
    const canvas = game.canvas;
    if (!canvas) return;

    current = computeFit(window.innerWidth, window.innerHeight, safeInsets());

    canvas.style.position = "fixed";
    const width = Math.round(GAME_WIDTH * current.scale);
    const height = Math.round(GAME_HEIGHT * current.scale);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const left = Math.round(current.left);
    const top = Math.round(current.top);
    canvas.style.left = `${left}px`;
    canvas.style.top = `${top}px`;
    paintSurroundTexture(canvas, left, top, width, height);
  };

  layout();
  window.addEventListener("resize", layout);
  window.addEventListener("orientationchange", layout);
  // Safe-area insets can settle a moment after launch without a resize event.
  window.setTimeout(layout, 400);
  window.setTimeout(layout, 1500);
}
