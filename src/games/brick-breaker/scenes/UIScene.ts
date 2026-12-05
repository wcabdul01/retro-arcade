import Phaser from "phaser";
import { FONT_FAMILY } from "../../../config/AppConfig";
import { HUD_ROW_Y, PLAYFIELD_X, PLAYFIELD_WIDTH } from "../../../ui/controlLayout";
import { EventBus } from "../../../systems/EventBus";
import { BB_EVENTS } from "../systems/events";
import { ScoreManager } from "../systems/ScoreManager";

interface UISceneData {
  scoreManager: ScoreManager;
}

export class UIScene extends Phaser.Scene {
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;

  constructor() {
    super("BrickBreaker.UI");
  }

  create(data: UISceneData): void {
    const sm = data.scoreManager;
    // One row above the playfield, the same in every arcade game:
    // score on the left, level in the middle, lives on the right.
    const style = { fontFamily: FONT_FAMILY, fontSize: "10px", color: "#16170f" };
    this.scoreText = this.add.text(PLAYFIELD_X, HUD_ROW_Y, `Score: ${sm.score}`, style).setOrigin(0, 0.5);
    this.levelText = this.add
      .text(PLAYFIELD_X + PLAYFIELD_WIDTH / 2, HUD_ROW_Y, `Level ${sm.levelIndex + 1}`, style)
      .setOrigin(0.5);
    this.livesText = this.add.text(PLAYFIELD_X + PLAYFIELD_WIDTH, HUD_ROW_Y, `Lives: ${sm.lives}`, style).setOrigin(1, 0.5);

    EventBus.on(BB_EVENTS.SCORE_CHANGED, this.onScore, this);
    EventBus.on(BB_EVENTS.LIVES_CHANGED, this.onLives, this);
    EventBus.on(BB_EVENTS.LEVEL_CHANGED, this.onLevel, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  private onScore = (score: number): void => {
    this.scoreText.setText(`Score: ${score}`);
  };

  private onLives = (lives: number): void => {
    this.livesText.setText(`Lives: ${lives}`);
  };

  private onLevel = (levelIndex: number): void => {
    this.levelText.setText(`Level ${levelIndex + 1}`);
  };

  private cleanup(): void {
    EventBus.off(BB_EVENTS.SCORE_CHANGED, this.onScore, this);
    EventBus.off(BB_EVENTS.LIVES_CHANGED, this.onLives, this);
    EventBus.off(BB_EVENTS.LEVEL_CHANGED, this.onLevel, this);
  }
}
