import Phaser from "phaser";
import { Capacitor } from "@capacitor/core";
import { AppLauncher } from "@capacitor/app-launcher";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { Settings } from "../systems/Settings";
import { currentStore } from "../systems/Store";
import { Analytics } from "../systems/Analytics";
import { RemoteSettings } from "../systems/RemoteSettings";

// "Also from us" card for our other game, Hoooplanto (1.7.2, Dec 2026 revenue
// plan: move players between our own apps at no cost).
// Shown on a lobby visit only to players who have finished 3+ games, at most
// once a day, never more than 6 times in all, and never once they tapped GET IT.
const KEY = "ra-cross-promo";
const MIN_GAMES = 3;
const MAX_SHOWS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOOOPLANTO_PACKAGE = "com.lumenwell.app";
const HOOOPLANTO_APP_STORE_ID = "6837231763";

interface PromoState {
  shows: number;
  lastShown: number;
  tapped: boolean;
}

function load(): PromoState {
  try {
    return { shows: 0, lastShown: 0, tapped: false, ...(JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<PromoState>) };
  } catch {
    return { shows: 0, lastShown: 0, tapped: false };
  }
}

function save(s: PromoState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

/** Huawei phones have no Play Store and Hoooplanto's AppGallery page is not
 * live, so the card only appears on Play and App Store builds; on iPhone
 * only once Remote Config cross_promo_ios = 1 (Hoooplanto live there). */
function storeSupported(): boolean {
  const store = currentStore();
  if (store === "appstore") return RemoteSettings.get("cross_promo_ios") >= 1;
  return store === "play";
}

export function crossPromoDue(now = Date.now()): boolean {
  if (!Capacitor.isNativePlatform() || !storeSupported() || RemoteSettings.get("cross_promo") < 1) return false;
  if (Settings.gamesCompleted < MIN_GAMES) return false;
  const s = load();
  return !s.tapped && s.shows < MAX_SHOWS && now - s.lastShown >= DAY_MS;
}

async function openHoooplanto(): Promise<void> {
  const urls =
    currentStore() === "appstore"
      ? [`itms-apps://apps.apple.com/app/id${HOOOPLANTO_APP_STORE_ID}`, `https://apps.apple.com/app/id${HOOOPLANTO_APP_STORE_ID}`]
      : [
          `market://details?id=${HOOOPLANTO_PACKAGE}&referrer=utm_source%3Dretro_arcade%26utm_medium%3Dcross_promo`,
          `https://play.google.com/store/apps/details?id=${HOOOPLANTO_PACKAGE}&referrer=utm_source%3Dretro_arcade%26utm_medium%3Dcross_promo`,
        ];
  for (const url of urls) {
    try {
      const { completed } = await AppLauncher.openUrl({ url });
      if (completed) return;
    } catch {
      // try the next link
    }
  }
}

const PANEL_W = 400;
const BUTTON_W = 300;

export class CrossPromoScene extends Phaser.Scene {
  constructor() {
    super("CrossPromo");
  }

  preload(): void {
    if (!this.textures.exists("hoooplanto-icon")) this.load.image("hoooplanto-icon", "hoooplanto-icon.png");
  }

  create(): void {
    const s = load();
    s.shows += 1;
    s.lastShown = Date.now();
    save(s);
    Analytics.crossPromo("shown");

    const panelH = 470;
    const cx = GAME_WIDTH / 2;
    const top = (GAME_HEIGHT - panelH) / 2;
    // Interactive backdrop so taps don't reach the lobby underneath.
    this.add.rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, GB.DARKEST, 0.6).setInteractive();
    this.add.rectangle(cx, top + panelH / 2, PANEL_W, panelH, GB.LIGHTEST).setStrokeStyle(4, GB.DARKEST);
    const text = (y: number, str: string, size: number, color = "#16170f"): void => {
      this.add
        .text(cx, y, str, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, color, align: "center", lineSpacing: 8 })
        .setOrigin(0.5);
    };
    text(top + 44, "ALSO FROM US", 16);
    if (this.textures.exists("hoooplanto-icon")) {
      this.add.rectangle(cx, top + 140, 132, 132, GB.DARKEST);
      this.add.image(cx, top + 140, "hoooplanto-icon").setDisplaySize(124, 124);
    }
    text(top + 236, "HOOOPLANTO", 14);
    text(top + 280, "A RING-TOSS ADVENTURE\nUNDER THE SEA. FREE.", 10, "#545a41");

    createButton(
      this,
      cx,
      top + 352,
      "GET IT",
      () => {
        const st = load();
        st.tapped = true;
        save(st);
        Analytics.crossPromo("tapped");
        this.scene.stop();
        void openHoooplanto();
      },
      { width: BUTTON_W }
    );
    createButton(this, cx, top + 422, "NOT NOW", () => this.scene.stop(), { width: BUTTON_W });
  }

  /** Android back button: same as NOT NOW. */
  handleBack(): boolean {
    this.scene.stop();
    return true;
  }
}
