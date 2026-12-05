import { getGameMeta, type GameId } from "../hub/gameRegistry";
import { Analytics } from "./Analytics";

// Play statistics and the daily challenge. Kept on the phone (localStorage):
// they are a personal record, not a score that needs the cloud.

const KEY = "ra-stats";

interface StatsData {
  /** Finished games per game id. */
  played: Partial<Record<GameId, number>>;
  /** Day (YYYY-MM-DD) the daily challenge was last completed. */
  dailyDoneOn: string;
  /** Daily challenges completed on consecutive days, ending on dailyDoneOn. */
  streak: number;
  bestStreak: number;
  dailiesDone: number;
}

const EMPTY: StatsData = { played: {}, dailyDoneOn: "", streak: 0, bestStreak: 0, dailiesDone: 0 };

export interface DailyChallenge {
  gameId: GameId;
  title: string;
  /** Score to reach in one game of `gameId` today. */
  target: number;
  /** What the target counts, for display ("RUNS", "GOALS", "POINTS"). */
  unit: string;
}

// Base target per game; most days ask for 1x, some for 1.5x or 2x.
const TARGETS: Record<GameId, { base: number; unit: string; fixed?: boolean }> = {
  "brick-breaker": { base: 200, unit: "POINTS" },
  tetris: { base: 400, unit: "POINTS" },
  "inverted-tetris": { base: 200, unit: "POINTS" },
  snake: { base: 80, unit: "POINTS" },
  "tank-war": { base: 500, unit: "POINTS" },
  "formula-racing": { base: 250, unit: "POINTS" },
  "space-invaders": { base: 300, unit: "POINTS" },
  "memory-match": { base: 100, unit: "POINTS" },
  sudoku: { base: 150, unit: "POINTS" },
  // Solitaire only scores a finished game, so the challenge is to win one.
  solitaire: { base: 520, unit: "POINTS", fixed: true },
  "retro-cricket": { base: 40, unit: "RUNS" },
  "retro-kick": { base: 3, unit: "GOALS" },
  "crane-drop": { base: 20, unit: "FLOORS" },
  "alley-escape": { base: 300, unit: "POINTS" },
  "brick-yard": { base: 300, unit: "POINTS" },
  // Spider scores 500 minus a point a move plus 100 a run: 550 needs a finished run or two.
  spider: { base: 550, unit: "POINTS", fixed: true },
};

// The order the daily challenge steps through. Fixed here (not the lobby order)
// so moving tiles around never changes a day's challenge. New games go at the end.
const DAILY_ORDER: GameId[] = [
  "brick-breaker",
  "tetris",
  "inverted-tetris",
  "snake",
  "tank-war",
  "formula-racing",
  "space-invaders",
  "memory-match",
  "sudoku",
  "solitaire",
  "retro-cricket",
  "retro-kick",
  "crane-drop",
  "alley-escape",
  "brick-yard",
  "spider",
];

export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

function dayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

/** The same challenge for everyone on a given calendar day. */
export function dailyChallengeFor(date: Date): DailyChallenge {
  const n = dayNumber(date);
  // Step through the games in a scrambled order so neighbours in the lobby
  // do not come up on neighbouring days. The step must share no factor with
  // the number of games (5 and 16 share none), or some games never come up.
  const game = getGameMeta(DAILY_ORDER[(n * 5) % DAILY_ORDER.length]);
  const t = TARGETS[game.id];
  const factor = t.fixed ? 1 : [1, 1.5, 1, 2, 1, 1.5, 1][n % 7];
  return { gameId: game.id, title: game.title, target: Math.round(t.base * factor), unit: t.unit };
}

class StatsStore {
  private data: StatsData = { ...EMPTY, played: {} };

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = { ...EMPTY, ...(JSON.parse(raw) as Partial<StatsData>) };
      if (!this.data.played) this.data.played = {};
    } catch {
      // No storage (private mode): stats simply start empty each launch.
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // ignore
    }
  }

  played(gameId: GameId): number {
    return this.data.played[gameId] ?? 0;
  }

  get totalPlayed(): number {
    return Object.values(this.data.played).reduce((a, n) => a + (n ?? 0), 0);
  }

  get bestStreak(): number {
    return this.data.bestStreak;
  }

  get dailiesDone(): number {
    return this.data.dailiesDone;
  }

  today(now = new Date()): DailyChallenge {
    return dailyChallengeFor(now);
  }

  isDailyDone(now = new Date()): boolean {
    return this.data.dailyDoneOn === dayKey(now);
  }

  /** Current run of consecutive days; 0 once a day has been missed. */
  streak(now = new Date()): number {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const alive = this.data.dailyDoneOn === dayKey(now) || this.data.dailyDoneOn === dayKey(yesterday);
    return alive ? this.data.streak : 0;
  }

  /**
   * Call when any game finishes. Counts the game and, when it is today's
   * challenge and the score reaches the target, completes the challenge.
   * Returns true when this call completed today's challenge.
   */
  recordGame(gameId: GameId, score: number, now = new Date()): boolean {
    this.data.played[gameId] = this.played(gameId) + 1;
    let completed = false;
    const daily = dailyChallengeFor(now);
    if (daily.gameId === gameId && score >= daily.target && !this.isDailyDone(now)) {
      const streak = this.streak(now) + 1;
      this.data.dailyDoneOn = dayKey(now);
      this.data.streak = streak;
      this.data.bestStreak = Math.max(this.data.bestStreak, streak);
      this.data.dailiesDone += 1;
      completed = true;
    }
    this.persist();
    const total = Object.values(this.data.played).reduce((a, b) => a + (b ?? 0), 0);
    Analytics.gameFinished(gameId, total);
    return completed;
  }
}

export const Stats = new StatsStore();
