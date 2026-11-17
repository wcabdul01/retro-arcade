import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { AppUpdate } from "../systems/AppUpdate";

const PANEL_W = 380;
const PANEL_H = 330;

/** "New version available" card over the lobby (Play build only). UPDATE
 * opens Google Play's own update screen; LATER hides it until a newer
 * version than this one comes out. */
export class UpdateScene extends Phaser.Scene {
  constructor() {
    super("Update");
  }

  create(): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const top = cy - PANEL_H / 2;
    this.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, GB.DARKEST, 0.55).setInteractive();
    this.add.rectangle(cx, cy, PANEL_W, PANEL_H, GB.LIGHTEST).setStrokeStyle(4, GB.DARKEST);
    const text = (y: number, s: string, size: number): void => {
      this.add
        .text(cx, y, s, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, color: "#16170f", align: "center", lineSpacing: 8 })
        .setOrigin(0.5);
    };
    text(top + 50, "UPDATE AVAILABLE", 16);
    text(top + 112, "GET THE LATEST GAMES\nAND FIXES FROM GOOGLE PLAY", 11);
    createButton(this, cx, top + 200, "UPDATE NOW", () => {
      void AppUpdate.start();
      this.scene.stop();
    });
    createButton(this, cx, top + 270, "LATER", () => this.later());
  }

  private later(): void {
    void AppUpdate.dismiss();
    this.scene.stop();
  }

  /** Android back button: same as LATER. */
  handleBack(): boolean {
    this.later();
    return true;
  }
}
