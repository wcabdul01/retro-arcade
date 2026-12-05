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
  | "retro-kick"
  | "crane-drop"
  | "alley-escape"
  | "brick-yard"
  | "spider";

// Taglines fit one line on a lobby tile (19 characters at most).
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

// Lobby order: similar games sit side by side (two tiles per row). The daily
// challenge keeps its own fixed order (Stats.DAILY_ORDER), so reordering here
// never changes which game is today's challenge.
export const GAMES: GameMeta[] = [
  {
    id: "retro-cricket",
    title: "Retro Cricket",
    tagline: "Bat, bowl, win!",
    howToPlay: "Bat: arrows aim, A hits low, B lofts.\nSwing as the ball arrives.\nBowl: arrows aim, A pace, B spin.",
    entryScene: "RetroCricket.Game",
    ownTitle: true,
    bestLabel: "CUPS",
  },
  {
    id: "retro-kick",
    title: "Retro Kick",
    tagline: "Six-a-side cup",
    howToPlay: "Arrows run. A passes or tackles.\nB shoots or switches player.\nCup draws go to penalties.",
    entryScene: "RetroKick.Game",
    ownTitle: true,
    bestLabel: "CUPS",
  },
  {
    id: "brick-breaker",
    title: "Brick Breaker",
    tagline: "Bounce and break",
    howToPlay: "Drag on the screen or use the arrows to move the paddle.\nGO or a tap launches the ball.\nClear every brick.",
    entryScene: "BrickBreaker.Game",
  },
  {
    id: "space-invaders",
    title: "Star Defender",
    tagline: "Hold the line",
    howToPlay: "Drag or use the arrows to move.\nFIRE or a tap shoots.\nHide behind the bunkers.\nShoot the bonus ship at the top.",
    entryScene: "SpaceInvaders.Game",
  },
  {
    id: "tank-war",
    title: "Tank War",
    tagline: "Defend the base",
    howToPlay: "Destroy every enemy tank to clear a wave.\nProtect your base: one hit on the flag ends the game.\nWalls can be blasted through.",
    entryScene: "TankWar.Game",
  },
  {
    id: "formula-racing",
    title: "Racing",
    tagline: "Dodge the traffic",
    howToPlay: "Dodge the traffic. Hold BOOST to score faster.\nA close pass and each diamond pay a bonus.\nYou have three cars.",
    entryScene: "FormulaRacing.Game",
  },
  {
    id: "snake",
    title: "Snake",
    tagline: "Grow, don't bite",
    howToPlay: "Swipe or use the arrows to steer.\nEat food to grow.\nAvoid the walls and your own tail.",
    entryScene: "Snake.Game",
  },
  {
    id: "alley-escape",
    title: "Alley Escape",
    tagline: "Outrun the dog",
    howToPlay: "Tap to jump. Swipe down to duck.\nBump twice and the boxer catches you.\nFish are worth 10.",
    entryScene: "AlleyEscape.Game",
    isNew: true,
    ownTitle: true,
  },
  {
    id: "tetris",
    title: "Block Drop",
    tagline: "Stack, clear lines",
    howToPlay: "Arrows move. UP or ROT turns the block. DRP drops it.\nFill a full row to clear it.\nEvery 10 lines earns a BOMB that clears a 3x3 area.",
    entryScene: "Tetris.Game",
  },
  {
    id: "inverted-tetris",
    title: "Block Rise",
    tagline: "Rows push up",
    howToPlay: "Arrows move. UP or ROT turns the block. DRP drops it.\nClear rows before they reach the top.\nEvery 10 lines earns a BOMB that clears a 3x3 area.",
    entryScene: "InvertedTetris.Game",
  },
  {
    id: "brick-yard",
    title: "Brick Yard",
    tagline: "Fill rows, no rush",
    howToPlay: "Drag a shape onto the grid.\nFill a whole row or column to clear it.\nThe game ends when no shape fits.",
    entryScene: "BrickYard.Game",
    isNew: true,
    ownTitle: true,
  },
  {
    id: "crane-drop",
    title: "Crane Drop",
    tagline: "Build it high",
    howToPlay: "Tap to drop each floor from the crane.\nOverhangs fall off; line it up for PERFECT.\nMiss the tower and the game ends.",
    entryScene: "CraneDrop.Game",
    isNew: true,
    ownTitle: true,
  },
  {
    id: "solitaire",
    title: "Solitaire",
    tagline: "Ace to king",
    howToPlay: "Drag a card where it goes, or tap it\nthen tap the spot. Tap it again to\nsend it home. Build ace to king.\nStuck? Use NEW DEAL.",
    entryScene: "Solitaire.Game",
  },
  {
    id: "spider",
    title: "Spider Solitaire",
    tagline: "Eight runs to win",
    howToPlay: "Tap a card to move it. Build down, king to ace.\nTap the deck to deal a new row.\nClear all 8 runs to win.",
    entryScene: "Spider.Game",
    isNew: true,
    ownTitle: true,
  },
  {
    id: "sudoku",
    title: "Sudoku",
    tagline: "Fill the grid",
    howToPlay: "Fill every row, column and box with 1-9, no repeats.\nA wrong digit costs a life.\nNOTES lets you pencil in guesses safely.",
    entryScene: "Sudoku.Difficulty",
  },
  {
    id: "memory-match",
    title: "Memory Match",
    tagline: "Find every pair",
    howToPlay: "Flip two tiles at a time to find matching pairs.\nMatch every pair before time runs out.",
    entryScene: "MemoryMatch.Difficulty",
  },
];

export function getGameMeta(id: GameId): GameMeta {
  const meta = GAMES.find((g) => g.id === id);
  if (!meta) throw new Error(`Unknown game id: ${id}`);
  return meta;
}
