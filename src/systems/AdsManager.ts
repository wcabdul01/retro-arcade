import { Capacitor } from "@capacitor/core";
import { LevelPlay, type RewardKind } from "../platform/LevelPlay";

// Mediation is Unity LevelPlay (see android/app/src/ads/java/com/retroarcade/app/LevelPlayPlugin.java).
// AdMob isn't used: the AdMob account is unavailable (see git history).
//
// Real credentials live in android/levelplay.properties (gitignored, see
// android/levelplay.properties.example) and are read natively -- nothing
// here ever needs a real app key or ad unit ID. Without that file the native
// plugin isn't even compiled in, so LevelPlay.initialize() rejects and every
// method below takes the same "ads unavailable" fallback path it already
// used for unsupported platforms, so a build without credentials is safe,
// not broken.
//
// iOS has no equivalent native plugin yet, so isSupported gates on the
// Android platform specifically -- the iOS build ships ad-free for now.

const INTERSTITIAL_MIN_INTERVAL_MS = 60_000;
// Ads at breaks inside play (see showBreak) wait longer than the exit ad.
const BREAK_MIN_INTERVAL_MS = 150_000;
// A full-screen ad that has not appeared by then is treated as not shown.
const AD_APPEAR_TIMEOUT_MS = 4_000;
// A rewarded video may still be loading natively (up to 10 s, see
// LevelPlayPlugin LOAD_TIMEOUT_MS), so it gets longer before we give up.
const REWARDED_APPEAR_TIMEOUT_MS = 12_000;

class AdsManagerImpl {
  private readonly startedAt = Date.now();
  private breakBusy = false;
  private fullscreenDepth = 0;
  private adOnScreen = false;
  private ready = false;
  private initializing: Promise<void> | null = null;
  private bannerVisible = false;
  private lastInterstitialAt = 0;
  private adFree = false;

  private get isSupported(): boolean {
    return Capacitor.getPlatform() === "android" && !this.adFree;
  }

  /** True once the player owns Remove Ads. Scenes check it to word their
   * reward buttons ("Continue" instead of "Watch Ad: Continue"). */
  get isAdFree(): boolean {
    return this.adFree;
  }

  /** Set at boot and by Purchases.ts from the "remove ads" entitlement. When
   * true, every method below becomes a no-op (or calls its fallback callback
   * immediately) so ad-free players never trigger a network call for ads. */
  setAdFree(adFree: boolean): void {
    this.adFree = adFree;
    if (adFree && this.bannerVisible) {
      this.hideBanner();
    }
  }

  async initialize(): Promise<void> {
    if (!this.isSupported || this.ready) return;
    if (!this.initializing) {
      this.initializing = LevelPlay.initialize()
        .then(({ available }) => {
          this.ready = available;
        })
        .catch(() => {
          // Ads unavailable on this device/build; every call below no-ops safely.
        });
    }
    await this.initializing;
  }

  async showBanner(): Promise<void> {
    if (!this.isSupported) return;
    await this.initialize();
    if (!this.ready) return;
    try {
      await LevelPlay.showBanner();
      this.bannerVisible = true;
    } catch {
      // No fill / network error; ignore, screen just has no banner this time.
    }
  }

  async hideBanner(): Promise<void> {
    // Not gated on isSupported/adFree: this must still be able to dismiss a
    // banner that was already showing before the player purchased ad-free.
    if (Capacitor.getPlatform() !== "android" || !this.bannerVisible) return;
    try {
      await LevelPlay.hideBanner();
      this.bannerVisible = false;
    } catch {
      // ignore
    }
  }

  /**
   * Shows a rewarded video. Calls `onReward` only if the user actually earned
   * the reward (finished the video). Calls `onUnavailable` if the ad couldn't
   * be shown at all (no fill, no network, unsupported platform) or if the
   * user dismissed it before earning the reward, so callers can reset any
   * "loading" UI state instead of getting stuck. `kind` picks the ad unit,
   * so LevelPlay reports revenue per reward type.
   */
  async showRewarded(kind: RewardKind, onReward: () => void, onUnavailable?: () => void): Promise<void> {
    // Remove Ads owners keep every reward (continues, hints, undos): they
    // simply get it straight away, with no ad.
    if (this.adFree) {
      onReward();
      return;
    }
    if (!this.isSupported) {
      onUnavailable?.();
      return;
    }
    await this.initialize();
    if (!this.ready) {
      onUnavailable?.();
      return;
    }

    try {
      const { rewarded } = await this.fullscreen(LevelPlay.showRewarded({ kind }), { rewarded: false }, REWARDED_APPEAR_TIMEOUT_MS);
      if (rewarded) {
        onReward();
      } else {
        onUnavailable?.();
      }
    } catch {
      onUnavailable?.();
    }
  }

  /**
   * Shows a full-screen interstitial, then calls `onDone` once it's been
   * dismissed (or immediately if no ad could be shown at all), so callers
   * can gate a scene transition on it — e.g. "go to Hub after the ad closes"
   * instead of racing the navigation against the ad.
   *
   * Throttled to at most once per INTERSTITIAL_MIN_INTERVAL_MS so rapid
   * game-exit navigation can't spam the player with back-to-back ads.
   */
  async showInterstitial(onDone: () => void): Promise<void> {
    if (!this.isSupported) {
      onDone();
      return;
    }
    if (Date.now() - this.lastInterstitialAt < INTERSTITIAL_MIN_INTERVAL_MS) {
      onDone();
      return;
    }
    // Never wait for the SDK to start: if it is not up yet, go on at once.
    if (!this.ready) {
      void this.initialize();
      onDone();
      return;
    }

    this.lastInterstitialAt = Date.now();
    await this.fullscreen(
      LevelPlay.showInterstitial().catch(() => undefined),
      undefined
    );
    onDone();
  }

  /** True while one of our own full-screen ads is up (or just closing).
   * The app goes to the background behind the ad; BackButton.ts must not
   * treat that as "the player left" and open the pause menu. */
  get inFullscreenAd(): boolean {
    return this.fullscreenDepth > 0;
  }

  /** BackButton.ts: the app went to the background during our ad, so the
   * ad really is on screen (see the watchdog in fullscreen()). */
  noteAdOnScreen(): void {
    if (this.fullscreenDepth > 0) this.adOnScreen = true;
  }

  /**
   * Runs a native full-screen ad call. If the ad never actually appears
   * (the app never went to the background) within AD_APPEAR_TIMEOUT_MS,
   * the game carries on with `fallback` instead of waiting for a native
   * answer that may never come, so no button can stay dead.
   */
  private async fullscreen<T>(call: Promise<T>, fallback: T, appearTimeoutMs = AD_APPEAR_TIMEOUT_MS): Promise<T> {
    this.fullscreenDepth += 1;
    this.adOnScreen = false;
    try {
      return await new Promise<T>((resolve) => {
        let settled = false;
        const finish = (v: T): void => {
          if (settled) return;
          settled = true;
          resolve(v);
        };
        void call.then(finish, () => finish(fallback));
        const watchdog = (): void => {
          if (settled) return;
          if (!this.adOnScreen) finish(fallback);
          else setTimeout(watchdog, appearTimeoutMs);
        };
        setTimeout(watchdog, appearTimeoutMs);
      });
    } finally {
      // The "app is active again" event can arrive just after the ad closes.
      setTimeout(() => {
        this.fullscreenDepth = Math.max(0, this.fullscreenDepth - 1);
      }, 800);
    }
  }

  /**
   * An interstitial at a natural break inside play: "Play Again", the next
   * cup round, the cricket innings break. Rarer than the exit ad: at most
   * one every BREAK_MIN_INTERVAL_MS, counted from the last interstitial of
   * any kind (or from app start), so a short game never meets an ad and a
   * long session gets one every few minutes.
   */
  showBreak(onDone: () => void): void {
    // A second tap while the ad is loading or showing is dropped, so a
    // double-tapped NEXT ROUND can't skip a round.
    if (this.breakBusy) return;
    const since = Date.now() - Math.max(this.lastInterstitialAt, this.startedAt);
    if (since < BREAK_MIN_INTERVAL_MS) {
      onDone();
      return;
    }
    this.breakBusy = true;
    void this.showInterstitial(() => {
      this.breakBusy = false;
      onDone();
    });
  }
}

export const AdsManager = new AdsManagerImpl();
