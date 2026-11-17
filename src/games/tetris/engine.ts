import { PieceType, PIECE_ROTATIONS, PIECE_COLOR_INDEX, PIECE_TYPES } from "./pieces";

export interface ActivePiece {
  type: PieceType;
  rotation: number;
  x: number;
  y: number;
}

export class TetrisBoard {
  readonly cols: number;
  readonly rows: number;
  grid: number[][];

  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.grid = Array.from({ length: rows }, () => Array(cols).fill(0));
  }

  cellsFor(piece: ActivePiece): Array<[number, number]> {
    return PIECE_ROTATIONS[piece.type][piece.rotation].map(([ox, oy]) => [piece.x + ox, piece.y + oy]);
  }

  canPlace(piece: ActivePiece): boolean {
    return this.cellsFor(piece).every(([x, y]) => {
      if (x < 0 || x >= this.cols || y >= this.rows) return false;
      if (y < 0) return true;
      return this.grid[y][x] === 0;
    });
  }

  lock(piece: ActivePiece): void {
    const color = PIECE_COLOR_INDEX[piece.type];
    this.cellsFor(piece).forEach(([x, y]) => {
      if (y >= 0 && y < this.rows && x >= 0 && x < this.cols) {
        this.grid[y][x] = color;
      }
    });
  }

  clearFullLines(): number {
    let cleared = 0;
    for (let y = this.rows - 1; y >= 0; y--) {
      if (this.grid[y].every((cell) => cell !== 0)) {
        this.grid.splice(y, 1);
        this.grid.unshift(Array(this.cols).fill(0));
        cleared += 1;
        y += 1;
      }
    }
    return cleared;
  }
}

// Pieces come from a shuffled "bag" holding one of each shape, refilled when
// empty. That keeps the order random but fair: never a long run without
// the piece you need, never the same piece many times in a row.
let bag: PieceType[] = [];

export function randomPieceType(): PieceType {
  if (bag.length === 0) {
    bag = [...PIECE_TYPES];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  }
  return bag.pop() as PieceType;
}

/** Where `piece` would land if dropped straight down from where it is. */
export function landingPiece(board: TetrisBoard, piece: ActivePiece): ActivePiece {
  let landed = piece;
  for (;;) {
    const next = { ...landed, y: landed.y + 1 };
    if (!board.canPlace(next)) return landed;
    landed = next;
  }
}

/** Rotation with wall kicks: if the turned piece does not fit, try nudging
 * it one or two columns sideways. Returns null when no position fits. */
export function rotatedPiece(board: TetrisBoard, piece: ActivePiece): ActivePiece | null {
  const turned = { ...piece, rotation: (piece.rotation + 1) % 4 };
  for (const dx of [0, -1, 1, -2, 2]) {
    const candidate = { ...turned, x: turned.x + dx };
    if (board.canPlace(candidate)) return candidate;
  }
  return null;
}

export function spawnPiece(type: PieceType, cols: number): ActivePiece {
  return { type, rotation: 0, x: Math.floor(cols / 2) - 2, y: -1 };
}
