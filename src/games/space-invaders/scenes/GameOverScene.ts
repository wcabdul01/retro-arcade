import Phaser from "phaser";
import { GAME_WIDTH, FONT_FAMILY, COLORS } from "../../../config/AppConfig";
import { createButton } from "../../../ui/createButton";
import { addGameOverExtras } from "../../../ui/addGameOverExtras";
import { centerResult } from "../../../ui/centerResult";
import { AdsManager } from "../../../systems/AdsManager";
import { leaveOnce } from "../../../ui/leaveOnce";

interface GameOverData {
  score: number;
  highScore: number;
  wave: number;
  continued?: boolean;
}

export class GameOverScene extends Phaser.Scene {
  private continuing = false;

  constructor() {
    super("SpaceInvaders.GameOver");
  }

  create(data: GameOverData): void {
    this.continuing = false;
    this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
    this.add
      .text(GAME_WIDTH / 2, 220, "GAME OVER", { fontFamily: FONT_FAMILY, fontSize: "20px", color: "#16170f" })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, 280, `Score: ${data.score}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "12px",
        color: "#16170f",
      })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, 312, `High Score: ${data.highScore}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "10px",
        color: "#545a41",
      })
      .setOrigin(0.5);

    let nextY = 420;
    // One continue per run (free for Remove Ads owners).
    if (!data.continued) {
      const adText = this.add
        .text(GAME_WIDTH / 2, nextY - 34, "", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#545a41" })
        .setOrigin(0.5);
      createButton(this, GAME_WIDTH / 2, nextY, AdsManager.isAdFree ? "Continue" : "Watch Ad: Continue", () => {
        if (this.continuing) return;
        this.continuing = true;
        if (!AdsManager.isAdFree) adText.setText("Loading ad...");
        AdsManager.showRewarded(
          "continue",
          () => {
            if (!this.sys.isActive()) return; // player already left this screen
            this.scene.start("SpaceInvaders.Game", { score: data.score, wave: data.wave, lives: 1, continued: true });
          },
          () => {
            this.continuing = false;
            adText.setText("Ad not available right now");
          }
        );
      });
      nextY += 70;
    }

    createButton(this, GAME_WIDTH / 2, nextY, "Play Again", () => {
      leaveOnce(this, (done) => AdsManager.showBreak(done), () => this.scene.start("SpaceInvaders.Game", {}));
    });
    createButton(this, GAME_WIDTH / 2, nextY + 70, "Main Menu", () => {
      leaveOnce(this, (done) => void AdsManager.showInterstitial(done), () => this.scene.start("Hub"));
    });
    addGameOverExtras(this, "space-invaders", data.score, nextY + 140, undefined, !data.continued);
    centerResult(this);
  }
}
