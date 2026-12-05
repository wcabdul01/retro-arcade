import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/** Which rewarded ad unit to use; each has its own LevelPlay ad unit for per-reward reporting. */
export type RewardKind = "continue" | "hints" | "undos";

// Bridges to android/app/src/ads/java/com/retroarcade/app/LevelPlayPlugin.java --
// a hand-written native plugin, since no maintained Capacitor plugin for
// Unity LevelPlay exists. The iOS counterpart is ios/App/App/LevelPlayPlugin.swift.
/** Google consent (UMP) answer; applies is true only for EEA/UK/CH players. */
export interface ConsentResult {
  applies: boolean;
  canRequestAds: boolean;
  granted: boolean;
  failed: boolean;
}

export interface LevelPlayPlugin {
  /** Google's EU consent message: shown only when Google says it's needed. Call before initialize(). */
  requestConsent(options?: { reset?: boolean }): Promise<ConsentResult>;
  /** Re-opens Google's privacy options (Settings > AD PRIVACY). */
  showPrivacyOptions(): Promise<ConsentResult>;
  /** Resolves once, even across repeated calls -- safe to call from BootScene every launch. */
  initialize(): Promise<{ available: boolean }>;
  /** Best-effort: resolves once a load has been kicked off, not once it's actually visible. */
  showBanner(): Promise<void>;
  hideBanner(): Promise<void>;
  /** Resolves once the ad is dismissed (or immediately if it couldn't be shown at all). */
  showInterstitial(): Promise<void>;
  /** Resolves { rewarded: true } only if the user watched to completion. */
  showRewarded(options: { kind: RewardKind }): Promise<{ rewarded: boolean }>;
  /** Fired when a full-screen ad is actually on screen (also translucent ones). */
  addListener(eventName: "adDisplayed" | "adClosed", listener: () => void): Promise<PluginListenerHandle>;
}

export const LevelPlay = registerPlugin<LevelPlayPlugin>("LevelPlay");
