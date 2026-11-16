// Contract between a canvas-drawn game engine (Retro Cricket, Retro Kick) and
// the Phaser scene that hosts it. The engine draws the full 480x1040 game
// (including its own D-pad and A/B buttons) onto one canvas; the host shows
// that canvas as a texture, forwards input, and supplies these app hooks.

export interface EngineHooks {
  /** The app's sound setting (Settings.soundEnabled). */
  soundOn(): boolean;
  /** A match has finished. The host records the score, may show an
   * interstitial, then calls `show` to draw the result screen. */
  matchOver(score: number, show: () => void): void;
  /** True when this device can open a share sheet. */
  canShare(): boolean;
  /** Share a score card for this game. */
  share(score: number): void;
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
}
