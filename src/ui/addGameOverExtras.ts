import Phaser from "phaser";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { renderAppCard, renderShareCard } from "./shareCard";
import { GAME_WIDTH } from "../config/AppConfig";
import { GAMES, type GameId } from "../hub/gameRegistry";
import { createButton } from "./createButton";
import { Settings } from "../systems/Settings";
import { storePageUrl } from "../systems/Store";
import { Stats } from "../systems/Stats";
import { PlayServices } from "../systems/PlayServices";
import { Reminders } from "../systems/Reminders";
import { FONT_FAMILY } from "../config/AppConfig";

export function canShare(): boolean {
  return Capacitor.isNativePlatform() || typeof navigator.share === "function";
}

// Shares a picture plus a message (which carries the store link). Falls
// back to text only if the picture cannot be made or attached; a dismissed
// share sheet also throws, which is fine to ignore.
async function sharePicture(png: () => Promise<string>, file: string, text: string, url: string, dialogTitle: string): Promise<void> {
  const message = `${text}\n${url}`;
  try {
    const data = await png();
    if (Capacitor.isNativePlatform()) {
      const saved = await Filesystem.writeFile({ path: file, data, directory: Directory.Cache });
      await Share.share({ title: "Retro Arcade", text: message, files: [saved.uri], dialogTitle });
      return;
    }
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
    const image = new File([blob], file, { type: "image/png" });
    if (navigator.canShare?.({ files: [image] })) {
      await navigator.share({ title: "Retro Arcade", text: message, files: [image] });
      return;
    }
  } catch (err) {
    if ((err as Error)?.name === "AbortError" || /cancel/i.test(String(err))) return;
  }
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: "Retro Arcade", text, url, dialogTitle });
    } else {
      await navigator.share({ title: "Retro Arcade", text, url });
    }
  } catch {
    // Player dismissed the share sheet.
  }
}

/** Tell friends about the app itself (the rate-and-share card). */
export async function shareApp(): Promise<void> {
  const text = `${GAMES.length} retro games in one free app: cricket, football, snake, cards, block puzzles and more. Plays offline!`;
  await sharePicture(renderAppCard, "retro-arcade.png", text, storePageUrl(), "Share Retro Arcade");
}

// Shares a score-card picture plus the store link.
export async function shareScore(gameTitle: string, score: number): Promise<void> {
  const text = `I scored ${score} in ${gameTitle} on Retro Arcade! Can you beat it?`;
  await sharePicture(() => renderShareCard(gameTitle, score), "retro-arcade-score.png", text, storePageUrl(), "Share your score");
}

/** Call once from each game's GameOverScene.create(). Adds a SHARE button
 * at `shareY` (below the scene's own buttons), counts the finished game, records
 * stats and leaderboards. */
export function addGameOverExtras(
  scene: Phaser.Scene,
  gameId: GameId,
  score: number,
  shareY: number,
  label = "SHARE SCORE",
  /** False for a run that used a continue: it is not sent to the leaderboard. */
  ranked = true
): void {
  const gameTitle = GAMES.find((g) => g.id === gameId)?.title ?? "Retro Arcade";

  if (canShare()) {
    createButton(scene, GAME_WIDTH / 2, shareY, label, () => {
      void shareScore(gameTitle, score);
    });
  }

  countFinishedGame();
  if (Stats.recordGame(gameId, score)) showDailyDone(scene, shareY + 62);
  PlayServices.afterGame(gameId, ranked ? score : 0);
  void Reminders.askAfterFirstGame().then(() => Reminders.reschedule());
}

/** A line under the game-over buttons when this game completed today's challenge. */
function showDailyDone(scene: Phaser.Scene, y: number): void {
  const streak = Stats.streak();
  scene.add
    .text(GAME_WIDTH / 2, y, `DAILY CHALLENGE DONE!\nSTREAK ${streak} DAY${streak === 1 ? "" : "S"}`, {
      fontFamily: FONT_FAMILY,
      fontSize: "10px",
      color: "#16170f",
      align: "center",
      lineSpacing: 8,
    })
    .setOrigin(0.5);
}

/** Counts a finished game. The lobby asks for a rating or share later (see
 * RateShareScene), never over a result. Games with their own result screen
 * (Retro Cricket, Retro Kick) call this directly. */
export function countFinishedGame(): void {
  Settings.recordGameCompleted();
}
