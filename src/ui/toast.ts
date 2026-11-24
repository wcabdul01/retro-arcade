import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";

/**
 * A short message in a boxed card in the middle of the screen, gone after
 * `ms`. Used where a small button has no room for text, e.g. "NO AD RIGHT
 * NOW" after a hint/undo "AD" button found no video, so the tap never looks
 * like it did nothing.
 */
export function showToast(scene: Phaser.Scene, message: string, ms = 1600): void {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const text = scene.add
    .text(cx, cy, message, { fontFamily: FONT_FAMILY, fontSize: "12px", color: "#abb18c", align: "center" })
    .setOrigin(0.5)
    .setDepth(1001);
  const box = scene.add
    .rectangle(cx, cy, Math.min(GAME_WIDTH - 40, text.width + 48), text.height + 32, GB.DARKEST)
    .setStrokeStyle(3, GB.DARK)
    .setDepth(1000);
  scene.time.delayedCall(ms, () => {
    text.destroy();
    box.destroy();
  });
}
