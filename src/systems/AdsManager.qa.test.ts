// QA (1.6.1 ad fixes): simulated LevelPlay bridge + fake timers.
// Proves every ad call ends (onDone / onReward / onUnavailable exactly once),
// break taps are de-duplicated and recover, and the full-screen flag/watchdog
// behave. Tests named "FIXED (Nx)" cover the follow-up fixes for the QA
// report's new issues N1-N4.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const lp = vi.hoisted(() => ({
  initialize: vi.fn(),
  showBanner: vi.fn(),
  hideBanner: vi.fn(),
  showInterstitial: vi.fn(),
  showRewarded: vi.fn(),
  addListener: vi.fn(),
}));
// The native "adDisplayed" listener AdsManager registers (N1 fix).
let adDisplayed: (() => void) | null = null;

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
}));
vi.mock("../platform/LevelPlay", () => ({ LevelPlay: lp }));
// A returning player (2+ finished games), so full-screen ads are allowed (1.6.4 rule).
vi.mock("./Settings", async (orig) => {
  const real = (await orig()) as { Settings: object };
  return { Settings: new Proxy(real.Settings, { get: (t, k) => (k === "gamesCompleted" ? 5 : Reflect.get(t, k)) }) };
});

type Ads = typeof import("./AdsManager").AdsManager;
let Ads: Ads;

const BREAK_DUE_MS = 151_000;

/** What BackButton.ts does on appStateChange(isActive=false) in 1.6.1. */
function backgroundEvent(): void {
  const a = Ads as unknown as { inFullscreenAd?: boolean; noteAdOnScreen?: () => void };
  if (a.inFullscreenAd) a.noteAdOnScreen?.();
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

async function freshAds(initResult: Promise<{ available: boolean }> = Promise.resolve({ available: true })): Promise<void> {
  vi.resetModules();
  lp.initialize.mockReset().mockReturnValue(initResult);
  lp.showBanner.mockReset().mockResolvedValue(undefined);
  lp.hideBanner.mockReset().mockResolvedValue(undefined);
  lp.showInterstitial.mockReset();
  lp.showRewarded.mockReset();
  adDisplayed = null;
  lp.addListener.mockReset().mockImplementation((name: string, fn: () => void) => {
    if (name === "adDisplayed") adDisplayed = fn;
    return Promise.resolve({ remove: () => Promise.resolve() });
  });
  Ads = (await import("./AdsManager")).AdsManager;
}

async function readyAds(): Promise<void> {
  await freshAds();
  await Ads.initialize();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("showInterstitial always calls onDone exactly once", () => {
  it("native resolves at once (no ad preloaded in 1.6.1 native)", async () => {
    await readyAds();
    lp.showInterstitial.mockResolvedValue(undefined);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(30_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("native rejects", async () => {
    await readyAds();
    lp.showInterstitial.mockRejectedValue(new Error("boom"));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(30_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("1.6.0-native case: no ad preloaded, native answers only after 10 s -> tap carries on within 4 s", async () => {
    await readyAds();
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(4_100);
    expect(onDone).toHaveBeenCalledTimes(1);
    d.resolve();
    await advance(10_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("native never answers and no ad appears -> watchdog calls onDone once at ~4 s", async () => {
    await readyAds();
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(3_900);
    expect(onDone).not.toHaveBeenCalled();
    await advance(200);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(120_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("ad really on screen (background event) for 30 s -> onDone waits for the close, then once", async () => {
    await readyAds();
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(500);
    backgroundEvent();
    await advance(29_500);
    expect(onDone).not.toHaveBeenCalled();
    d.resolve();
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("SDK still starting (initialize never answers) -> onDone at once", async () => {
    await freshAds(new Promise(() => {}));
    void Ads.initialize();
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("SDK unavailable -> onDone at once, no native show", async () => {
    await freshAds(Promise.resolve({ available: false }));
    await Ads.initialize();
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(lp.showInterstitial).not.toHaveBeenCalled();
  });

  it("Remove Ads owner -> onDone at once, no native show", async () => {
    await readyAds();
    Ads.setAdFree(true);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(lp.showInterstitial).not.toHaveBeenCalled();
  });

  it("second exit within 60 s is throttled and goes on at once", async () => {
    await readyAds();
    lp.showInterstitial.mockResolvedValue(undefined);
    const a = vi.fn();
    const b = vi.fn();
    void Ads.showInterstitial(a);
    await flush();
    void Ads.showInterstitial(b);
    await flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(lp.showInterstitial).toHaveBeenCalledTimes(1);
  });

  it("FIXED (N3): ad on screen, native close callback never arrives -> app active again -> onDone once after 3 s", async () => {
    await readyAds();
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(500);
    backgroundEvent();
    await advance(60_000);
    expect(onDone).not.toHaveBeenCalled();
    Ads.noteAppActive();
    await advance(2_900);
    expect(onDone).not.toHaveBeenCalled();
    await advance(200);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(60_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("noteAppActive does not cut a normal close short (native answers within the grace)", async () => {
    await readyAds();
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(500);
    backgroundEvent();
    Ads.noteAppActive();
    await advance(1_000);
    d.resolve();
    await flush();
    await advance(5_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("showBreak", () => {
  it("not due yet (first 150 s) -> onDone at once, no ad", async () => {
    await readyAds();
    const onDone = vi.fn();
    Ads.showBreak(onDone);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(lp.showInterstitial).not.toHaveBeenCalled();
  });

  it("drops a second tap while the ad is pending and recovers afterwards", async () => {
    await readyAds();
    await advance(BREAK_DUE_MS);
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    const first = vi.fn();
    const second = vi.fn();
    Ads.showBreak(first);
    await advance(300);
    backgroundEvent();
    Ads.showBreak(second);
    await advance(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    d.resolve();
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    const third = vi.fn();
    Ads.showBreak(third);
    expect(third).toHaveBeenCalledTimes(1);
  });

  it("native never answers, no ad appears -> break recovers (onDone once) and next tap works", async () => {
    await readyAds();
    await advance(BREAK_DUE_MS);
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    const first = vi.fn();
    Ads.showBreak(first);
    await advance(5_000);
    expect(first).toHaveBeenCalledTimes(1);
    const next = vi.fn();
    Ads.showBreak(next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("1.6.0-native case: START CHASE with no ad preloaded (native 10 s wait) -> chase starts within 4 s", async () => {
    await readyAds();
    await advance(BREAK_DUE_MS);
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    setTimeout(() => d.resolve(), 10_000);
    const startChase = vi.fn();
    Ads.showBreak(startChase);
    await advance(4_100);
    expect(startChase).toHaveBeenCalledTimes(1);
    await advance(10_000);
    expect(startChase).toHaveBeenCalledTimes(1);
  });

  it("SDK still starting -> break goes on at once and is not left busy", async () => {
    await freshAds(new Promise(() => {}));
    void Ads.initialize();
    await advance(BREAK_DUE_MS);
    const first = vi.fn();
    Ads.showBreak(first);
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    const next = vi.fn();
    Ads.showBreak(next);
    await flush();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("native rejects -> onDone once, not busy", async () => {
    await readyAds();
    await advance(BREAK_DUE_MS);
    lp.showInterstitial.mockRejectedValue(new Error("x"));
    const first = vi.fn();
    Ads.showBreak(first);
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    const next = vi.fn();
    Ads.showBreak(next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe("showRewarded", () => {
  async function run(native: Promise<{ rewarded: boolean }>, bgAt?: number) {
    lp.showRewarded.mockReturnValue(native);
    const onReward = vi.fn();
    const onUnavailable = vi.fn();
    void Ads.showRewarded("continue", onReward, onUnavailable);
    await flush();
    if (bgAt !== undefined) {
      await advance(bgAt);
      backgroundEvent();
    }
    return { onReward, onUnavailable };
  }

  it("watched to the end -> onReward only", async () => {
    await readyAds();
    const d = deferred<{ rewarded: boolean }>();
    const { onReward, onUnavailable } = await run(d.promise, 300);
    await advance(30_000);
    d.resolve({ rewarded: true });
    await flush();
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it("closed early -> onUnavailable only", async () => {
    await readyAds();
    const { onReward, onUnavailable } = await run(Promise.resolve({ rewarded: false }));
    expect(onReward).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("native rejects -> onUnavailable only", async () => {
    await readyAds();
    const { onReward, onUnavailable } = await run(Promise.reject(new Error("x")));
    await flush();
    expect(onReward).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("native never answers, no ad appears -> onUnavailable once at ~9 s (never hangs)", async () => {
    await readyAds();
    const { onReward, onUnavailable } = await run(new Promise(() => {}));
    await advance(8_900);
    expect(onUnavailable).not.toHaveBeenCalled();
    await advance(200);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onReward).not.toHaveBeenCalled();
    await advance(60_000);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("native loads for 10 s then answers 'no fill' -> onUnavailable once", async () => {
    await readyAds();
    const d = deferred<{ rewarded: boolean }>();
    const { onReward, onUnavailable } = await run(d.promise);
    await advance(10_000);
    d.resolve({ rewarded: false });
    await advance(20_000);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onReward).not.toHaveBeenCalled();
  });

  it("SDK unavailable -> onUnavailable at once", async () => {
    await freshAds(Promise.resolve({ available: false }));
    const { onReward, onUnavailable } = await run(Promise.resolve({ rewarded: true }));
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onReward).not.toHaveBeenCalled();
    expect(lp.showRewarded).not.toHaveBeenCalled();
  });

  it("Remove Ads owner -> onReward at once, no ad", async () => {
    await readyAds();
    Ads.setAdFree(true);
    const { onReward, onUnavailable } = await run(Promise.resolve({ rewarded: false }));
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(lp.showRewarded).not.toHaveBeenCalled();
  });

  it("FIXED (N4): SDK init never answers -> showRewarded says unavailable at once (button never stays busy)", async () => {
    await freshAds(new Promise(() => {}));
    const { onReward, onUnavailable } = await run(Promise.resolve({ rewarded: true }));
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onReward).not.toHaveBeenCalled();
    expect(lp.showRewarded).not.toHaveBeenCalled();
  });

  it("FIXED (N1): translucent ad (no background event) but native says adDisplayed -> player who watches to the end gets the reward", async () => {
    await readyAds();
    expect(adDisplayed).not.toBeNull();
    const d = deferred<{ rewarded: boolean }>();
    const { onReward, onUnavailable } = await run(d.promise); // no background event
    await advance(1_000);
    adDisplayed?.();
    await advance(45_000);
    d.resolve({ rewarded: true });
    await flush();
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it("adDisplayed outside an ad has no effect (watchdog still gives up on the next ad that never appears)", async () => {
    await readyAds();
    adDisplayed?.();
    const { onReward, onUnavailable } = await run(new Promise(() => {}));
    await advance(9_100);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onReward).not.toHaveBeenCalled();
  });
});

describe("inFullscreenAd flag and watchdog", () => {
  it("is true while an ad call is pending and for 800 ms after, then false", async () => {
    await readyAds();
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    expect(Ads.inFullscreenAd).toBe(false);
    void Ads.showInterstitial(() => {});
    await flush();
    expect(Ads.inFullscreenAd).toBe(true);
    backgroundEvent();
    await advance(20_000);
    expect(Ads.inFullscreenAd).toBe(true);
    d.resolve();
    await flush();
    await advance(700);
    expect(Ads.inFullscreenAd).toBe(true);
    await advance(200);
    expect(Ads.inFullscreenAd).toBe(false);
  });

  it("FIXED (N2): stays true after the watchdog gave up while the native call is still open (late ad), false after it ends", async () => {
    await readyAds();
    const d = deferred<void>();
    lp.showInterstitial.mockReturnValue(d.promise);
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(4_000 + 900);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(Ads.inFullscreenAd).toBe(true);
    d.resolve();
    await flush();
    await advance(900);
    expect(Ads.inFullscreenAd).toBe(false);
  });

  it("a native call that never ends stops counting as 'ad up' after the 120 s cap", async () => {
    await readyAds();
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    void Ads.showInterstitial(() => {});
    await advance(119_000);
    expect(Ads.inFullscreenAd).toBe(true);
    await advance(2_000);
    expect(Ads.inFullscreenAd).toBe(false);
  });

  it("watchdog does not fire while the ad is on screen (background event came)", async () => {
    await readyAds();
    const d = deferred<{ rewarded: boolean }>();
    lp.showRewarded.mockReturnValue(d.promise);
    const onReward = vi.fn();
    const onUnavailable = vi.fn();
    void Ads.showRewarded("hints", onReward, onUnavailable);
    await advance(2_000);
    backgroundEvent();
    await advance(120_000);
    expect(onUnavailable).not.toHaveBeenCalled();
    d.resolve({ rewarded: true });
    await flush();
    expect(onReward).toHaveBeenCalledTimes(1);
  });

  it("noteAdOnScreen outside an ad does nothing (a later ad still gets its watchdog)", async () => {
    await readyAds();
    Ads.noteAdOnScreen();
    lp.showInterstitial.mockReturnValue(new Promise<void>(() => {}));
    const onDone = vi.fn();
    void Ads.showInterstitial(onDone);
    await advance(4_100);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("banners", () => {
  it("hideBanner with no banner shown makes no native call", async () => {
    await readyAds();
    await Ads.hideBanner();
    expect(lp.hideBanner).not.toHaveBeenCalled();
  });

  it("a banner shown earlier is hidden by hideBanner, and by buying Remove Ads", async () => {
    await readyAds();
    await Ads.showBanner();
    await Ads.hideBanner();
    expect(lp.hideBanner).toHaveBeenCalledTimes(1);
    await Ads.showBanner();
    Ads.setAdFree(true);
    await flush();
    expect(lp.hideBanner).toHaveBeenCalledTimes(2);
  });
});
