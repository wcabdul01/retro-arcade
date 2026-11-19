import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { canShare, shareApp } from "../ui/addGameOverExtras";
import { canOpenStorePage, openStorePage } from "../systems/Store";
import { Settings } from "../systems/Settings";
import { shouldShowRateShare } from "../systems/reviewPrompt";

const PANEL_W = 400;
const BUTTON_W = 300;
const BUTTON_GAP = 72;

/** True when the lobby should show the card now (see reviewPrompt.ts). */
export function rateShareDue(): boolean {
  if (!canOpenStorePage() && !canShare()) return false;
  return shouldShowRateShare(Settings.gamesCompleted, Settings.rateShareShown, Settings.rateShareDone);
}

/**
 * "Thanks for playing" card over the lobby: RATE opens the store page,
 * SHARE sends friends a picture and the store link. Either one ends the card
 * for good; NOT NOW lets it come back once, much later (reviewPrompt.ts).
 * No question about the player's opinion comes first (Play's review policy).
 */
export class RateShareScene extends Phaser.Scene {
  constructor() {
    super("RateShare");
  }

  create(): void {
    Settings.recordRateShareShown();
    const rate = canOpenStorePage();
    const share = canShare();
    const buttons = (rate ? 1 : 0) + (share ? 1 : 0) + 1;
    const panelH = 200 + buttons * BUTTON_GAP;
    const cx = GAME_WIDTH / 2;
    const top = (GAME_HEIGHT - panelH) / 2;

    // Interactive backdrop so taps don't reach the lobby underneath.
    this.add.rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, GB.DARKEST, 0.6).setInteractive();
    this.add.rectangle(cx, top + panelH / 2, PANEL_W, panelH, GB.LIGHTEST).setStrokeStyle(4, GB.DARKEST);
    const text = (y: number, s: string, size: number, color = "#16170f"): void => {
      this.add
        .text(cx, y, s, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, color, align: "center", lineSpacing: 8 })
        .setOrigin(0.5);
    };
    text(top + 48, "THANKS FOR PLAYING!", 16);
    text(top + 120, "A RATING HELPS OTHER\nPLAYERS FIND RETRO ARCADE.\nFRIENDS PLAY FREE TOO.", 10, "#545a41");

    let y = top + 200;
    if (rate) {
      createButton(this, cx, y, "RATE THE GAME", () => this.finish(() => openStorePage()), { width: BUTTON_W });
      y += BUTTON_GAP;
    }
    if (share) {
      createButton(this, cx, y, "SHARE WITH FRIENDS", () => this.finish(() => shareApp()), { width: BUTTON_W });
      y += BUTTON_GAP;
    }
    createButton(this, cx, y, "NOT NOW", () => this.scene.stop(), { width: BUTTON_W });
  }

  private finish(action: () => Promise<void>): void {
    Settings.markRateShareDone();
    this.scene.stop();
    void action();
  }

  /** Android back button: same as NOT NOW. */
  handleBack(): boolean {
    this.scene.stop();
    return true;
  }
}
