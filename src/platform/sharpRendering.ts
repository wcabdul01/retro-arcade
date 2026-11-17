import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT } from "../config/AppConfig";

/**
 * The game is laid out in 480x1040 "game units", but a phone shows it about
 * 2-3 times larger, so a 480x1040 canvas looked soft once the browser
 * stretched it. The canvas is now RENDER_SCALE times larger, and every
 * scene's camera zooms by the same amount, so all the layout code keeps
 * working in game units while shapes and text are drawn at phone sharpness.
 */
export const RENDER_SCALE = 2;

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

/** Text is drawn into its own texture; draw it at the same higher scale. */
function sharpenText(): void {
  const factory = Phaser.GameObjects.GameObjectFactory.prototype as unknown as {
    text: (...args: unknown[]) => Phaser.GameObjects.Text;
  };
  const original = factory.text;
  factory.text = function (this: Phaser.GameObjects.GameObjectFactory, ...args: unknown[]) {
    return original.apply(this, args).setResolution(RENDER_SCALE);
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
