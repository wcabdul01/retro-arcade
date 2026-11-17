import { describe, expect, it } from "vitest";
import { computeFit } from "./responsiveScale";

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS: Array<[number, number]> = [
  [320, 568], [360, 640], [360, 720], [360, 740], [360, 780], [360, 800], [393, 852],
  [412, 915], [430, 932], [411, 960], [360, 880], [344, 882], [673, 841], [600, 960],
  [768, 1024], [800, 1280], [915, 412], [1280, 800],
];

describe("computeFit", () => {
  it("never crops the canvas on any screen shape", () => {
    for (const [w, h] of SCREENS) {
      const f = computeFit(w, h, NONE);
      expect(f.left).toBeGreaterThanOrEqual(-0.001);
      expect(f.top).toBeGreaterThanOrEqual(-0.001);
      expect(f.left + 480 * f.scale).toBeLessThanOrEqual(w + 0.001);
      expect(f.top + 1040 * f.scale).toBeLessThanOrEqual(h + 0.001);
    }
  });

  it("fills a 19.5:9 phone exactly", () => {
    const f = computeFit(360, 780, NONE);
    expect(f.scale).toBeCloseTo(0.75);
    expect(f.left).toBeCloseTo(0);
    expect(f.top).toBeCloseTo(0);
  });

  it("keeps content clear of a camera cut-out", () => {
    for (const [w, h] of SCREENS) {
      const insets = { top: 40, right: 0, bottom: 20, left: 0 };
      const f = computeFit(w, h, insets);
      const m = 20 * f.scale;
      expect(f.top + m).toBeGreaterThanOrEqual(insets.top - 0.001);
      expect(f.top + 1040 * f.scale - m).toBeLessThanOrEqual(h - insets.bottom + 0.001);
    }
  });
});
