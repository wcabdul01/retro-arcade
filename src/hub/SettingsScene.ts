import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { Settings } from "../systems/Settings";
import { sfx } from "../systems/SoundManager";
import { vibrate } from "../systems/Haptics";
import { ImpactStyle } from "@capacitor/haptics";
import { canOpenStorePage, openFeedbackEmail, openPrivacyPolicy, openSocialPage, openStorePage } from "../systems/Store";
import { AD_FREE_CHANGED, Purchases } from "../systems/Purchases";
import { AdsManager } from "../systems/AdsManager";
import { EventBus } from "../systems/EventBus";
import { Reminders } from "../systems/Reminders";

const ROW_STEP = 70;
const PANEL_WIDTH = 300;
const TITLE_SPACE = 100;
const STATUS_SPACE = 70;

interface SettingsSceneData {
  message?: string;
}

export class SettingsScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private busy = false;

  constructor() {
    super("Settings");
  }

  create(data: SettingsSceneData): void {
    this.busy = false;
    const canBuy = Purchases.isSupported && !AdsManager.isAdFree;
    const showPrivacy = AdsManager.privacyOptionsRequired;
    const rowCount =
      8 +
      (Reminders.isSupported ? 1 : 0) +
      (canBuy ? 1 : 0) +
      (showPrivacy ? 1 : 0) +
      (canOpenStorePage() ? 1 : 0) +
      (Purchases.isSupported ? 1 : 0);
    // With every optional row showing, the rows close up a little so the panel still fits the screen.
    const step = Math.min(ROW_STEP, Math.floor((GAME_HEIGHT - 40 - TITLE_SPACE - STATUS_SPACE) / rowCount));
    const panelHeight = TITLE_SPACE + rowCount * step + STATUS_SPACE;
    const centerY = GAME_HEIGHT / 2;
    const top = centerY - panelHeight / 2;

    // Interactive so taps on the backdrop don't reach the Hub/Pause scene below.
    this.add.rectangle(GAME_WIDTH / 2, centerY, GAME_WIDTH, GAME_HEIGHT, GB.LIGHTEST, 0.98).setInteractive();
    this.add.rectangle(GAME_WIDTH / 2, centerY, PANEL_WIDTH, panelHeight, GB.LIGHT).setStrokeStyle(4, GB.DARKEST);

    const title = this.add
      .text(GAME_WIDTH / 2, top + 50, "SETTINGS", { fontFamily: FONT_FAMILY, fontSize: "18px", color: "#16170f" })
      .setOrigin(0.5)
      .setInteractive();
    // Hidden: 7 quick taps on the title mark this phone as the owner's test
    // phone, so it never shows (or gets tapped on) a live ad. See AdsManager.
    let titleTaps: number[] = [];
    title.on("pointerdown", () => {
      const now = this.time.now;
      titleTaps = titleTaps.filter((t) => now - t < 4_000);
      titleTaps.push(now);
      if (titleTaps.length < 7) return;
      titleTaps = [];
      const on = !AdsManager.isTesterPhone;
      AdsManager.setTesterPhone(on);
      this.setStatus(on ? "Tester phone: no ads here. Restart the app" : "Tester phone off. Restart the app");
    });

    let y = top + TITLE_SPACE + step / 2;
    const next = () => {
      const current = y;
      y += step;
      return current;
    };

    this.createToggle(
      next(),
      "SOUND",
      () => Settings.soundEnabled,
      () => Settings.setSoundEnabled(!Settings.soundEnabled)
    );

    this.createToggle(
      next(),
      "VIBRATION",
      () => Settings.vibrationEnabled,
      () => {
        Settings.setVibrationEnabled(!Settings.vibrationEnabled);
        if (Settings.vibrationEnabled) vibrate(ImpactStyle.Light);
      }
    );

    this.createCycleControl(next(), "CONTRAST", () => `${Settings.contrastPercent}%`, () => Settings.cycleContrast());

    // Daily challenge and streak reminders (phone notifications).
    if (Reminders.isSupported) {
      this.createToggle(
        next(),
        "REMINDERS",
        () => Reminders.enabled,
        () => void Reminders.setEnabled(!Reminders.enabled)
      );
    }

    // Left-handed layout swaps the D-pad and the action buttons. A game
    // already open picks it up the next time it starts.
    this.createCycleControl(
      next(),
      "HAND",
      () => (Settings.leftHanded ? "LEFT" : "RIGHT"),
      () => {
        Settings.setLeftHanded(!Settings.leftHanded);
        this.setStatus("Controls move next game");
      }
    );

    // One-time purchase; hidden once owned (and on iOS/web, which have no ads).
    if (canBuy) {
      // Opens the same No Ads offer as the lobby badge.
      const button = createButton(this, GAME_WIDTH / 2, next(), this.removeAdsLabel(), () => this.scene.launch("RemoveAds", { source: "settings" }));
      const label = button.getData("label") as Phaser.GameObjects.Text;
      // The store price usually arrives a moment after launch.
      if (!Purchases.priceLabel) {
        this.time.delayedCall(2_000, () => {
          if (label.active) label.setText(this.removeAdsLabel());
        });
      }
    }

    // EEA/UK/CH players can change their Google consent answer here.
    if (showPrivacy) {
      createButton(this, GAME_WIDTH / 2, next(), "AD PRIVACY", () => void AdsManager.showPrivacyOptions());
    }

    // Web builds have no store listing to open, so RATE only shows on native.
    if (canOpenStorePage()) {
      createButton(this, GAME_WIDTH / 2, next(), "RATE THIS APP", () => {
        void openStorePage();
      });
    }

    createButton(this, GAME_WIDTH / 2, next(), "SEND FEEDBACK", () => {
      void openFeedbackEmail();
    });

    // The game's Facebook page and Instagram, side by side in one row.
    const socialY = next();
    createButton(this, GAME_WIDTH / 2 - 67, socialY, "FACEBOOK", () => void openSocialPage("facebook", "settings"), { width: 126 });
    createButton(this, GAME_WIDTH / 2 + 67, socialY, "INSTAGRAM", () => void openSocialPage("instagram", "settings"), { width: 126 });

    createButton(this, GAME_WIDTH / 2, next(), "PRIVACY POLICY", () => {
      void openPrivacyPolicy();
    });

    // Gets Remove Ads back after a reinstall or on a new phone (also checked
    // automatically at launch).
    if (Purchases.isSupported) {
      createButton(this, GAME_WIDTH / 2, next(), "RESTORE PURCHASES", () => void this.restore());
    }

    createButton(this, GAME_WIDTH / 2, next(), "BACK", () => {
      this.scene.stop();
    });

    this.status = this.add
      .text(GAME_WIDTH / 2, top + panelHeight - STATUS_SPACE / 2 - 4, data?.message ?? "", {
        fontFamily: FONT_FAMILY,
        fontSize: "9px",
        color: "#16170f",
        align: "center",
        lineSpacing: 6,
        wordWrap: { width: PANEL_WIDTH - 40 },
      })
      .setOrigin(0.5);

    // A purchase, restore or refund redraws the panel (adds/removes REMOVE ADS).
    const onAdFreeChanged = (owned: boolean) => {
      this.scene.restart({ message: owned ? "ADS REMOVED. THANK YOU!" : "" });
    };
    EventBus.on(AD_FREE_CHANGED, onAdFreeChanged);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => EventBus.off(AD_FREE_CHANGED, onAdFreeChanged));
  }

  /** Android back button: same as BACK. */
  handleBack(): boolean {
    this.scene.stop();
    return true;
  }

  private removeAdsLabel(): string {
    return Purchases.priceLabel ? `REMOVE ADS ${Purchases.priceLabel}` : "REMOVE ADS";
  }

  private setStatus(message: string): void {
    if (this.status.active) this.status.setText(message.toUpperCase());
  }

  private async restore(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.setStatus("Checking...");
    const { owned, checked } = await Purchases.restore(this.registry, true);
    this.busy = false;
    this.setStatus(owned ? "Ads removed" : checked ? "No purchases found" : "Store unavailable, try later");
  }

  private createToggle(y: number, label: string, getValue: () => boolean, onToggle: () => void): void {
    const width = 260;
    const height = 56;
    const bg = this.add
      .rectangle(GAME_WIDTH / 2, y, width, height, GB.DARK)
      .setStrokeStyle(4, GB.DARKEST)
      .setInteractive({ useHandCursor: true });

    const text = this.add
      .text(GAME_WIDTH / 2, y, `${label}: ${getValue() ? "ON" : "OFF"}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "11px",
        color: "#abb18c",
      })
      .setOrigin(0.5);

    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      onToggle();
      sfx.select();
      text.setText(`${label}: ${getValue() ? "ON" : "OFF"}`);
    });
  }

  private createCycleControl(y: number, label: string, getValue: () => string, onCycle: () => void): void {
    const width = 260;
    const height = 56;
    const bg = this.add
      .rectangle(GAME_WIDTH / 2, y, width, height, GB.DARK)
      .setStrokeStyle(4, GB.DARKEST)
      .setInteractive({ useHandCursor: true });

    const text = this.add
      .text(GAME_WIDTH / 2, y, `${label}: ${getValue()}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "11px",
        color: "#abb18c",
      })
      .setOrigin(0.5);

    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      onCycle();
      sfx.select();
      text.setText(`${label}: ${getValue()}`);
    });
  }
}
