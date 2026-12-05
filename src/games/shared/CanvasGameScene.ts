import Phaser from "phaser";
import { setCanvasDim } from "../../platform/responsiveScale";
import { RENDER_SCALE, gameUnits } from "../../platform/sharpRendering";
import { ImpactStyle } from "@capacitor/haptics";
import { GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_FAMILY } from "../../config/AppConfig";
import { getPlatformAdapter, type SaveData } from "../../platform";
import { AdsManager } from "../../systems/AdsManager";
import { Settings } from "../../systems/Settings";
import { vibrate } from "../../systems/Haptics";
import { createPauseButton, PAUSE_BUTTON_X, PAUSE_BUTTON_Y } from "../../ui/createPauseButton";
import { createInfoButton } from "../../ui/createInfoButton";
import { canShare, countFinishedGame, shareScore } from "../../ui/addGameOverExtras";
import { getGameMeta, type GameId } from "../../hub/gameRegistry";
import { Stats } from "../../systems/Stats";
import { Analytics } from "../../systems/Analytics";
import { PlayServices } from "../../systems/PlayServices";
import { Reminders } from "../../systems/Reminders";
import type { Engine, EngineHooks } from "./engine";

export type EngineFactory = (canvas: HTMLCanvasElement, hooks: EngineHooks) => Engine;

// Taps on the app's pause / help buttons (top-right) must not reach the engine.
const TOP_BUTTONS_LEFT = PAUSE_BUTTON_X - 16 - 40 - 8;
const TOP_BUTTONS_BOTTOM = PAUSE_BUTTON_Y + 38;

/**
 * Hosts a canvas-drawn game engine inside Phaser. The engine draws the whole
 * 480x1040 screen onto its own canvas each frame; this scene shows that canvas
 * as a texture, forwards pointer and keyboard input, and connects the engine
 * to the app: sound and vibration settings, cups won (kept with the high
 * scores, so they sync to the cloud), interstitials, sharing, pause, help.
 */
/** Engine canvas redraw interval: about 30 a second (every 2nd frame at 60 Hz). */
const FRAME_MS = 32;

export class CanvasGameScene extends Phaser.Scene {
  private engine!: Engine;
  private texture!: Phaser.Textures.CanvasTexture;
  private leaving = false;
  private sinceDraw = 0;

  constructor(
    key: string,
    private readonly gameId: GameId,
    private readonly factory: EngineFactory
  ) {
    super(key);
  }

  create(): void {
    this.leaving = false;
    this.sinceDraw = 0;
    this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
    const texKey = `${this.scene.key}.canvas`;
    if (this.textures.exists(texKey)) this.textures.remove(texKey);
    // The engine draws at RENDER_SCALE too (it reads the canvas size), and
    // the image is shown at game-unit size.
    const tex = this.textures.createCanvas(texKey, GAME_WIDTH * RENDER_SCALE, GAME_HEIGHT * RENDER_SCALE);
    if (!tex) throw new Error("Could not create the game canvas");
    this.texture = tex;
    this.add.image(0, 0, texKey).setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT);

    this.engine = this.factory(this.texture.getSourceImage() as HTMLCanvasElement, this.hooks());
    this.engine.start();

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      const gx = gameUnits(p.x);
      const gy = gameUnits(p.y);
      if (gx >= TOP_BUTTONS_LEFT && gy <= TOP_BUTTONS_BOTTOM) return;
      this.engine.pointerDown(gx, gy, p.id);
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.engine.pointerMove(gameUnits(p.x), gameUnits(p.y), p.id);
    });
    const up = (p: Phaser.Input.Pointer): void => this.engine.pointerUp(p.id);
    this.input.on(Phaser.Input.Events.POINTER_UP, up);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, up);
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (this.engine.keyDown(e.key, e.repeat)) e.preventDefault();
    });
    this.input.keyboard?.on("keyup", (e: KeyboardEvent) => this.engine.keyUp(e.key));

    // A finger or key lifted while the pause menu is open never reaches this
    // scene, so nothing may stay "held" across a pause.
    const release = (): void => this.engine.releaseAll();
    this.events.on(Phaser.Scenes.Events.PAUSE, release);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PAUSE, release);
      this.engine.stop();
      setCanvasDim(0);
    });

    createPauseButton(this);
    const meta = getGameMeta(this.gameId);
    // "?" opens the engine's own full how-to-play screen.
    createInfoButton(this, meta.title, meta.howToPlay, () => this.engine.showHelp());
    this.drawFrame();
  }

  /** Android back button. True when the engine used it (see Engine.back). */
  handleBack(): boolean {
    return this.engine.back();
  }

  update(_time: number, delta: number): void {
    // An engine error must never stop Phaser's loop (that would freeze every
    // scene, including the pause and help cards), so it is logged and skipped.
    try {
      this.engine.update(Math.min(50, Math.max(0, delta)));
    } catch (err) {
      console.error(err);
    }
    // Drawing and uploading the full 960x2080 canvas every frame overloaded
    // the GPU on budget phones (1.6.0 ANRs: "Unresponsive GPU" on OPPO /
    // Infinix, Android 9-11). Game logic still runs every frame; the picture
    // is redrawn at most 30 times a second, which looks the same in pixel art.
    this.sinceDraw += delta;
    if (this.sinceDraw < FRAME_MS) return;
    this.sinceDraw %= FRAME_MS;
    this.drawFrame();
  }

  private drawFrame(): void {
    try {
      this.engine.render();
    } catch (err) {
      console.error(err);
    }
    this.texture.refresh();
  }

  private hooks(): EngineHooks {
    return {
      soundOn: () => Settings.soundEnabled,
      leftHanded: () => Settings.leftHanded,
      dim: (alpha) => setCanvasDim(alpha),
      buzz: (strong) => vibrate(strong ? ImpactStyle.Heavy : ImpactStyle.Light),
      matchOver: (score, show, ranked = true) => {
        // Result first; any ad waits until the player leaves the result.
        countFinishedGame();
        if (Stats.recordGame(this.gameId, score)) this.showDailyDone();
        // Leaderboards take Normal and Hard results only (Easy is farmable).
        PlayServices.afterGame(this.gameId, ranked ? score : 0);
        void Reminders.askAfterFirstGame().then(() => Reminders.reschedule());
        show();
      },
      leaveResult: (done) => void AdsManager.showInterstitial(done),
      adBreak: (done) => AdsManager.showBreak(done),
      rewarded: (onReward, onFail) => void AdsManager.showRewarded("continue", onReward, onFail),
      adFree: () => AdsManager.isAdFree,
      cups: () => (this.registry.get("saveData") as SaveData | undefined)?.highScores[this.gameId] ?? 0,
      cupWon: (total) => {
        PlayServices.cupWon();
        void this.saveCups(total);
      },
      best: () => (this.registry.get("saveData") as SaveData | undefined)?.highScores[this.gameId] ?? 0,
      saveBest: (score) => void this.saveCups(score),
      started: () => Analytics.gameStarted(this.gameId),
      played: () => Stats.played(this.gameId),
      canShare: () => canShare(),
      share: (score) => void shareScore(getGameMeta(this.gameId).title, score),
      exit: () => {
        if (this.leaving) return;
        this.leaving = true;
        void AdsManager.showInterstitial(() => this.scene.start("Hub"));
      },
    };
  }

  /** A short banner over the result when this game completed today's challenge. */
  private showDailyDone(): void {
    const streak = Stats.streak();
    const box = this.add.rectangle(GAME_WIDTH / 2, 150, 360, 64, COLORS.BACKGROUND).setStrokeStyle(4, 0x16170f).setDepth(50);
    const label = this.add
      .text(GAME_WIDTH / 2, 150, `DAILY CHALLENGE DONE!
STREAK ${streak} DAY${streak === 1 ? "" : "S"}`, {
        fontFamily: FONT_FAMILY, fontSize: "10px", color: "#16170f", align: "center", lineSpacing: 8,
      })
      .setOrigin(0.5)
      .setDepth(51);
    this.time.delayedCall(4000, () => { box.destroy(); label.destroy(); });
  }

  /** Cups won (or, for the one-touch games, the best score) are kept in this
   * game's high-score slot, which the cloud save merges by "highest wins", so
   * they follow the player to a new phone. */
  private async saveCups(total: number): Promise<void> {
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const best = Math.max(saved.highScores[this.gameId] ?? 0, total);
    const updated = { ...saved, highScores: { ...saved.highScores, [this.gameId]: best } };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
  }
}
