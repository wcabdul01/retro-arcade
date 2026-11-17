export type GameId =
  | "brick-breaker"
  | "tetris"
  | "inverted-tetris"
  | "snake"
  | "tank-war"
  | "formula-racing"
  | "space-invaders"
  | "memory-match"
  | "sudoku"
  | "solitaire"
  | "retro-cricket"
  | "retro-kick";

export interface GameMeta {
  id: GameId;
  title: string;
  tagline: string;
  howToPlay: string;
  entryScene: string;
  /** The game has its own title screen, so the intro card is skipped. */
  ownTitle?: boolean;
  /** Word shown before the lobby tile number instead of "BEST". */
  bestLabel?: string;
  /** Shows a NEW tag on the lobby tile for the first few weeks (see
   * HubScene.isStillNew). Remove the flag when adding the next new game. */
  isNew?: boolean;
}

export const GAMES: GameMeta[] = [
  {
    id: "brick-breaker",
    title: "Brick Breaker",
    tagline: "Bounce, break, clear the board",
    howToPlay: "Drag on the screen or use the arrows to move the paddle.\nGO or a tap launches the ball.\nClear every brick.",
    entryScene: "BrickBreaker.Game",
  },
  {
    id: "tetris",
    title: "Block Drop",
    tagline: "Stack and clear the lines",
    howToPlay: "Arrows move. UP or ROT turns the block. DRP drops it.\nFill a full row to clear it.",
    entryScene: "Tetris.Game",
  },
  {
    id: "inverted-tetris",
    title: "Block Rise",
    tagline: "Rows push up from below",
    howToPlay: "Arrows move. UP or ROT turns the block. DRP drops it.\nClear rows before they reach the top.",
    entryScene: "InvertedTetris.Game",
  },
  {
    id: "snake",
    title: "Snake",
    tagline: "Grow long, don't bite yourself",
    howToPlay: "Swipe or use the arrows to steer.\nEat food to grow.\nAvoid the walls and your own tail.",
    entryScene: "Snake.Game",
  },
  {
    id: "tank-war",
    title: "Tank War",
    tagline: "Defend the base, wave after wave",
    howToPlay: "Destroy every enemy tank to clear a wave.\nProtect your base: one hit on the flag ends the game.\nWalls can be blasted through.",
    entryScene: "TankWar.Game",
  },
  {
    id: "formula-racing",
    title: "Racing",
    tagline: "Dodge traffic, survive the lanes",
    howToPlay: "Dodge the traffic. Hold BOOST to score faster.\nA close pass and each diamond pay a bonus.",
    entryScene: "FormulaRacing.Game",
  },
  {
    id: "space-invaders",
    title: "Star Defender",
    tagline: "Hold the line against the fleet",
    howToPlay: "Drag or use the arrows to move.\nFIRE or a tap shoots.\nHide behind the bunkers.\nShoot the bonus ship at the top.",
    entryScene: "SpaceInvaders.Game",
  },
  {
    id: "memory-match",
    title: "Memory Match",
    tagline: "Find every pair before time runs out",
    howToPlay: "Flip two tiles at a time to find matching pairs.\nMatch every pair before time runs out.",
    entryScene: "MemoryMatch.Difficulty",
  },
  {
    id: "sudoku",
    title: "Sudoku",
    tagline: "Fill the grid, five mistakes allowed",
    howToPlay: "Fill every row, column and box with 1-9, no repeats.\nA wrong digit costs a life.\nNOTES lets you pencil in guesses safely.",
    entryScene: "Sudoku.Difficulty",
  },
  {
    id: "solitaire",
    title: "Solitaire",
    tagline: "Clear the tableau, ace to king",
    howToPlay: "Tap a card, then tap where it goes.\nTap it again to send it home.\nBuild the foundations ace to king.\nStuck? Use NEW DEAL.",
    entryScene: "Solitaire.Game",
  },
  {
    id: "retro-cricket",
    title: "Retro Cricket",
    tagline: "Bat, bowl, win the cup",
    howToPlay: "Bat: arrows aim, A hits low, B lofts.\nSwing as the ball arrives.\nBowl: arrows aim, A pace, B spin.",
    entryScene: "RetroCricket.Game",
    isNew: true,
    ownTitle: true,
    bestLabel: "CUPS",
  },
  {
    id: "retro-kick",
    title: "Retro Kick",
    tagline: "Six-a-side cup",
    howToPlay: "Arrows run. A passes or tackles.\nB shoots or switches player.\nCup draws go to penalties.",
    entryScene: "RetroKick.Game",
    isNew: true,
    ownTitle: true,
    bestLabel: "CUPS",
  },
];

export function getGameMeta(id: GameId): GameMeta {
  const meta = GAMES.find((g) => g.id === id);
  if (!meta) throw new Error(`Unknown game id: ${id}`);
  return meta;
}
