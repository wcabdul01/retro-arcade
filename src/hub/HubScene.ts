import Phaser from "phaser";
import { Analytics } from "../systems/Analytics";
import { GB, COLORS, FONT_FAMILY, GAME_WIDTH, GAME_HEIGHT, CONTENT_MARGIN } from "../config/AppConfig";
import { GAMES } from "./gameRegistry";
import type { SaveData } from "../platform";
import { sfx } from "../systems/SoundManager";
import { AdsManager } from "../systems/AdsManager";
import { EventBus } from "../systems/EventBus";
import { SAVE_DATA_CHANGED } from "../systems/CloudSave";
import { AD_FREE_CHANGED, Purchases } from "../systems/Purchases";
import { createButton } from "../ui/createButton";
import { drawGearIcon, drawNoAdsIcon } from "../ui/icons";
import { canExitApp, exitApp } from "../platform/exitApp";
import { Stats } from "../systems/Stats";
import { AppUpdate } from "../systems/AppUpdate";
import { rateShareDue } from "./RateShareScene";
import { followDue } from "./FollowScene";
import { crossPromoDue } from "./CrossPromoScene";
import { gameYAboveScreenBottom } from "../platform/responsiveScale";
import { Capacitor } from "@capacitor/core";

const TILE_WIDTH = 210;
// 16 games in 8 rows on one screen (1.7.0): tiles are 84 tall with a 10 gap.
const TILE_HEIGHT = 84;
const GAP = 10;
const COLS = 2;
const EXIT_BUTTON_HEIGHT = 56;
const SETTINGS_BUTTON_SIZE = 40;
// Corner buttons are drawn 40 units square but accept touches over 60.
const CORNER_HIT = {
  hitArea: new Phaser.Geom.Rectangle(-10, -10, SETTINGS_BUTTON_SIZE + 20, SETTINGS_BUTTON_SIZE + 20),
  hitAreaCallback: Phaser.Geom.Rectangle.Contains,
  useHandCursor: true,
};

// Layout block is authored top-anchored (title -> subtitle -> tile grid ->
// exit button), then shifted as a whole so it sits vertically centered in
// the canvas instead of hugging the top with empty space below. The settings
// gear sits in the top-right corner, where games put their pause button.
const TITLE_Y = 66;
const TITLE_BLOCK_HEIGHT = 60; // two 22px lines + line spacing
const SUBTITLE_Y = 122;
const GRID_TOP = 150;
const GRID_ROWS = Math.ceil(GAMES.length / COLS);
const GRID_BOTTOM = GRID_TOP + GRID_ROWS * (TILE_HEIGHT + GAP) - GAP;
const EXIT_GAP = 34;
const EXIT_Y = GRID_BOTTOM + EXIT_GAP + EXIT_BUTTON_HEIGHT / 2;

const CONTENT_TOP = TITLE_Y - TITLE_BLOCK_HEIGHT / 2;
const CONTENT_BOTTOM = EXIT_Y + EXIT_BUTTON_HEIGHT / 2;
const CENTERED_OFFSET_Y = (GAME_HEIGHT - (CONTENT_BOTTOM - CONTENT_TOP)) / 2 - CONTENT_TOP;
// The banner ad is drawn by the native side over the bottom of the screen
// (50dp tall). Buttons stay at least this far above it, in CSS px.
const BANNER_HEIGHT_PX = 50;
const BANNER_CLEARANCE_PX = 18;

// A game flagged isNew shows a NEW tag for this long, counted from the first
// time this phone opened a version of the app that has the game.
const NEW_TAG_DAYS = 30;

function isStillNew(gameId: string): boolean {
  try {
    const key = `ra-new-since-${gameId}`;
    let since = Number(localStorage.getItem(key));
    if (!since) {
      since = Date.now();
      localStorage.setItem(key, String(since));
    }
    return Date.now() - since < NEW_TAG_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

// Banners were taken out in 1.6.1 (they stalled cheap phones). Turning this
// back on restores the room the lobby leaves for one.
const BANNERS_ON = false;

/** Vertical shift for the whole lobby block: centred, but moved up when the
 * banner ad would otherwise sit on or too near the EXIT button. */
function layoutOffsetY(): number {
  // Banners are off for now (1.6.1), so the lobby is simply centred.
  if (!BANNERS_ON || !Capacitor.isNativePlatform() || AdsManager.isAdFree) return CENTERED_OFFSET_Y;
  const limit = gameYAboveScreenBottom(BANNER_HEIGHT_PX + BANNER_CLEARANCE_PX);
  const highest = CONTENT_MARGIN - CONTENT_TOP + 4;
  return Math.max(highest, Math.min(CENTERED_OFFSET_Y, limit - CONTENT_BOTTOM));
}

export class HubScene extends Phaser.Scene {
  constructor() {
    super("Hub");
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
    // No banner for now (1.6.1): on cheap phones banners over the game
    // stalled the screen and taps were lost. Hide one left from 1.6.0.
    void AdsManager.hideBanner();
    const OFFSET_Y = layoutOffsetY();
    const saveData = this.registry.get("saveData") as SaveData | undefined;

    this.add
      .text(GAME_WIDTH / 2, TITLE_Y + OFFSET_Y, "RETRO\nARCADE", {
        fontFamily: FONT_FAMILY,
        fontSize: "22px",
        color: "#16170f",
        align: "center",
        lineSpacing: 6,
      })
      .setOrigin(0.5);

    this.createDailyStrip(SUBTITLE_Y + OFFSET_Y);

    const totalGridWidth = COLS * TILE_WIDTH + (COLS - 1) * GAP;
    const startX = (GAME_WIDTH - totalGridWidth) / 2 + TILE_WIDTH / 2;

    GAMES.forEach((game, index) => {
      const col = index % COLS;
      const row = Math.floor(index / COLS);
      const x = startX + col * (TILE_WIDTH + GAP);
      const y = GRID_TOP + OFFSET_Y + row * (TILE_HEIGHT + GAP) + TILE_HEIGHT / 2;
      const highScore = saveData?.highScores[game.id];

      const showNew = game.isNew === true && isStillNew(game.id);
      this.createTile(x, y, game.title, game.tagline, highScore, game.bestLabel ?? "BEST", showNew, () => {
        Analytics.gameOpened(game.id);
        // Games with their own title screen go straight in.
        if (game.ownTitle) {
          Purchases.noteGamePlayed();
          void AdsManager.hideBanner();
          this.scene.start(game.entryScene);
          return;
        }
        this.scene.start("Intro", {
          title: game.title,
          tagline: game.tagline,
          nextScene: game.entryScene,
        });
      });
    });

    this.createSettingsButton();
    this.createNoAdsBadge();

    // Redraw when the cloud save brings back high scores, or a purchase,
    // restore or refund adds/removes the NO ADS badge.
    const redraw = () => this.scene.restart();
    EventBus.on(SAVE_DATA_CHANGED, redraw);
    EventBus.on(AD_FREE_CHANGED, redraw);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      EventBus.off(SAVE_DATA_CHANGED, redraw);
      EventBus.off(AD_FREE_CHANGED, redraw);
    });

    // A newer version on Play comes first; otherwise, now and then (see
    // Purchases.shouldOffer), the No Ads offer.
    void AppUpdate.shouldOffer().then((offer) => {
      if (offer && this.scene.isActive() && !this.scene.isActive("RemoveAds") && !this.scene.isActive("RateShare") && !this.scene.isActive("Follow")) this.scene.launch("Update");
    });
    // The thanks-for-playing card (rate and share) takes its turn before the
    // No Ads offer; only one of them on a lobby visit.
    const noOtherCard = (): boolean =>
      this.scene.isActive() && !["Settings", "Stats", "Update", "RemoveAds", "RateShare", "Follow", "CrossPromo"].some((k) => this.scene.isActive(k));
    if (rateShareDue()) {
      this.time.delayedCall(600, () => {
        if (noOtherCard()) this.scene.launch("RateShare");
      });
    } else if (followDue()) {
      // "Follow Retro Arcade" (Facebook and Instagram), see FollowScene.
      this.time.delayedCall(600, () => {
        if (noOtherCard()) this.scene.launch("Follow");
      });
    } else if (Purchases.shouldOffer()) {
      this.time.delayedCall(500, () => {
        if (noOtherCard()) this.scene.launch("RemoveAds");
      });
    } else if (crossPromoDue()) {
      // "Also from us: Hoooplanto" (CrossPromoScene): at most once a day.
      this.time.delayedCall(600, () => {
        if (noOtherCard()) this.scene.launch("CrossPromo");
      });
    }

    if (canExitApp()) {
      createButton(this, GAME_WIDTH / 2, EXIT_Y + OFFSET_Y, "EXIT", () => {
        exitApp(() => {
          // Web fallback: window.close() already attempted; nothing else to do here.
        });
      });
    }
  }

  /** Strip under the title: today's challenge. Tap for the challenge and
   * the player's record (StatsScene). */
  private createDailyStrip(y: number): void {
    const daily = Stats.today();
    const done = Stats.isDailyDone();
    const label = done
      ? `TODAY: ${daily.title.toUpperCase()} - DONE`
      : `TODAY: ${daily.title.toUpperCase()} ${daily.target}+`;
    const bg = this.add
      .rectangle(GAME_WIDTH / 2, y, 432, 24, done ? GB.LIGHT : GB.DARK)
      .setStrokeStyle(2, GB.DARKEST)
      .setInteractive({
        hitArea: new Phaser.Geom.Rectangle(0, -8, 432, 40),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      });
    this.add
      .text(GAME_WIDTH / 2, y + 1, label, { fontFamily: FONT_FAMILY, fontSize: "9px", color: done ? "#16170f" : "#abb18c" })
      .setOrigin(0.5);
    bg.on("pointerdown", () => {
      sfx.select();
      this.scene.launch("Stats");
    });
  }

  /** Gear button in the top-right corner; Settings also holds Remove Ads. */
  private createSettingsButton(): void {
    const x = GAME_WIDTH - CONTENT_MARGIN - SETTINGS_BUTTON_SIZE / 2;
    const y = CONTENT_MARGIN + SETTINGS_BUTTON_SIZE / 2;
    const bg = this.add
      .rectangle(x, y, SETTINGS_BUTTON_SIZE, SETTINGS_BUTTON_SIZE, GB.DARK)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive(CORNER_HIT);
    drawGearIcon(this, x, y, 24);
    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      sfx.select();
      this.scene.launch("Settings");
    });
  }

  /** NO ADS badge in the top-left corner, opposite the gear; opens the offer. */
  private createNoAdsBadge(): void {
    if (!Purchases.isSupported || AdsManager.isAdFree) return;
    const x = CONTENT_MARGIN + SETTINGS_BUTTON_SIZE / 2;
    const y = CONTENT_MARGIN + SETTINGS_BUTTON_SIZE / 2;
    const bg = this.add
      .rectangle(x, y, SETTINGS_BUTTON_SIZE, SETTINGS_BUTTON_SIZE, GB.DARK)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive(CORNER_HIT);
    // "AD" rather than "ADS": three letters are unreadable this small.
    drawNoAdsIcon(this, x, y, 16, { fill: GB.DARK, ink: GB.LIGHTEST, text: "#abb18c" }, "AD");
    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      sfx.select();
      this.scene.launch("RemoveAds", { source: "badge" });
    });
  }

  private createTile(
    x: number,
    y: number,
    title: string,
    tagline: string,
    highScore: number | undefined,
    bestLabel: string,
    showNew: boolean,
    onClick: () => void
  ): void {
    const bg = this.add
      .rectangle(x, y, TILE_WIDTH, TILE_HEIGHT, GB.LIGHT)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive({ useHandCursor: true });

    this.add
      .text(x, y - 23, title.toUpperCase(), {
        fontFamily: FONT_FAMILY,
        fontSize: "11px",
        color: "#16170f",
        align: "center",
        wordWrap: { width: TILE_WIDTH - 28 },
      })
      .setOrigin(0.5);

    this.add
      .text(x, y + 1, tagline, {
        fontFamily: FONT_FAMILY,
        fontSize: "8px",
        color: "#16170f",
        align: "center",
        lineSpacing: 4,
        wordWrap: { width: TILE_WIDTH - 20 },
      })
      .setOrigin(0.5);

    if (highScore !== undefined && highScore > 0) {
      this.add
        .text(x, y + TILE_HEIGHT / 2 - 12, bestLabel === "BEST" ? `BEST ${highScore}` : `${highScore} ${bestLabel}`, {
          fontFamily: FONT_FAMILY,
          fontSize: "8px",
          color: "#16170f",
        })
        .setOrigin(0.5);
    }

    // NEW tag in the bottom-right corner, inside the tile border and clear
    // of the title, tagline and score line.
    if (showNew) {
      const tagX = x + TILE_WIDTH / 2 - 26;
      const tagY = y + TILE_HEIGHT / 2 - 15;
      this.add.rectangle(tagX, tagY, 36, 16, GB.DARKEST);
      this.add
        .text(tagX + 1, tagY + 1, "NEW", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#abb18c" })
        .setOrigin(0.5);
    }

    bg.on("pointerover", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerout", () => bg.setFillStyle(GB.LIGHT));
    bg.on("pointerdown", () => {
      sfx.select();
      onClick();
    });
  }
}
