import { describe, expect, it, vi } from "vitest";

vi.mock("phaser", () => ({ default: { Scenes: { Events: { SHUTDOWN: "shutdown" } } } }));

import { leaveOnce } from "./leaveOnce";

function fakeScene() {
  const data = new Map<string, unknown>();
  const once = new Map<string, () => void>();
  let active = true;
  const scene = {
    data: {
      get: (k: string) => data.get(k),
      set: (k: string, v: unknown) => data.set(k, v),
      remove: (k: string) => data.delete(k),
    },
    events: { once: (e: string, fn: () => void) => once.set(e, fn) },
    sys: { isActive: () => active },
    shutdown() {
      active = false;
      once.get("shutdown")?.();
    },
  };
  return scene;
}

describe("leaveOnce", () => {
  it("leaves after the ad, once", () => {
    const scene = fakeScene();
    let done!: () => void;
    const go = vi.fn();
    leaveOnce(scene as never, (d) => (done = d), go);
    leaveOnce(scene as never, (d) => d(), go); // second tap while the ad is pending
    expect(go).not.toHaveBeenCalled();
    done();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("a late ad does not navigate once the player already left (PLAY AGAIN, then back to the lobby)", () => {
    const scene = fakeScene();
    let done!: () => void;
    const playAgain = vi.fn();
    leaveOnce(scene as never, (d) => (done = d), playAgain);
    scene.shutdown(); // Android back started the lobby
    done(); // the break ad finally finishes
    expect(playAgain).not.toHaveBeenCalled();
  });

  it("works again on the next visit to the screen", () => {
    const scene = fakeScene();
    leaveOnce(scene as never, (d) => d(), () => scene.shutdown());
    const fresh = fakeScene();
    const go = vi.fn();
    leaveOnce(fresh as never, (d) => d(), go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});
