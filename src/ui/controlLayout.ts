import { GAME_WIDTH } from "../config/AppConfig";
import { Settings } from "../systems/Settings";

// Shared playfield bounding box for continuous-space games (Brick Breaker,
// Star Defender, Racing). Tetris/Block Rise and Snake/Tank War size their own
// grid independently (see their config.ts CELL constants).
export const PLAYFIELD_X = 30;
export const PLAYFIELD_Y = 90;
export const PLAYFIELD_WIDTH = 420;
export const PLAYFIELD_HEIGHT = 684;
export const PLAYFIELD_RIGHT = PLAYFIELD_X + PLAYFIELD_WIDTH;
export const PLAYFIELD_BOTTOM = PLAYFIELD_Y + PLAYFIELD_HEIGHT;
// Score / level / lives row: below the help + pause buttons (y 20-52),
// above the playfield frame.
export const HUD_ROW_Y = 70;

/**
 * Mirrors a control's x position for the left-handed layout (Settings):
 * D-pad on the right, action buttons on the left. Controls call this with
 * their normal position, so every game follows the setting.
 */
export function controlX(x: number): number {
  return Settings.leftHanded ? GAME_WIDTH - x : x;
}

// The D-pad (136 wide) and the buttons (radius 40) sit the same distance, 40, from their side of the screen.
export const DPAD_X = 108;
export const DPAD_Y = PLAYFIELD_BOTTOM + 158;

export const BUTTON_X = 400;
export const BUTTON_Y = DPAD_Y;

// For games needing two buttons (e.g. rotate + drop), place them side by side
// on the same row as single-button games instead of stacking vertically.
export const BUTTON_X_LEFT = 300;
export const BUTTON_X_RIGHT = 400;
