// The "rate and share" card over the lobby: first after the player's 3rd
// finished game, and once more after the 20th only if they chose NOT NOW.
// Rating or sharing from the card ends it for good, so it never nags.
export const RATE_SHARE_AT_GAMES = [3, 20];

export function shouldShowRateShare(gamesCompleted: number, timesShown: number, done: boolean): boolean {
  if (done) return false;
  const next = RATE_SHARE_AT_GAMES[timesShown];
  return next !== undefined && gamesCompleted >= next;
}
