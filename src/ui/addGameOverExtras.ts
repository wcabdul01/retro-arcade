import Phaser from "phaser";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { renderShareCard } from "./shareCard";
import { GAME_WIDTH } from "../config/AppConfig";
import { GAMES, type GameId } from "../hub/gameRegistry";
import { createButton } from "./createButton";
import { Settings } from "../systems/Settings";
import { canPromptReview, requestReview, storePageUrl } from "../systems/Store";
import { shouldPromptReview } from "../systems/reviewPrompt";
import { Stats } from "../systems/Stats";
import { PlayServices } from "../systems/PlayServices";
import { Reminders } from "../systems/Reminders";
import { FONT_FAMILY } from "../config/AppConfig";

// Delay before the review sheet so the player sees their score first.
const REVIEW_DELAY_MS = 1200;

export function canShare(): boolean {
  return Capacitor.isNativePlatform() || typeof navigator.share === "function";
}

// Shares a score-card picture plus the store link. Falls back to text-only if
// the image can't be made or attached; a dismissed share sheet also throws,
// which is fine to ignore.
export async function shareScore(gameTitle: string, score: number): Promise<void> {
  const text = `I scored ${score} in ${gameTitle} on Retro Arcade! Can you beat it?`;
  const url = storePageUrl();
  const message = `${text}\n${url}`;
  try {
    const png = await renderShareCard(gameTitle, score);
    if (Capacitor.isNativePlatform()) {
      const file = await Filesystem.writeFile({ path: "retro-arcade-score.png", data: png, directory: Directory.Cache });
      await Share.share({ title: "Retro Arcade", text: message, files: [file.uri], dialogTitle: "Share your score" });
      return;
    }
    const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
    const image = new File([blob], "retro-arcade-score.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [image] })) {
      await navigator.share({ title: "Retro Arcade", text: message, files: [image] });
      return;
    }
  } catch (err) {
    if ((err as Error)?.name === "AbortError" || /cancel/i.test(String(err))) return;
  }
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: "Retro Arcade", text, url, dialogTitle: "Share your score" });
    } else {
      await navigator.share({ title: "Retro Arcade", text, url });
    }
  } catch {
    // Player dismissed the share sheet.
  }
}

/** Call once from each game's GameOverScene.create(). Adds a SHARE button
 * at `shareY` (below the scene's own buttons), counts the finished game and
 * asks for a store review when due (see reviewPrompt.ts). */
export function addGameOverExtras(
  scene: Phaser.Scene,
  gameId: GameId,
  score: number,
  shareY: number,
  label = "Share Score",
  /** False for a run that used a continue: it is not sent to the leaderboard. */
  ranked = true
): void {
  const gameTitle = GAMES.find((g) => g.id === gameId)?.title ?? "Retro Arcade";

  if (canShare()) {
    createButton(scene, GAME_WIDTH / 2, shareY, label, () => {
      void shareScore(gameTitle, score);
    });
  }

  countFinishedGame(scene);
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

/** Counts a finished game and asks for a store review when due. Games with
 * their own result screen (Retro Cricket, Retro Kick) call this directly. */
export function countFinishedGame(scene: Phaser.Scene, reviewDelayMs = REVIEW_DELAY_MS): void {
  Settings.recordGameCompleted();
  if (canPromptReview() && shouldPromptReview(Settings.gamesCompleted, Settings.reviewPromptsShown)) {
    Settings.recordReviewPromptShown();
    scene.time.delayedCall(reviewDelayMs, () => void requestReview());
  }
}
