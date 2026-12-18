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
 * beside a camera cut-out, and on iPhone the status bar strip with the time)
 * shows the page itself. The page background gets the same LCD grid as the
 * canvas, at the same scale and starting from the canvas's own corner, so the
 * texture runs unbroken from edge to edge of the screen. It is painted on
 * <html>, whose background covers everything the web view draws, including
 * the strip under the iPhone status bar that #game-root does not reach.
 */
let surroundGrid = { image: "", size: "", position: "" };
let surroundDim = 0;

function paintSurroundTexture(left: number, top: number, width: number, height: number): void {
  // Use the canvas's real (rounded) size, so the grid outside lines up with
  // the grid inside at every edge, not only at the top-left corner.
  const cellX = (LCD_CELL * width) / GAME_WIDTH;
  const cellY = (LCD_CELL * height) / GAME_HEIGHT;
  const lineX = width / GAME_WIDTH;
  const lineY = height / GAME_HEIGHT;
  surroundGrid = {
    image:
      `linear-gradient(to right, ${LCD_LINE} 0, ${LCD_LINE} ${lineX}px, transparent ${lineX}px),` +
      `linear-gradient(to bottom, ${LCD_LINE} 0, ${LCD_LINE} ${lineY}px, transparent ${lineY}px)`,
    size: `${cellX}px ${cellX}px, ${cellY}px ${cellY}px`,
    position: `${left}px ${top}px, ${left}px ${top}px`,
  };
  applySurround();
}

/** Writes the grid, plus the pop-up dim laid over it, onto the page background. */
function applySurround(): void {
  const page = document.documentElement.style;
  const dim =
    surroundDim < 0.01 ? "" : `linear-gradient(rgba(22, 23, 15, ${surroundDim.toFixed(3)}), rgba(22, 23, 15, ${surroundDim.toFixed(3)})),`;
  page.backgroundColor = "#abb18c";
  page.backgroundImage = dim + surroundGrid.image;
  page.backgroundSize = (dim ? "100% 100%, " : "") + surroundGrid.size;
  page.backgroundPosition = (dim ? "0 0, " : "") + surroundGrid.position;
  page.backgroundRepeat = "repeat";
  // Lined up with the screen, like the fixed-position canvas.
  page.backgroundAttachment = "fixed";
}

// Dim drawn inside a canvas game itself (its help, second-chance and result cards).
let canvasDim = 0;
export function setCanvasDim(alpha: number): void {
  canvasDim = alpha;
}

const BASE_RGB = [0xab, 0xb1, 0x8c];
const DIM_RGB = [0x16, 0x17, 0x0f];
const mix = (under: number[], over: number[], alpha: number): number[] =>
  under.map((u, i) => Math.round(u * (1 - alpha) + over[i] * alpha));

/**
 * The screen space around the canvas (the strip beside a camera cut-out, the
 * bars on taller or wider screens) takes the colour of whatever covers the
 * whole game right now. Every pop-up draws a full-screen sheet behind its
 * card (dark for Pause, help, No Ads, the rating card; light for Settings
 * and Stats). This finds those sheets in the scenes that are showing, in
 * drawing order, and tints the surround the same way, so a pop-up always
 * covers the whole screen. No list of scene names to keep up to date.
 */
function syncSurroundDim(game: Phaser.Game): void {
  let rgb = BASE_RGB;
  for (const scene of game.scene.getScenes(true)) {
    const list = (scene.children?.list ?? []) as unknown as Array<{
      type?: string; width?: number; height?: number; fillColor?: number; fillAlpha?: number; alpha?: number; visible?: boolean;
    }>;
    for (let i = 0; i < list.length && i < 12; i++) {
      const o = list[i];
      if (o.type !== "Rectangle" || !o.visible) continue;
      if ((o.width ?? 0) < GAME_WIDTH || (o.height ?? 0) < GAME_HEIGHT) continue;
      const a = (o.fillAlpha ?? 0) * (o.alpha ?? 1);
      if (a <= 0) continue;
      const c = o.fillColor ?? 0;
      rgb = mix(rgb, [(c >> 16) & 255, (c >> 8) & 255, c & 255], a);
      break;
    }
  }
  if (canvasDim > 0) rgb = mix(rgb, DIM_RGB, canvasDim);
  // Every sheet is the darkest or the lightest LCD shade, so the result is the
  // base colour darkened by some amount. Laying that amount of dark over the
  // surround (a see-through dark layer over its grid) keeps its LCD grid
  // texture visible, as in the canvas.
  const alpha = Math.min(1, Math.max(0, (BASE_RGB[0] - rgb[0]) / (BASE_RGB[0] - DIM_RGB[0])));
  const rounded = alpha < 0.01 ? 0 : Math.round(alpha * 1000) / 1000;
  if (rounded !== surroundDim) {
    surroundDim = rounded;
    applySurround();
  }
}

export function applyResponsiveScale(game: Phaser.Game): void {
  // "poststep" = Phaser.Core.Events.POST_STEP (a string, so this module
  // does not load Phaser itself and stays testable).
  game.events.on("poststep", () => syncSurroundDim(game));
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
    paintSurroundTexture(left, top, width, height);
  };

  layout();
  window.addEventListener("resize", layout);
  window.addEventListener("orientationchange", layout);
  // Safe-area insets can settle a moment after launch without a resize event.
  window.setTimeout(layout, 400);
  window.setTimeout(layout, 1500);
}
