import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT } from "../config/AppConfig";
import { LOW_END_DEVICE } from "./deviceTier";

/**
 * The game is laid out in 480x1040 "game units", but a phone shows it about
 * 2-3 times larger, so a 480x1040 canvas looked soft once the browser
 * stretched it. The canvas is now RENDER_SCALE times larger, and every
 * scene's camera zooms by the same amount, so all the layout code keeps
 * working in game units while shapes and text are drawn at phone sharpness.
 *
 * Budget phones (deviceTier.ts) draw at 1.5x instead of 2x: 720x1560 is
 * about 56% of the pixels of 960x2080, which their GPUs could not keep up
 * with (1.6.x "Unresponsive GPU" ANRs). Their screens are 720p-1080p, so
 * the picture stays sharp.
 */
export const RENDER_SCALE = LOW_END_DEVICE ? 1.5 : 2;

/** A pointer position (canvas pixels) in game units. */
export function gameUnits(v: number): number {
  return v / RENDER_SCALE;
}

function zoomCamera(scene: Phaser.Scene): void {
  const cam = scene.cameras?.main;
  if (!cam) return;
  cam.setZoom(RENDER_SCALE);
  cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
}

/** Smallest text size anywhere in the app (game px). */
export const MIN_FONT_PX = 10;

/** Text is drawn into its own texture; draw it at the same higher scale.
 * Every text is also kept at MIN_FONT_PX or larger and shown in capitals,
 * so all 12 games read the same way. */
function sharpenText(): void {
  const proto = Phaser.GameObjects.Text.prototype as unknown as {
    setText: (value: string | string[]) => Phaser.GameObjects.Text;
  };
  const originalSetText = proto.setText;
  proto.setText = function (this: Phaser.GameObjects.Text, value: string | string[]) {
    const upper = Array.isArray(value) ? value.map((v) => String(v).toUpperCase()) : String(value ?? "").toUpperCase();
    return originalSetText.call(this, upper);
  };
  const factory = Phaser.GameObjects.GameObjectFactory.prototype as unknown as {
    text: (...args: unknown[]) => Phaser.GameObjects.Text;
  };
  const original = factory.text;
  factory.text = function (this: Phaser.GameObjects.GameObjectFactory, ...args: unknown[]) {
    const text = original.apply(this, args).setResolution(RENDER_SCALE);
    const size = parseFloat(String(text.style.fontSize));
    if (Number.isFinite(size) && size < MIN_FONT_PX) text.setFontSize(MIN_FONT_PX);
    return text;
  };
}

/** Call once, before the game is created. */
export function installSharpRendering(): void {
  sharpenText();
}

/** Call once with the created game. Before every frame is drawn, any
 * scene whose camera is not yet zoomed (a scene that has just
 * started or restarted) gets the zoom. */
export function attachSharpCameras(game: Phaser.Game): void {
  game.events.on(Phaser.Core.Events.PRE_STEP, () => {
    // All scenes, not only running ones: a scene that pauses itself as it
    // starts (to show its first-time help card) must be zoomed too.
    game.scene.scenes.forEach((scene) => {
      const cam = scene.cameras?.main;
      if (cam && cam.zoom !== RENDER_SCALE) zoomCamera(scene);
    });
  });
}
