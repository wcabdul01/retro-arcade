import Phaser from "phaser";
import { FONT_FAMILY } from "../config/AppConfig";

// Matches the muted label color used across the app's flat pixel buttons
// (createButton, createPauseButton, etc.) rather than relying on system
// emoji glyphs, which render in full color and clash with the theme.
const ICON_COLOR = 0x9ba17c;

export function drawBulbIcon(scene: Phaser.Scene, x: number, y: number, size = 16): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const r = size * 0.34;
  g.fillStyle(ICON_COLOR, 1);
  g.fillCircle(0, -size * 0.14, r);
  g.fillRect(-r * 0.5, r * 0.42, r, size * 0.2);
  return g;
}

export function drawUndoIcon(scene: Phaser.Scene, x: number, y: number, size = 16): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const r = size * 0.36;
  const thickness = Math.max(2, size * 0.16);

  g.lineStyle(thickness, ICON_COLOR, 1);
  g.beginPath();
  g.arc(0, 0, r, Phaser.Math.DegToRad(-40), Phaser.Math.DegToRad(200), false);
  g.strokePath();

  const headAngle = Phaser.Math.DegToRad(200);
  const tipX = Math.cos(headAngle) * r;
  const tipY = Math.sin(headAngle) * r;
  const headLen = size * 0.34;
  g.fillStyle(ICON_COLOR, 1);
  g.fillTriangle(
    tipX - headLen * 0.9,
    tipY - headLen * 0.15,
    tipX + headLen * 0.35,
    tipY - headLen * 0.75,
    tipX + headLen * 0.35,
    tipY + headLen * 0.55
  );
  return g;
}

export function drawGearIcon(scene: Phaser.Scene, x: number, y: number, size = 20): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const ring = size * 0.3;
  const toothLen = size * 0.2;
  // Eight square-ended teeth around a hollow ring, so the button colour shows
  // through the middle on hover too.
  g.lineStyle(Math.max(3, size * 0.2), ICON_COLOR, 1);
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i;
    g.lineBetween(Math.cos(a) * ring, Math.sin(a) * ring, Math.cos(a) * (ring + toothLen), Math.sin(a) * (ring + toothLen));
  }
  g.lineStyle(Math.max(3, size * 0.18), ICON_COLOR, 1);
  g.strokeCircle(0, 0, ring);
  return g;
}

/** "ADS" inside a ring with a slash through it, in the handheld palette.
 * Returned as a container so callers can position, scale or tween it. */
export function drawNoAdsIcon(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  colors: { fill: number; ink: number; text: string },
  label = "ADS"
): Phaser.GameObjects.Container {
  const thickness = Math.max(3, radius * 0.14);
  const g = scene.add.graphics();
  g.fillStyle(colors.fill, 1);
  g.fillCircle(0, 0, radius);
  const fontSize = Math.max(8, Math.round((radius * 1.26) / label.length));
  const text = scene.add.text(0, 0, label, { fontFamily: FONT_FAMILY, fontSize: `${fontSize}px`, color: colors.text }).setOrigin(0.5);
  const slash = scene.add.graphics();
  slash.lineStyle(thickness, colors.ink, 1);
  const d = radius * 0.7;
  slash.lineBetween(-d, -d, d, d);
  slash.strokeCircle(0, 0, radius - thickness / 2);
  return scene.add.container(x, y, [g, text, slash]);
}

/** Pixel-style check mark. */
export function drawCheckIcon(scene: Phaser.Scene, x: number, y: number, size: number, color: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  g.lineStyle(Math.max(3, size * 0.22), color, 1);
  g.beginPath();
  g.moveTo(-size * 0.45, 0);
  g.lineTo(-size * 0.1, size * 0.35);
  g.lineTo(size * 0.5, -size * 0.4);
  g.strokePath();
  return g;
}
