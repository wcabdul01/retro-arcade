import Phaser from "phaser";
import { AdsManager } from "../../../systems/AdsManager";
import { leaveOnce } from "../../../ui/leaveOnce";
import { GAME_WIDTH, FONT_FAMILY, COLORS } from "../../../config/AppConfig";
import { createButton } from "../../../ui/createButton";
import { addGameOverExtras } from "../../../ui/addGameOverExtras";
import { centerResult } from "../../../ui/centerResult";
import { addContinueButton } from "../../../ui/addContinueButton";

interface GameOverData {
  score: number;
  highScore: number;
  continued?: boolean;
}

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super("InvertedTetris.GameOver");
  }

  create(data: GameOverData): void {
    this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
    this.add
      .text(GAME_WIDTH / 2, 240, "BURIED!", { fontFamily: FONT_FAMILY, fontSize: "20px", color: "#16170f" })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, 300, `SCORE ${data.score}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "12px",
        color: "#16170f",
      })
      .setOrigin(0.5);
    this.add
      .text(GAME_WIDTH / 2, 332, `BEST ${data.highScore}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "10px",
        color: "#545a41",
      })
      .setOrigin(0.5);

    // One continue per run (free for Remove Ads owners).
    let nextY = 440;
    if (!data.continued) {
      addContinueButton(this, nextY, () => this.scene.start("InvertedTetris.Game", { continueScore: data.score }));
      nextY += 70;
    }
    createButton(this, GAME_WIDTH / 2, nextY, "PLAY AGAIN", () => {
      leaveOnce(this, (done) => AdsManager.showBreak(done), () => this.scene.start("InvertedTetris.Game", {}));
    });
    createButton(this, GAME_WIDTH / 2, nextY + 70, "MAIN MENU", () => {
      leaveOnce(this, (done) => void AdsManager.showInterstitial(done), () => this.scene.start("Hub"));
    });
    addGameOverExtras(this, "inverted-tetris", data.score, nextY + 140, undefined, !data.continued);
    centerResult(this);
  }
}
