import { Capacitor, registerPlugin } from "@capacitor/core";

// Google Play in-app updates (android/app/src/play/java/.../AppUpdatePlugin.java).
// Missing in the Huawei, iOS and web builds: every call then reports "no update".

interface AppUpdatePlugin {
  check(): Promise<{ available: boolean; inProgress: boolean; versionCode?: number }>;
  start(): Promise<{ started: boolean }>;
}

const Plugin = registerPlugin<AppUpdatePlugin>("AppUpdate");

const DISMISS_KEY = "ra-update-dismissed";

class AppUpdateImpl {
  private checked: Promise<{ available: boolean; inProgress: boolean; versionCode?: number }> | null = null;

  /** True when Play has a newer version the player has not said "later" to
   * (a "later" is remembered for that version only). An update the player
   * already started is resumed straight away. */
  async shouldOffer(): Promise<boolean> {
    if (Capacitor.getPlatform() !== "android") return false;
    if (!this.checked) this.checked = Plugin.check().catch(() => ({ available: false, inProgress: false }));
    const info = await this.checked;
    if (info.inProgress) {
      void this.start();
      return false;
    }
    if (!info.available) return false;
    try {
      return localStorage.getItem(DISMISS_KEY) !== String(info.versionCode ?? "");
    } catch {
      return true;
    }
  }

  async start(): Promise<void> {
    await Plugin.start().catch(() => undefined);
  }

  /** "Later": do not ask again until there is an even newer version. */
  async dismiss(): Promise<void> {
    const info = await (this.checked ?? Promise.resolve({ available: false, inProgress: false, versionCode: 0 }));
    try {
      localStorage.setItem(DISMISS_KEY, String(info.versionCode ?? ""));
    } catch {
      // ignore
    }
  }
}

export const AppUpdate = new AppUpdateImpl();
