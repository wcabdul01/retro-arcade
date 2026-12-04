// QA (1.6.1 ad fixes): appStateChange during our own full-screen ad must
// not pause the game behind it; leaving the app for real still pauses.
// Uses the real AdsManager + BackButton with a mocked LevelPlay bridge,
// a mocked @capacitor/app listener and a tiny fake Phaser game.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lp = vi.hoisted(() => ({
  initialize: vi.fn(),
  showBanner: vi.fn(),
  hideBanner: vi.fn(),
  showInterstitial: vi.fn(),
  showRewarded: vi.fn(),
}));
const app = vi.hoisted(() => ({
  listeners: {} as Record<string, (arg: { isActive: boolean }) => void>,
}));
const reminders = vi.hoisted(() => ({ reschedule: vi.fn(() => Promise.resolve()) }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
}));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (name: string, fn: (arg: { isActive: boolean }) => void) => {
      app.listeners[name] = fn;
      return Promise.resolve({ remove: () => Promise.resolve() });
    },
    minimizeApp: vi.fn(),
  },
}));
vi.mock("phaser", () => ({ default: {} }));
vi.mock("../platform/LevelPlay", () => ({ LevelPlay: lp }));
// A returning player (2+ finished games), so full-screen ads are allowed (1.6.4 rule).
vi.mock("./Settings", async (orig) => {
  const real = (await orig()) as { Settings: object };
  return { Settings: new Proxy(real.Settings, { get: (t, k) => (k === "gamesCompleted" ? 5 : Reflect.get(t, k)) }) };
});
vi.mock("./Reminders", () => ({ Reminders: reminders }));
// Same logic as src/ui/createPauseButton.ts openPause (which pulls in Phaser).
vi.mock("../ui/createPauseButton", () => ({
  openPause: (scene: FakeScene): boolean => {
    if (!scene.data.get("pausable") || !scene.scene.isActive()) return false;
    scene.scene.pause();
    scene.scene.launch("Pause", { returnSceneKey: scene.scene.key });
    return true;
  },
}));

interface FakeScene {
  data: { get: (k: string) => unknown };
  scene: { key: string; isActive: () => boolean; pause: () => void; launch: (k: string, d?: unknown) => void };
  launched: string[];
  paused: boolean;
}

function fakeScene(key: string, pausable: boolean): FakeScene {
  const s: FakeScene = {
    launched: [],
    paused: false,
    data: { get: (k) => (k === "pausable" ? pausable : undefined) },
    scene: {
      key,
      isActive: () => !s.paused,
      pause: () => {
        s.paused = true;
      },
      launch: (k) => {
        s.launched.push(k);
      },
    },
  };
  return s;
}

type Ads = typeof import("./AdsManager").AdsManager;
let Ads: Ads;
let game: FakeScene;

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}
async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}
function appState(isActive: boolean): void {
  app.listeners.appStateChange({ isActive });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0));
  vi.resetModules();
  app.listeners = {};
  reminders.reschedule.mockClear();
  lp.initialize.mockReset().mockResolvedValue({ available: true });
  lp.showInterstitial.mockReset();
  lp.showRewarded.mockReset();
  lp.hideBanner.mockReset().mockResolvedValue(undefined);
  Ads = (await import("./AdsManager")).AdsManager;
  await Ads.initialize();
  const { installBackButton } = await import("./BackButton");
  game = fakeScene("RetroCricket.Game", true);
  const fakeGame = { scene: { getScenes: () => [game] } };
  installBackButton(fakeGame as never);
  await flush();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("app goes to the background", () => {
  it("with no ad up (player pressed home) -> pause menu opens", () => {
    appState(false);
    expect(game.paused).toBe(true);
    expect(game.launched).toEqual(["Pause"]);
    expect(reminders.reschedule).toHaveBeenCalled();
  });

  it("cricket START CHASE break ad (real ad on screen) -> no pause menu, chase starts after the ad", async () => {
    await advance(151_000);
    let close!: () => void;
    lp.showInterstitial.mockReturnValue(new Promise<void>((r) => (close = r)));
    const startChase = vi.fn();
    Ads.showBreak(startChase);
    await advance(400);
    appState(false); // ad activity covers the app
    await advance(15_000);
    close();
    appState(true);
    await flush();
    expect(startChase).toHaveBeenCalledTimes(1);
    expect(game.paused).toBe(false);
    expect(game.launched).toEqual([]);
  });

  it("exit interstitial from a game-over result (leaveResult) -> no pause menu behind it", async () => {
    let close!: () => void;
    lp.showInterstitial.mockReturnValue(new Promise<void>((r) => (close = r)));
    const toMenu = vi.fn();
    void Ads.showInterstitial(toMenu);
    await advance(200);
    appState(false);
    await advance(8_000);
    close();
    await flush();
    appState(true);
    expect(toMenu).toHaveBeenCalledTimes(1);
    expect(game.launched).toEqual([]);
  });

  it("rewarded REPLAY ad -> no pause menu, reward given", async () => {
    let close!: (v: { rewarded: boolean }) => void;
    lp.showRewarded.mockReturnValue(new Promise((r) => (close = r)));
    const onReward = vi.fn();
    void Ads.showRewarded("continue", onReward, () => {});
    await advance(1_000);
    appState(false);
    await advance(30_000);
    close({ rewarded: true });
    await flush();
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(game.launched).toEqual([]);
  });

  it("player leaves the app 1 s after the ad closed -> pause menu opens", async () => {
    lp.showInterstitial.mockResolvedValue(undefined);
    void Ads.showInterstitial(() => {});
    await flush();
    await advance(1_000);
    appState(false);
    expect(game.launched).toEqual(["Pause"]);
  });

  it("FIXED (N2): ad that appears only after the watchdog gave up (slow cheap phone) -> no pause menu behind it", async () => {
    let close!: () => void;
    lp.showInterstitial.mockReturnValue(new Promise<void>((r) => (close = r)));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(5_000); // watchdog fired at 4 s; the native call is still open
    expect(onDone).toHaveBeenCalledTimes(1);
    appState(false); // the ad activity finally opens
    expect(game.launched).toEqual([]);
    close();
  });

  it("FIXED (N3): ad closed but SDK never sends the close -> app active again -> game carries on within 3 s", async () => {
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(500);
    appState(false); // ad on screen
    await advance(30_000);
    expect(onDone).not.toHaveBeenCalled();
    appState(true); // player closed the ad, but no callback ever comes
    await advance(3_100);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(game.launched).toEqual([]);
  });
});
