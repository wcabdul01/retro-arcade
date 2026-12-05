import { Capacitor } from "@capacitor/core";
import { PlayGames } from "../platform/PlayGames";
import { GAMES, type GameId } from "../hub/gameRegistry";
import { Stats } from "./Stats";

// Play Games leaderboards and achievements. IDs come from Play Console
// (Play Games Services > Leaderboards / Achievements). Everything here is
// fire-and-forget: a player who is not signed in, or a build without Play
// Games (web, Huawei, iOS), simply skips it.

// Games added after the leaderboards were set up have none yet (skipped).
const LEADERBOARDS: Partial<Record<GameId, string>> = {
  "brick-breaker": "CgkIpICnncIMEAIQAg",
  tetris: "CgkIpICnncIMEAIQAw",
  "inverted-tetris": "CgkIpICnncIMEAIQBA",
  snake: "CgkIpICnncIMEAIQBQ",
  "tank-war": "CgkIpICnncIMEAIQBg",
  "formula-racing": "CgkIpICnncIMEAIQBw",
  "space-invaders": "CgkIpICnncIMEAIQCA",
  "memory-match": "CgkIpICnncIMEAIQCQ",
  sudoku: "CgkIpICnncIMEAIQCg",
  solitaire: "CgkIpICnncIMEAIQCw",
  "retro-cricket": "CgkIpICnncIMEAIQDA",
  "retro-kick": "CgkIpICnncIMEAIQDQ",
  "crane-drop": "CgkIpICnncIMEAIQFg",
  "alley-escape": "CgkIpICnncIMEAIQFw",
  "brick-yard": "CgkIpICnncIMEAIQGA",
  spider: "CgkIpICnncIMEAIQGQ",
};

const ACHIEVEMENTS = {
  cupWinner: "CgkIpICnncIMEAIQDg",
  century: "CgkIpICnncIMEAIQDw",
  hatTrick: "CgkIpICnncIMEAIQEA",
  dailyPlayer: "CgkIpICnncIMEAIQEQ",
  weekStreak: "CgkIpICnncIMEAIQEg",
  allRounder: "CgkIpICnncIMEAIQEw",
  regular: "CgkIpICnncIMEAIQFA",
  tankCommander: "CgkIpICnncIMEAIQFQ",
} as const;

const enabled = (): boolean => Capacitor.getPlatform() === "android";

function unlock(id: string): void {
  if (!enabled()) return;
  PlayGames.unlockAchievement({ id }).catch(() => undefined);
}

export const PlayServices = {
  /** Leaderboards and achievements exist only in the Play build. */
  get isAvailable(): boolean {
    return enabled();
  },

  /** A game has finished with `score` (already counted by Stats). */
  afterGame(gameId: GameId, score: number): void {
    if (!enabled()) return;
    const board = LEADERBOARDS[gameId];
    if (score > 0 && board) PlayGames.submitScore({ id: board, score: Math.floor(score) }).catch(() => undefined);
    if (gameId === "retro-cricket" && score >= 100) unlock(ACHIEVEMENTS.century);
    if (gameId === "retro-kick" && score >= 3) unlock(ACHIEVEMENTS.hatTrick);
    if (Stats.dailiesDone > 0) unlock(ACHIEVEMENTS.dailyPlayer);
    if (Stats.streak() >= 7) unlock(ACHIEVEMENTS.weekStreak);
    if (Stats.totalPlayed >= 50) unlock(ACHIEVEMENTS.regular);
    if (GAMES.every((g) => Stats.played(g.id) > 0)) unlock(ACHIEVEMENTS.allRounder);
  },

  cupWon(): void {
    unlock(ACHIEVEMENTS.cupWinner);
  },

  tankWave(wave: number): void {
    if (wave >= 10) unlock(ACHIEVEMENTS.tankCommander);
  },

  showLeaderboards(): void {
    if (enabled()) PlayGames.showLeaderboards().catch(() => undefined);
  },

  showAchievements(): void {
    if (enabled()) PlayGames.showAchievements().catch(() => undefined);
  },
};
