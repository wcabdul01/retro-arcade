import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { openSocialPage } from "../systems/Store";
import { Settings } from "../systems/Settings";
import { shouldShowFollow } from "../systems/reviewPrompt";
import { Analytics } from "../systems/Analytics";

const PANEL_W = 400;
const BUTTON_W = 300;
const BUTTON_GAP = 72;

/** True when the lobby should show the card now (see reviewPrompt.ts). */
export function followDue(): boolean {
  return shouldShowFollow(Settings.gamesCompleted, Settings.followShown, Settings.followDone);
}

/**
 * "Follow Retro Arcade" card over the lobby: FACEBOOK and INSTAGRAM open the
 * game's pages (Settings has the same two buttons). Opening either one ends
 * the card for good; NOT NOW lets it come back once, much later.
 */
export class FollowScene extends Phaser.Scene {
  constructor() {
    super("Follow");
  }

  create(): void {
    Settings.recordFollowShown();
    Analytics.followCardShown();
    const panelH = 200 + 3 * BUTTON_GAP;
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
    text(top + 48, "FOLLOW RETRO ARCADE", 16);
    text(top + 120, "NEW GAMES, HIGH-SCORE\nCHALLENGES AND NEWS\nON FACEBOOK AND INSTAGRAM.", 10, "#545a41");

    let y = top + 200;
    createButton(this, cx, y, "FACEBOOK", () => this.finish("facebook"), { width: BUTTON_W });
    y += BUTTON_GAP;
    createButton(this, cx, y, "INSTAGRAM", () => this.finish("instagram"), { width: BUTTON_W });
    y += BUTTON_GAP;
    createButton(this, cx, y, "NOT NOW", () => this.close(), { width: BUTTON_W });
  }

  private finish(page: "facebook" | "instagram"): void {
    Settings.markFollowDone();
    this.scene.stop();
    void openSocialPage(page, "card");
  }

  private close(): void {
    Analytics.followCardClosed();
    this.scene.stop();
  }

  /** Android back button: same as NOT NOW. */
  handleBack(): boolean {
    this.close();
    return true;
  }
}
