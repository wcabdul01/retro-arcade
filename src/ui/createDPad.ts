import Phaser from "phaser";
import { gameUnits } from "../platform/sharpRendering";
import { GB } from "../config/AppConfig";
import { sfx } from "../systems/SoundManager";
import { controlX } from "./controlLayout";

export type DPadDirection = "up" | "down" | "left" | "right";

export interface DPadOptions {
  onPress: (dir: DPadDirection) => void;
  onRelease?: (dir: DPadDirection) => void;
  size?: number;
  /** Directions that fire again and again while held (after a short delay). */
  repeat?: DPadDirection[];
}

// Touches this far outside the drawn cross still count, so a thumb that
// lands a little off still steers.
const HIT_PADDING = 16;
// A touch closer than this to the centre keeps the current direction.
const DEAD_RADIUS = 7;
const REPEAT_DELAY_MS = 220;
const REPEAT_EVERY_MS = 75;

/**
 * Four-way pad. The whole cross is one touch area: the direction comes from
 * the angle of the thumb from the centre, and sliding from one arrow to
 * another switches direction without lifting. The pressed arm lights up.
 */
export function createDPad(scene: Phaser.Scene, x: number, centerY: number, options: DPadOptions): void {
  const centerX = controlX(x);
  const size = options.size ?? 136;
  const arm = size / 3;
  const half = size / 2;

  const g = scene.add.graphics();
  g.fillStyle(GB.DARK, 1);
  g.lineStyle(3, GB.DARKEST, 1);
  g.fillRect(centerX - arm / 2, centerY - half, arm, size);
  g.strokeRect(centerX - arm / 2, centerY - half, arm, size);
  g.fillRect(centerX - half, centerY - arm / 2, size, arm);
  g.strokeRect(centerX - half, centerY - arm / 2, size, arm);
  g.fillStyle(GB.DARKEST, 1);
  g.fillRect(centerX - arm / 2 + 3, centerY - arm / 2 + 3, arm - 6, arm - 6);

  // Arrow heads, one per arm.
  const tip = half - 12;
  const base = half - 26;
  const wing = 9;
  g.fillStyle(GB.LIGHTEST, 1);
  g.fillTriangle(centerX, centerY - tip, centerX - wing, centerY - base, centerX + wing, centerY - base);
  g.fillTriangle(centerX, centerY + tip, centerX - wing, centerY + base, centerX + wing, centerY + base);
  g.fillTriangle(centerX - tip, centerY, centerX - base, centerY - wing, centerX - base, centerY + wing);
  g.fillTriangle(centerX + tip, centerY, centerX + base, centerY - wing, centerX + base, centerY + wing);

  const glow = scene.add.graphics();
  const showPressed = (dir: DPadDirection | null): void => {
    glow.clear();
    if (!dir) return;
    glow.fillStyle(GB.DARKEST, 0.45);
    const inset = 3;
    const len = half - arm / 2 - inset;
    if (dir === "up") glow.fillRect(centerX - arm / 2 + inset, centerY - half + inset, arm - inset * 2, len);
    else if (dir === "down") glow.fillRect(centerX - arm / 2 + inset, centerY + arm / 2, arm - inset * 2, len);
    else if (dir === "left") glow.fillRect(centerX - half + inset, centerY - arm / 2 + inset, len, arm - inset * 2);
    else glow.fillRect(centerX + arm / 2, centerY - arm / 2 + inset, len, arm - inset * 2);
  };

  const zoneSize = size + HIT_PADDING * 2;
  const zone = scene.add.rectangle(centerX, centerY, zoneSize, zoneSize, 0x000000, 0).setInteractive();

  let pointerId: number | null = null;
  let current: DPadDirection | null = null;
  let repeatTimer: Phaser.Time.TimerEvent | null = null;

  const directionAt = (x: number, y: number): DPadDirection | null => {
    const dx = x - centerX;
    const dy = y - centerY;
    if (Math.hypot(dx, dy) < DEAD_RADIUS) return current;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
    return dy < 0 ? "up" : "down";
  };

  const stopRepeat = (): void => {
    repeatTimer?.remove(false);
    repeatTimer = null;
  };

  const setDirection = (dir: DPadDirection | null): void => {
    if (dir === current) return;
    stopRepeat();
    if (current) options.onRelease?.(current);
    current = dir;
    showPressed(dir);
    if (!dir) return;
    sfx.move();
    options.onPress(dir);
    if (options.repeat?.includes(dir)) {
      repeatTimer = scene.time.addEvent({
        delay: REPEAT_DELAY_MS,
        callback: () => {
          repeatTimer = scene.time.addEvent({
            delay: REPEAT_EVERY_MS,
            loop: true,
            callback: () => {
              if (current === dir) options.onPress(dir);
            },
          });
        },
      });
    }
  };

  const letGo = (): void => {
    pointerId = null;
    setDirection(null);
  };

  zone.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
    pointerId = p.id;
    current = null;
    setDirection(directionAt(gameUnits(p.x), gameUnits(p.y)) ?? "up");
  });
  const onMove = (p: Phaser.Input.Pointer): void => {
    if (p.id !== pointerId || !p.isDown) return;
    const gx = gameUnits(p.x);
    const gy = gameUnits(p.y);
    const outside = Math.abs(gx - centerX) > zoneSize / 2 + 30 || Math.abs(gy - centerY) > zoneSize / 2 + 30;
    if (outside) letGo();
    else setDirection(directionAt(gx, gy));
  };
  const onUp = (p: Phaser.Input.Pointer): void => {
    if (p.id === pointerId) letGo();
  };
  scene.input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
  scene.input.on(Phaser.Input.Events.POINTER_UP, onUp);
  scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);

  // A finger lifted while the scene is paused (pause or help card open)
  // never reaches this scene, so drop any held direction when it pauses.
  scene.events.on(Phaser.Scenes.Events.PAUSE, letGo);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    stopRepeat();
    scene.input.off(Phaser.Input.Events.POINTER_MOVE, onMove);
    scene.input.off(Phaser.Input.Events.POINTER_UP, onUp);
    scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
    scene.events.off(Phaser.Scenes.Events.PAUSE, letGo);
  });
}
