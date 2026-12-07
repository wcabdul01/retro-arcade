import { Capacitor } from "@capacitor/core";
import { FirebaseRemoteConfig } from "@capacitor-firebase/remote-config";

/**
 * Tuning values that can be changed (or A/B tested in Firebase > A/B
 * Testing) without a new build (1.7.2, Dec 2026 revenue plan).
 *
 * Every value has a built-in default, so a phone that is offline, a web
 * build, or a key that is missing in the Firebase console behaves exactly as
 * the defaults below. Firebase is asked once, a few seconds after launch, in
 * the background; the answer applies from then on and is remembered on the
 * phone for the next launch, so nothing ever waits for the network.
 *
 * Firebase console > Remote Config parameter names = the keys below.
 */
const DEFAULTS = {
  /** Seconds between interstitials when leaving a game (AdsManager). */
  interstitial_gap_s: 45,
  /** Seconds between interstitials at breaks inside play (AdsManager.showBreak). */
  break_gap_s: 90,
  /** Finished games (lifetime) before the first interstitial. */
  games_before_first_ad: 2,
  /** Free hints per game in Solitaire, Sudoku and Memory Match. */
  free_hints: 2,
  /** Free undos per game in Solitaire and Sudoku. */
  free_undos: 2,
  /** 1 = the "Also from us: Hoooplanto" card can appear in the lobby. */
  cross_promo: 1,
  /** 1 = the same card on iPhone. Off until Hoooplanto is live on the App
   * Store (its iOS 1.6.0 was still in review in Dec 2026). */
  cross_promo_ios: 0,
};

export type RemoteKey = keyof typeof DEFAULTS;
const KEYS = Object.keys(DEFAULTS) as RemoteKey[];
const STORE_KEY = "ra-remote-settings";
// Values outside these bounds are ignored (a typo in the console must never
// turn ads into a wall or remove every free hint).
const BOUNDS: Record<RemoteKey, [number, number]> = {
  interstitial_gap_s: [30, 600],
  break_gap_s: [45, 900],
  games_before_first_ad: [0, 10],
  free_hints: [0, 10],
  free_undos: [0, 10],
  cross_promo: [0, 1],
  cross_promo_ios: [0, 1],
};

function loadCached(): Partial<Record<RemoteKey, number>> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") as Partial<Record<RemoteKey, number>>;
  } catch {
    return {};
  }
}

let values: Partial<Record<RemoteKey, number>> = loadCached();
let started = false;

export const RemoteSettings = {
  /** The current value for `key`: Firebase's answer when it is in bounds, else the default. */
  get(key: RemoteKey): number {
    const v = values[key];
    const [lo, hi] = BOUNDS[key];
    return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : DEFAULTS[key];
  },

  /** Ask Firebase once, in the background (BootScene). Never throws, never blocks. */
  refresh(): void {
    if (started || !Capacitor.isNativePlatform()) return;
    started = true;
    void (async () => {
      try {
        await FirebaseRemoteConfig.setSettings({ fetchTimeoutInSeconds: 10, minimumFetchIntervalInSeconds: 3600 });
        await FirebaseRemoteConfig.fetchAndActivate();
        const next: Partial<Record<RemoteKey, number>> = {};
        for (const key of KEYS) {
          const { value, source } = await FirebaseRemoteConfig.getNumber({ key });
          // source 0/undefined on some builds = static default: keep ours.
          if (source === 2 && Number.isFinite(value)) next[key] = value;
        }
        values = next;
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      } catch {
        // Offline, no Firebase, or an older native build: keep what we have.
      }
    })();
  },
};
