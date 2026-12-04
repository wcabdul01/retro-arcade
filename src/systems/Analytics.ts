import { Capacitor } from "@capacitor/core";
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";
import type { GameId } from "../hub/gameRegistry";

/**
 * Firebase Analytics events, so Google Ads can count players who actually
 * play (not just installs) and aim the campaign at them.
 *
 * Android only (the web build and the QA harness skip it). Every call is
 * fire-and-forget: analytics must never slow a tap or break a game.
 *
 * Key events for Google Ads (mark them in Firebase > Key events):
 *  - first_game_finished: the player finished their first ever game.
 *  - third_game_finished: the player came back for a third game.
 */
const enabled = Capacitor.getPlatform() === "android";

function log(name: string, params: Record<string, string | number> = {}): void {
  if (!enabled) return;
  try {
    void FirebaseAnalytics.logEvent({ name, params }).catch(() => undefined);
  } catch {
    // Never let analytics break play.
  }
}

export const Analytics = {
  /** A game tile was tapped in the lobby. */
  gameOpened(gameId: GameId): void {
    log("game_open", { game: gameId });
  },

  /** A round of a game actually began (play started, not just the title or menu). */
  gameStarted(gameId: GameId): void {
    log("game_started", { game: gameId });
  },

  /** A game reached its result screen. `totalFinished` counts all games ever. */
  gameFinished(gameId: GameId, totalFinished: number): void {
    log("game_finished", { game: gameId });
    if (totalFinished === 1) log("first_game_finished", { game: gameId });
    if (totalFinished === 3) log("third_game_finished", { game: gameId });
  },

  /** A rewarded ad paid out (continue, hint, undo...). */
  rewardEarned(kind: string): void {
    log("reward_earned", { kind });
  },
};
