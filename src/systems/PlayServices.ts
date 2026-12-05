import { Capacitor } from "@capacitor/core";
import { PlayGames } from "../platform/PlayGames";
import { GAMES, type GameId } from "../hub/gameRegistry";
import { Stats } from "./Stats";

// Leaderboards and achievements: Play Games on Android, Game Center on iOS
// (ios/App/App/PlayGamesPlugin.swift answers to the same plugin name).
// Android IDs come from Play Console (Play Games Services > Leaderboards /
// Achievements); the iOS IDs are the ones typed into App Store Connect
// (Game Center), built by iosBoard() / iosAward() below. Everything here is
// fire-and-forget: a player who is not signed in, or a build without the
// plugin (web, Huawei), simply skips it.

const IOS = Capacitor.getPlatform() === "ios";

/** App Store Connect leaderboard ID for a game, e.g. "retroarcade.lb.tank_war". */
export function iosBoard(gameId: string): string {
  return `retroarcade.lb.${gameId.replace(/-/g, "_")}`;
}

/** App Store Connect achievement ID, e.g. "retroarcade.ach.cup_winner". */
export function iosAward(key: string): string {
  return `retroarcade.ach.${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;
}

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

type AwardKey = keyof typeof ACHIEVEMENTS;

const enabled = (): boolean => Capacitor.isNativePlatform();

function unlock(key: AwardKey): void {
  if (!enabled()) return;
  const id = IOS ? iosAward(key) : ACHIEVEMENTS[key];
  PlayGames.unlockAchievement({ id }).catch(() => undefined);
}

export const PlayServices = {
  /** Leaderboards and achievements exist in the Play and iOS builds. */
  get isAvailable(): boolean {
    return enabled();
  },

  /** A game has finished with `score` (already counted by Stats). */
  afterGame(gameId: GameId, score: number): void {
    if (!enabled()) return;
    const board = IOS ? iosBoard(gameId) : LEADERBOARDS[gameId];
    if (score > 0 && board) PlayGames.submitScore({ id: board, score: Math.floor(score) }).catch(() => undefined);
    if (gameId === "retro-cricket" && score >= 100) unlock("century");
    if (gameId === "retro-kick" && score >= 3) unlock("hatTrick");
    if (Stats.dailiesDone > 0) unlock("dailyPlayer");
    if (Stats.streak() >= 7) unlock("weekStreak");
    if (Stats.totalPlayed >= 50) unlock("regular");
    if (GAMES.every((g) => Stats.played(g.id) > 0)) unlock("allRounder");
  },

  cupWon(): void {
    unlock("cupWinner");
  },

  tankWave(wave: number): void {
    if (wave >= 10) unlock("tankCommander");
  },

  showLeaderboards(): void {
    if (enabled()) PlayGames.showLeaderboards().catch(() => undefined);
  },

  showAchievements(): void {
    if (enabled()) PlayGames.showAchievements().catch(() => undefined);
  },
};
