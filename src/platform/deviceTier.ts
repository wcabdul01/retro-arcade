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
function detectLowEnd(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory <= 4) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) return true;
  return false;
}

export const LOW_END_DEVICE = detectLowEnd();
