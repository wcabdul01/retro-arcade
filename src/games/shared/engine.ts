// Contract between a canvas-drawn game engine (Retro Cricket, Retro Kick) and
// the Phaser scene that hosts it. The engine draws the full 480x1040 game
// (including its own D-pad and A/B buttons) onto one canvas; the host shows
// that canvas as a texture, forwards input, and supplies these app hooks.

export interface EngineHooks {
  /** The app's sound setting (Settings.soundEnabled). */
  soundOn(): boolean;
  /** Left-handed layout: D-pad on the right, A/B on the left. */
  leftHanded(): boolean;
  /** How dark the game has dimmed its whole screen behind a card (0 to 1), so
   * the strip of screen around the canvas can dim to match. */
  dim?(alpha: number): void;
  /** Vibrate (if the player has vibration on). `strong` for goals, sixes,
   * wickets and trophies. */
  buzz(strong: boolean): void;
  /** A match has finished: the host records it, then calls `show` to draw
   * the result screen. No ad is shown before the result. */
  matchOver(score: number, show: () => void, ranked?: boolean): void;
  /** The player is leaving a final result screen (quick match, cup lost or
   * cup won). The host may show an interstitial, then calls `done`. Never
   * called between the rounds of a cup. */
  leaveResult(done: () => void): void;
  /** A natural break inside play (play again, the next cup round, the
   * innings break). The host may show an interstitial (rarely: see
   * AdsManager.showBreak), then calls `done`. */
  adBreak(done: () => void): void;
  /** A rewarded video. `onReward` runs only when it was watched to the end
   * (or at once for Remove Ads owners); otherwise `onFail`. */
  rewarded(onReward: () => void, onFail: () => void): void;
  /** True when the player owns Remove Ads: reward buttons drop "AD". */
  adFree(): boolean;
  /** Cups won so far, from the app's (cloud-synced) save. */
  cups(): number;
  /** A cup was won; `total` is the new number of cups. */
  cupWon(total: number): void;
  /** True when this device can open a share sheet. */
  canShare(): boolean;
  /** Share a score card for this game. */
  share(score: number): void;
  /** This game's best score so far (one-touch games keep a high score, not cups). */
  best?(): number;
  /** Save a new best score (kept with the high scores, so it syncs to the cloud). */
  saveBest?(score: number): void;
  /** How many games of this kind the player has finished (lifetime, this phone). */
  played?(): number;
  /** A round has begun (analytics: game_started). */
  started?(): void;
  /** Leave the game and return to the lobby. */
  exit(): void;
}

export interface Engine {
  /** Show the game's own main menu. */
  start(): void;
  update(dt: number): void;
  render(): void;
  pointerDown(gx: number, gy: number, id: number): void;
  pointerMove(gx: number, gy: number, id: number): void;
  pointerUp(id: number): void;
  /** Returns true when the key was used by the game. */
  keyDown(key: string, repeat: boolean): boolean;
  keyUp(key: string): void;
  /** Drop every held direction or button (the app's pause or help opened). */
  releaseAll(): void;
  /** Show the game's own how-to-play screen over whatever is on screen. */
  showHelp(): void;
  /** Back button: returns true when the engine used it (closed help, went
   * back one menu). False means the host should open the pause menu. */
  back(): boolean;
  /** The scene is closing: stop timers and sound. */
  stop(): void;
}
