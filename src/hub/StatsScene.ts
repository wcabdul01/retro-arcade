import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "../ui/createButton";
import { GAMES } from "./gameRegistry";
import { Stats } from "../systems/Stats";
import { PlayServices } from "../systems/PlayServices";
import type { SaveData } from "../platform";

const PANEL_W = 420;
const PANEL_H = 830;
const INK = "#16170f";

/**
 * Today's challenge and the player's record, shown over the lobby (opened
 * from the "TODAY" strip under the title).
 */
export class StatsScene extends Phaser.Scene {
  constructor() {
    super("Stats");
  }

  create(): void {
    const cx = GAME_WIDTH / 2;
    const top = (GAME_HEIGHT - PANEL_H) / 2;
    const left = cx - PANEL_W / 2;
    const text = (x: number, y: number, s: string, size: number, originX = 0.5): Phaser.GameObjects.Text =>
      this.add.text(x, y, s, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, color: INK }).setOrigin(originX, 0.5);

    // Interactive backdrop so taps do not reach the lobby underneath.
    this.add.rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, GB.LIGHTEST, 0.98).setInteractive();
    this.add.rectangle(cx, top + PANEL_H / 2, PANEL_W, PANEL_H, GB.LIGHT).setStrokeStyle(4, GB.DARKEST);

    // --- Today's challenge ---
    const daily = Stats.today();
    const done = Stats.isDailyDone();
    text(cx, top + 40, "TODAY'S CHALLENGE", 14);
    this.add.rectangle(cx, top + 112, PANEL_W - 40, 92, GB.LIGHTEST).setStrokeStyle(3, GB.DARKEST);
    text(cx, top + 88, daily.title.toUpperCase(), 14);
    text(cx, top + 114, `REACH ${daily.target} ${daily.unit} IN ONE GAME`, 9);
    text(cx, top + 138, done ? "DONE - COME BACK TOMORROW" : "NOT DONE YET", 9);

    const streak = Stats.streak();
    text(left + 24, top + 184, `STREAK ${streak} DAY${streak === 1 ? "" : "S"}`, 9, 0);
    text(left + PANEL_W - 24, top + 184, `BEST ${Stats.bestStreak}`, 9, 1);

    // --- Record per game ---
    text(cx, top + 228, "YOUR RECORD", 14);
    const save = this.registry.get("saveData") as SaveData | undefined;
    const rowTop = top + 262;
    // Rows shrink so every game fits above the buttons (16 games in 1.7.0).
    const rowStep = Math.min(32, Math.floor((PANEL_H - 262 - 32 - 6 - 100) / GAMES.length));
    text(left + 24, rowTop, "GAME", 8, 0);
    text(left + 300, rowTop, "PLAYED", 8, 1);
    text(left + PANEL_W - 24, rowTop, "BEST", 8, 1);
    this.add.rectangle(cx, rowTop + 12, PANEL_W - 40, 2, GB.DARKEST);
    GAMES.forEach((game, i) => {
      const y = rowTop + 32 + i * rowStep;
      const best = save?.highScores[game.id] ?? 0;
      text(left + 24, y, game.title.toUpperCase(), 9, 0);
      text(left + 300, y, String(Stats.played(game.id)), 9, 1);
      text(left + PANEL_W - 24, y, game.bestLabel ? `${best} ${game.bestLabel}` : String(best), 9, 1);
    });
    const totalY = rowTop + 32 + GAMES.length * rowStep + 6;
    this.add.rectangle(cx, totalY - 18, PANEL_W - 40, 2, GB.DARKEST);
    text(left + 24, totalY, "GAMES FINISHED", 9, 0);
    text(left + 300, totalY, String(Stats.totalPlayed), 9, 1);

    // Bottom row: Play Games leaderboards and achievements (Play build), BACK.
    const by = top + PANEL_H - 46;
    if (PlayServices.isAvailable) {
      createButton(this, cx - 132, by, "RANKS", () => PlayServices.showLeaderboards(), { width: 120, height: 52 });
      createButton(this, cx, by, "AWARDS", () => PlayServices.showAchievements(), { width: 120, height: 52 });
      createButton(this, cx + 132, by, "BACK", () => this.scene.stop(), { width: 120, height: 52 });
    } else {
      createButton(this, cx, by, "BACK", () => this.scene.stop());
    }
  }

  /** Android back button: same as BACK. */
  handleBack(): boolean {
    this.scene.stop();
    return true;
  }
}
