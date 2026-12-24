import { describe, expect, it } from "vitest";
import { shouldShowFollow, shouldShowRateShare } from "./reviewPrompt";

describe("shouldShowRateShare", () => {
  it("waits for the 3rd finished game", () => {
    expect(shouldShowRateShare(1, 0, false)).toBe(false);
    expect(shouldShowRateShare(2, 0, false)).toBe(false);
    expect(shouldShowRateShare(3, 0, false)).toBe(true);
  });

  it("after NOT NOW, shows once more only from the 20th game", () => {
    expect(shouldShowRateShare(4, 1, false)).toBe(false);
    expect(shouldShowRateShare(19, 1, false)).toBe(false);
    expect(shouldShowRateShare(20, 1, false)).toBe(true);
  });

  it("never shows more than twice", () => {
    expect(shouldShowRateShare(500, 2, false)).toBe(false);
  });

  it("never shows again once the player rated or shared", () => {
    expect(shouldShowRateShare(3, 0, true)).toBe(false);
    expect(shouldShowRateShare(20, 1, true)).toBe(false);
  });

  it("catches up for players already past a threshold", () => {
    expect(shouldShowRateShare(57, 0, false)).toBe(true);
  });
});

describe("shouldShowFollow", () => {
  it("waits for the 8th finished game", () => {
    expect(shouldShowFollow(7, 0, false)).toBe(false);
    expect(shouldShowFollow(8, 0, false)).toBe(true);
  });

  it("after NOT NOW, shows once more only from the 40th game", () => {
    expect(shouldShowFollow(39, 1, false)).toBe(false);
    expect(shouldShowFollow(40, 1, false)).toBe(true);
    expect(shouldShowFollow(500, 2, false)).toBe(false);
  });

  it("never shows again once the player opened a page", () => {
    expect(shouldShowFollow(8, 0, true)).toBe(false);
  });
});
