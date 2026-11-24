import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { AdsManager } from "../systems/AdsManager";

interface PauseSceneData {
  returnSceneKey: string;
  uiSceneKey?: string;
}

export class PauseScene extends Phaser.Scene {
  private pauseData!: PauseSceneData;
  private exiting = false;
  /** Objects of the pause card and of the "leave game?" card (one shows at a time). */
  private pauseItems: Phaser.GameObjects.GameObject[] = [];
  private confirmItems: Phaser.GameObjects.GameObject[] = [];

  private resume(): void {
    if (this.exiting) return;
    AdsManager.hideBanner();
    this.scene.resume(this.pauseData.returnSceneKey);
    this.scene.stop();
  }

  /** Android back button: closes "leave game?", otherwise same as RESUME. */
  handleBack(): boolean {
    if (this.confirmItems.length) this.closeConfirm();
    else this.resume();
    return true;
  }

  private showItems(items: Phaser.GameObjects.GameObject[], on: boolean): void {
    for (const o of items) {
      (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(on);
      if (o.input) o.input.enabled = on;
    }
  }

  private leaveGame(): void {
    if (this.exiting) return;
    this.exiting = true;
    AdsManager.hideBanner();
    AdsManager.showInterstitial(() => {
      this.scene.stop(this.pauseData.returnSceneKey);
      if (this.pauseData.uiSceneKey) this.scene.stop(this.pauseData.uiSceneKey);
      this.scene.stop();
      this.scene.start("Hub");
    });
  }

  /** MAIN MENU ends the game in progress, so ask first (before any ad). */
  private openConfirm(): void {
    if (this.exiting || this.confirmItems.length) return;
    this.showItems(this.pauseItems, false);
    const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    const before = this.children.list.length;
    this.add
      .text(cx, cy - 95, "LEAVE GAME?", { fontFamily: FONT_FAMILY, fontSize: "20px", color: "#16170f" })
      .setOrigin(0.5);
    this.add
      .text(cx, cy - 25, "YOUR SCORE SO FAR\nWILL BE LOST.", { fontFamily: FONT_FAMILY, fontSize: "10px", color: "#16170f", align: "center", lineSpacing: 10 })
      .setOrigin(0.5);
    // LEAVE is above and KEEP PLAYING sits where MAIN MENU was, so a double
    // tap keeps the game; LEAVE also ignores taps for a moment after opening.
    const openedAt = this.time.now;
    createButton(this, cx, cy + 55, "LEAVE", () => {
      if (this.time.now - openedAt > 350) this.leaveGame();
    });
    createButton(this, cx, cy + 125, "KEEP PLAYING", () => this.closeConfirm());
    this.confirmItems = this.children.list.slice(before);
  }

  private closeConfirm(): void {
    for (const o of this.confirmItems) o.destroy();
    this.confirmItems = [];
    this.showItems(this.pauseItems, true);
  }

  constructor() {
    super("Pause");
  }

  create(data: PauseSceneData): void {
    this.pauseData = data;
    this.exiting = false;
    this.pauseItems = [];
    this.confirmItems = [];
    // No banner here: on cheap phones drawing it over the paused game stalled
    // the screen, and players could not tap RESUME (1.6.0 reviews).

    const centerY = GAME_HEIGHT / 2;

    this.add.rectangle(GAME_WIDTH / 2, centerY, GAME_WIDTH, GAME_HEIGHT, GB.DARKEST, 0.55);

    this.add
      .rectangle(GAME_WIDTH / 2, centerY + 10, 300, 340, GB.LIGHTEST)
      .setStrokeStyle(4, GB.DARKEST);

    const before = this.children.list.length;
    this.add
      .text(GAME_WIDTH / 2, centerY - 95, "PAUSED", { fontFamily: FONT_FAMILY, fontSize: "20px", color: "#16170f" })
      .setOrigin(0.5);

    createButton(this, GAME_WIDTH / 2, centerY - 15, "RESUME", () => this.resume());

    createButton(this, GAME_WIDTH / 2, centerY + 125, "MAIN MENU", () => this.openConfirm());

    createButton(this, GAME_WIDTH / 2, centerY + 55, "SETTINGS", () => {
      this.scene.launch("Settings");
    });
    // Order: RESUME, SETTINGS, MAIN MENU (the one that ends the game last).
    // No EXIT here: it closed the app on a mis-tap.
    // MAIN MENU leaves the game; the lobby has EXIT.
    this.pauseItems = this.children.list.slice(before);
  }
}
