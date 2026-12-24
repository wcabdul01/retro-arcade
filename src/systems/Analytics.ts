import { Capacitor } from "@capacitor/core";
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";
import type { GameId } from "../hub/gameRegistry";

/**
 * Firebase Analytics events, so Google Ads can count players who actually
 * play (not just installs) and aim the campaign at them.
 *
 * Phone builds only (the web build and the QA harness skip it). Every call is
 * fire-and-forget: analytics must never slow a tap or break a game.
 *
 * Key events for Google Ads (mark them in Firebase > Key events):
 *  - first_game_finished: the player finished their first ever game.
 *  - third_game_finished: the player came back for a third game.
 */
const enabled = Capacitor.isNativePlatform();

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
    // Funnel step between "opened the app" and first_game_finished (1.7.2).
    try {
      if (!localStorage.getItem("ra-first-game-started")) {
        localStorage.setItem("ra-first-game-started", "1");
        log("first_game_started", { game: gameId });
      }
    } catch {
      // ignore
    }
  },

  /**
   * Called once per launch (BootScene). Logs return_day_1, _2, _3, _7, _14
   * and _30 the first time the player opens the app that many days after
   * their first launch, so Firebase funnels show who comes back (1.7.2,
   * revenue plan: players who return see more ads than one-time players).
   */
  appLaunched(now = Date.now()): void {
    try {
      const KEY = "ra-first-launch";
      let first = Number(localStorage.getItem(KEY));
      if (!first) {
        first = now;
        localStorage.setItem(KEY, String(first));
        return;
      }
      const day = Math.floor((now - first) / 86_400_000);
      for (const d of [1, 2, 3, 7, 14, 30]) {
        const seenKey = `ra-return-day-${d}`;
        if (day >= d && !localStorage.getItem(seenKey)) {
          localStorage.setItem(seenKey, "1");
          // Only the exact day counts as "came back on day d"; later visits
          // just mark it seen so it is never logged late.
          if (day === d) log(`return_day_${d}`, {});
        }
      }
    } catch {
      // ignore
    }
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

  /**
   * No Ads offer funnel (1.7.4): no_ads_open (where from), no_ads_buy_tap,
   * no_ads_result (owned, cancelled, error...), no_ads_close.
   */
  noAdsOpened(source: "badge" | "settings" | "auto"): void {
    log("no_ads_open", { source });
  },

  noAdsBuyTapped(): void {
    log("no_ads_buy_tap");
  },

  noAdsResult(result: string): void {
    log("no_ads_result", { result });
  },

  noAdsClosed(): void {
    log("no_ads_close");
  },

  /** Follow-us (1.7.4): the lobby card was shown, closed, or a page tapped. */
  followCardShown(): void {
    log("follow_card_shown");
  },

  followCardClosed(): void {
    log("follow_card_close");
  },

  /** FACEBOOK or INSTAGRAM tapped, from the lobby card or Settings. */
  socialTapped(page: "facebook" | "instagram", source: "card" | "settings"): void {
    log("social_tap", { page, source });
  },

  /** The "Also from us" card for Hoooplanto was shown or its GET IT tapped. */
  crossPromo(action: "shown" | "tapped"): void {
    log(action === "shown" ? "cross_promo_shown" : "cross_promo_tapped", { target: "hoooplanto" });
  },
};
