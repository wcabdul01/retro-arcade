/**
 * Budget-phone detection, decided once at launch.
 *
 * Play Console (1.6.2) shows the app freezing ("Unresponsive GPU", input
 * dispatching timed out) and starting slowly mainly on phones with ARM
 * Cortex-A53 processors: Infinix, realme, OPPO, Galaxy M11 and similar,
 * Android 9-13, 2-4 GB of memory. Those phones get a lighter way of drawing
 * (see sharpRendering.ts and main.ts); every other phone is unchanged.
 *
 * The WebView reports memory rounded down to a power of two (3 GB -> 2,
 * 4 GB -> 4), so "4 or less" covers 2-4 GB phones. When the browser doesn't
 * report it, the phone is treated as a normal one.
 */
/**
 * 1.7.0: the stalls follow the Android version more closely than memory or
 * processor count (Play vitals, 28 days to 5 Dec 2026: Android 10 12.7% of
 * sessions, 11 9.3%, 12 6.9%, 13 4.1%, 14 0.6%). So every phone on Android 13
 * (API 33) or older now gets the lighter drawing too.
 *
 * The native side writes the real API level to localStorage after each page
 * load (MainActivity), because newer WebViews may hide the true Android
 * version in the user-agent string. It is read here on the next launch; on a
 * first launch the user-agent is used as a fallback.
 */
const ANDROID_SDK_KEY = "ra-android-sdk";
const LIGHT_DRAWING_MAX_SDK = 33;

function androidSdk(): number {
  try {
    const stored = Number(localStorage.getItem(ANDROID_SDK_KEY));
    if (stored > 0) return stored;
  } catch {
    // No storage: fall through to the user-agent.
  }
  const m = typeof navigator !== "undefined" ? /Android (\d+)/.exec(navigator.userAgent || "") : null;
  if (!m) return 0;
  const major = Number(m[1]);
  // Android 10 is API 29, 11 is 30, 12 is 31 (12L is 32), 13 is 33, 14 is 34.
  return major >= 13 ? major + 20 : major === 12 ? 31 : major >= 10 ? major + 19 : major > 0 ? 28 : 0;
}

function detectLowEnd(): boolean {
  if (typeof navigator === "undefined") return false;
  const sdk = androidSdk();
  if (sdk > 0 && sdk <= LIGHT_DRAWING_MAX_SDK) return true;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory <= 4) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) return true;
  return false;
}

export const LOW_END_DEVICE = detectLowEnd();
