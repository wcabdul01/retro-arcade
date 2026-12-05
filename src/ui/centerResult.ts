import Phaser from "phaser";
import { GAME_HEIGHT } from "../config/AppConfig";

/**
 * Moves everything a result screen has drawn so the block sits in the middle
 * of the screen. The older result screens were laid out from the top down and
 * left the lower part of the screen empty. Call it last in create().
 */
export function centerResult(scene: Phaser.Scene): void {
  let top = Infinity;
  let bottom = -Infinity;
  const items = scene.children.list as Array<Phaser.GameObjects.GameObject & { y?: number; getBounds?: () => Phaser.Geom.Rectangle }>;
  for (const o of items) {
    if (typeof o.getBounds !== "function") continue;
    const b = o.getBounds();
    if (b.height <= 0) continue;
    top = Math.min(top, b.top);
    bottom = Math.max(bottom, b.bottom);
  }
  if (!Number.isFinite(top)) return;
  const dy = Math.round(GAME_HEIGHT / 2 - (top + bottom) / 2);
  if (Math.abs(dy) < 4) return;
  for (const o of items) {
    if (typeof o.y === "number") o.y += dy;
  }
}
