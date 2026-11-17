import Phaser from "phaser";
import { GB, GAME_WIDTH, CONTENT_MARGIN } from "../config/AppConfig";
import { sfx } from "../systems/SoundManager";

const SIZE = 32;
export const PAUSE_BUTTON_X = GAME_WIDTH - CONTENT_MARGIN - SIZE / 2;
export const PAUSE_BUTTON_Y = CONTENT_MARGIN + SIZE / 2;

export interface PauseButtonOptions {
  uiSceneKey?: string;
}

/** Pauses `scene` and shows the pause menu, if it is running and has a
 * pause button. Also used by the Android back button and when the app goes
 * to the background. Returns true when the pause menu was opened. */
export function openPause(scene: Phaser.Scene): boolean {
  if (!scene.data.get("pausable") || !scene.scene.isActive()) return false;
  const options = scene.data.get("pauseOptions") as PauseButtonOptions | undefined;
  scene.scene.pause();
  scene.scene.launch("Pause", { returnSceneKey: scene.scene.key, uiSceneKey: options?.uiSceneKey });
  return true;
}

export function createPauseButton(scene: Phaser.Scene, options?: PauseButtonOptions): void {
  scene.data.set("pausable", true);
  scene.data.set("pauseOptions", options);
  const bg = scene.add
    .rectangle(PAUSE_BUTTON_X, PAUSE_BUTTON_Y, SIZE, SIZE, GB.DARK)
    .setStrokeStyle(3, GB.DARKEST)
    // Touch area is larger than the drawn button (52 x 72 game units).
    .setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-4, -20, SIZE + 20, SIZE + 40),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    })
    .setDepth(900);

  const barWidth = 5;
  const barHeight = 16;
  const barGap = 6;
  scene.add
    .rectangle(PAUSE_BUTTON_X - barGap / 2 - barWidth / 2, PAUSE_BUTTON_Y, barWidth, barHeight, GB.LIGHTEST)
    .setDepth(901);
  scene.add
    .rectangle(PAUSE_BUTTON_X + barGap / 2 + barWidth / 2, PAUSE_BUTTON_Y, barWidth, barHeight, GB.LIGHTEST)
    .setDepth(901);

  bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
  bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
  bg.on("pointerdown", () => {
    sfx.select();
    openPause(scene);
  });
}
