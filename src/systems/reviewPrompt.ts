// The "rate and share" card over the lobby: first after the player's 3rd
// finished game, and once more after the 20th only if they chose NOT NOW.
// Rating or sharing from the card ends it for good, so it never nags.
export const RATE_SHARE_AT_GAMES = [3, 20];

export function shouldShowRateShare(gamesCompleted: number, timesShown: number, done: boolean): boolean {
  if (done) return false;
  const next = RATE_SHARE_AT_GAMES[timesShown];
  return next !== undefined && gamesCompleted >= next;
}

// The "follow us" card (Facebook and Instagram): first after the 8th finished
// game, so it never lands on the same lobby visit as the rate card, and once
// more after the 40th only if the player chose NOT NOW. Opening either page
// ends it for good.
export const FOLLOW_AT_GAMES = [8, 40];

export function shouldShowFollow(gamesCompleted: number, timesShown: number, done: boolean): boolean {
  if (done) return false;
  const next = FOLLOW_AT_GAMES[timesShown];
  return next !== undefined && gamesCompleted >= next;
}
