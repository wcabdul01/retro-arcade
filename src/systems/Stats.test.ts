import { describe, expect, it } from "vitest";
import { dailyChallengeFor, dayKey } from "./Stats";
import { GAMES } from "../hub/gameRegistry";

describe("daily challenge", () => {
  it("is the same all day and changes the next day", () => {
    const morning = dailyChallengeFor(new Date(2026, 10, 17, 6, 0));
    const night = dailyChallengeFor(new Date(2026, 10, 17, 23, 30));
    const tomorrow = dailyChallengeFor(new Date(2026, 10, 18, 6, 0));
    expect(night).toEqual(morning);
    expect(tomorrow.gameId).not.toBe(morning.gameId);
  });

  it("visits every game once per cycle of as many days as there are games", () => {
    const seen = new Set<string>();
    for (let d = 1; d <= GAMES.length; d++) seen.add(dailyChallengeFor(new Date(2026, 11, d)).gameId);
    expect(seen.size).toBe(GAMES.length);
  });

  it("always sets a positive target", () => {
    for (let d = 1; d <= 28; d++) expect(dailyChallengeFor(new Date(2027, 1, d)).target).toBeGreaterThan(0);
  });

  it("formats day keys with leading zeros", () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
