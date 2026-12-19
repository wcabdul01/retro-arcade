import { Capacitor } from "@capacitor/core";
import { Analytics } from "./Analytics";
import { Settings } from "./Settings";
import { LevelPlay, type RewardKind } from "../platform/LevelPlay";
import { RemoteSettings } from "./RemoteSettings";

// Mediation is Unity LevelPlay (see android/app/src/ads/java/com/retroarcade/app/LevelPlayPlugin.java).
// Google (AdMob) takes part only as a LevelPlay bidder; players in the
// EEA/UK/CH first get Google's consent message (requestConsent below).
//
// Real credentials live in android/levelplay.properties (gitignored, see
// android/levelplay.properties.example) and are read natively -- nothing
// here ever needs a real app key or ad unit ID. Without that file the native
// plugin isn't even compiled in, so LevelPlay.initialize() rejects and every
// method below takes the same "ads unavailable" fallback path it already
// used for unsupported platforms, so a build without credentials is safe,
// not broken.
//
// iOS has the same plugin written in Swift (ios/App/App/LevelPlayPlugin.swift),
// so ads run on both phone platforms and never in the web build.

// 1.7.2 (revenue review, Dec 2026: 1.3 ads per player a day, 14-day income
// $3): at most one every 45 s (was 60 s). Firebase Remote Config can change
// it (interstitial_gap_s, see RemoteSettings.ts).
const interstitialMinIntervalMs = (): number => RemoteSettings.get("interstitial_gap_s") * 1000;
// No full-screen ad before this many finished games (lifetime).
const minGamesBeforeInterstitial = (): number => RemoteSettings.get("games_before_first_ad");
// Ads at breaks inside play (see showBreak) wait longer than the exit ad.
// 1.7.2: one every 90 s at most (was 150 s); Remote Config break_gap_s.
const breakMinIntervalMs = (): number => RemoteSettings.get("break_gap_s") * 1000;
// A full-screen ad that has not appeared by then is treated as not shown.
const AD_APPEAR_TIMEOUT_MS = 4_000;
// A rewarded video may still be loading natively (up to 10 s, see
// LevelPlayPlugin LOAD_TIMEOUT_MS), so it gets longer before we give up.
const REWARDED_APPEAR_TIMEOUT_MS = 9_000;
// After an ad closes, how long native gets to answer before we carry on.
const AFTER_CLOSE_GRACE_MS = 3_000;
// A native ad call is never treated as "ad up" for longer than this.
const FULLSCREEN_HARD_CAP_MS = 120_000;

// Tester phone (AdMob policy: publishers may not view or tap their own live
// ads). Switched on by tapping the SETTINGS title 7 times; saved on this phone
// only. No ad SDK starts and no ad is requested while it is on, from any ad
// network, in any build (store, TestFlight, test copy). Rewards are given
// straight away so every game flow can still be tested.
const TESTER_KEY = "ra.testerNoAds";
function readTesterFlag(): boolean {
  try {
    return globalThis.localStorage?.getItem(TESTER_KEY) === "1";
  } catch {
    return false;
  }
}

class AdsManagerImpl {
  private readonly startedAt = Date.now();
  private breakBusy = false;
  private fullscreenDepth = 0;
  private adOnScreen = false;
  private finishPending: (() => void) | null = null;
  private listening = false;
  private ready = false;
  private initializing: Promise<void> | null = null;
  private initDone = false;
  private bannerVisible = false;
  private lastInterstitialAt = 0;
  private adFree = false;
  private consentApplies = false;
  private testerNoAds = readTesterFlag();

  private get isSupported(): boolean {
    return Capacitor.isNativePlatform() && !this.adFree && !this.testerNoAds;
  }

  /** True on a phone marked as the owner's test phone (no live ads at all). */
  get isTesterPhone(): boolean {
    return this.testerNoAds;
  }

  /** Settings: marks or unmarks this phone as a tester phone. Takes full
   * effect at the next launch (the ad SDK is then never started); from now
   * on no ad is shown in this session either. */
  setTesterPhone(on: boolean): void {
    this.testerNoAds = on;
    try {
      if (on) globalThis.localStorage?.setItem(TESTER_KEY, "1");
      else globalThis.localStorage?.removeItem(TESTER_KEY);
    } catch {
      // Storage unavailable: the switch still holds for this session.
    }
    if (on && this.bannerVisible) void this.hideBanner();
  }

  /** True once the player owns Remove Ads. Scenes check it to word their
   * reward buttons ("Continue" instead of "Watch Ad: Continue"). */
  get isAdFree(): boolean {
    return this.adFree;
  }

  /** True when this build or phone has no ads at all (web build, an iOS
   * build without LevelPlay keys, or the SDK said "unavailable"), so a
   * "watch an ad" button could never work. Remove Ads owners are not
   * included: they get every reward without an ad. */
  get adsUnavailable(): boolean {
    if (this.adFree || this.testerNoAds) return false;
    return !Capacitor.isNativePlatform() || (this.initDone && !this.ready);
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

  /** True for EEA/UK/CH players, who get an AD PRIVACY row in Settings. */
  get privacyOptionsRequired(): boolean {
    return this.consentApplies && this.isSupported;
  }

  /** Settings > AD PRIVACY: Google's form to change the consent answer. */
  async showPrivacyOptions(): Promise<void> {
    try {
      const result = await LevelPlay.showPrivacyOptions();
      this.consentApplies = result.applies;
    } catch {
      // Older native build or no form available; nothing to change.
    }
  }

  /** Google's consent message (only shown where the law needs it). Never
   * blocks ads for long: on any error the SDK falls back to no-consent. */
  private async requestConsent(): Promise<void> {
    try {
      const result = await LevelPlay.requestConsent();
      this.consentApplies = result.applies;
    } catch {
      // Older native build without UMP: carry on as before.
    }
  }

  async initialize(): Promise<void> {
    if (!this.isSupported || this.ready) return;
    if (!this.initializing) {
      this.initializing = this.requestConsent()
        .then(() => LevelPlay.initialize())
        .then(({ available }) => {
          this.ready = available;
          if (available) this.listenForAdDisplayed();
        })
        .catch(() => {
          // Ads unavailable on this device/build; every call below no-ops safely.
        })
        .finally(() => {
          this.initDone = true;
        });
    }
    await this.initializing;
  }

  /** Native says when an ad is really on screen, including translucent ad
   * screens that never send the app to the background. */
  private listenForAdDisplayed(): void {
    if (this.listening) return;
    this.listening = true;
    try {
      void LevelPlay.addListener?.("adDisplayed", () => this.noteAdOnScreen())?.catch?.(() => undefined);
      // iOS only: an ad there is a screen inside the app, so the app never
      // goes to the background and back; native reports the close instead.
      void LevelPlay.addListener?.("adClosed", () => this.noteAppActive())?.catch?.(() => undefined);
    } catch {
      // Older native build without the event: the background signal still works.
    }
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
    if (!Capacitor.isNativePlatform() || !this.bannerVisible) return;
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
    if (this.adFree || this.testerNoAds) {
      onReward();
      return;
    }
    if (!this.isSupported) {
      onUnavailable?.();
      return;
    }
    // Never wait for the SDK to start (it could hang): say "no ad right now".
    if (!this.ready) {
      void this.initialize();
      onUnavailable?.();
      return;
    }

    try {
      const { rewarded } = await this.fullscreen(LevelPlay.showRewarded({ kind }), { rewarded: false }, REWARDED_APPEAR_TIMEOUT_MS);
      if (rewarded) {
        Analytics.rewardEarned(kind);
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
    if (Date.now() - this.lastInterstitialAt < interstitialMinIntervalMs()) {
      onDone();
      return;
    }
    // New players see no full-screen ad until they have finished 2 games
    // (1.6.4: 65% of new players never finished one game).
    if (Settings.gamesCompleted < minGamesBeforeInterstitial()) {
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
  private fullscreen<T>(call: Promise<T>, fallback: T, appearTimeoutMs = AD_APPEAR_TIMEOUT_MS): Promise<T> {
    this.fullscreenDepth += 1;
    this.adOnScreen = false;

    // "An ad of ours is up" lasts until the NATIVE call ends (plus a short
    // tail for a late "app active again" event), not until the game gives up
    // waiting: an ad that appears late must still not pause the game behind
    // it. A hard cap covers a native call that never ends.
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      setTimeout(() => {
        this.fullscreenDepth = Math.max(0, this.fullscreenDepth - 1);
      }, 800);
    };
    void call.then(release, release);
    setTimeout(release, FULLSCREEN_HARD_CAP_MS);

    return new Promise<T>((resolve) => {
      let settled = false;
      const finish = (v: T): void => {
        if (settled) return;
        settled = true;
        if (this.finishPending === giveUp) this.finishPending = null;
        resolve(v);
      };
      // Used by noteAppActive(): the ad closed but native never answered.
      const giveUp = (): void => finish(fallback);
      this.finishPending = giveUp;
      void call.then(finish, () => finish(fallback));
      // The ad never appeared at all: carry on without it.
      const watchdog = (): void => {
        if (settled) return;
        if (!this.adOnScreen) finish(fallback);
        else setTimeout(watchdog, appearTimeoutMs);
      };
      setTimeout(watchdog, appearTimeoutMs);
    });
  }

  /** BackButton.ts: the app is active again during our ad, i.e. the ad has
   * closed. Native should answer within a moment (a reward can arrive up to
   * 1.5 s after the close); if it never does, carry on so no button stays
   * dead. */
  noteAppActive(): void {
    const giveUp = this.finishPending;
    if (!giveUp || !this.adOnScreen) return;
    setTimeout(() => {
      if (this.finishPending === giveUp) giveUp();
    }, AFTER_CLOSE_GRACE_MS);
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
    if (since < breakMinIntervalMs()) {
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
