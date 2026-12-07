import Phaser from "phaser";
import { FONT_FAMILY, COLORS as APP_COLORS } from "../../../config/AppConfig";
import { TETRIS_COLORS, TIMING, EMPTY_CELL_COLOR } from "../../tetris/config";
import { GB } from "../../../config/AppConfig";
import { TetrisBoard, ActivePiece, spawnPiece, randomPieceType, landingPiece, rotatedPiece } from "../../tetris/engine";
import { PIECE_ROTATIONS, PIECE_COLOR_INDEX, PieceType } from "../../tetris/pieces";
import { RISING, GARBAGE_COLOR } from "../config";
import { getPlatformAdapter } from "../../../platform";
import { createDPad } from "../../../ui/createDPad";
import { createRoundButton } from "../../../ui/createRoundButton";
import { sfx } from "../../../systems/SoundManager";
import { DPAD_X, DPAD_Y, BUTTON_X_LEFT, BUTTON_X_RIGHT, BUTTON_Y } from "../../../ui/controlLayout";
import { createPauseButton } from "../../../ui/createPauseButton";
import { createInfoButton } from "../../../ui/createInfoButton";
import { getGameMeta } from "../../../hub/gameRegistry";

// Same well as Block Drop: 12 wide by 20 deep.
const COLS = 12;
const ROWS = 20;
// The well fills the play area; NEXT, SCORE and LEVEL sit in a row above it.
const CELL = 34;
const PLAYFIELD_X = 36;
const PLAYFIELD_Y = 92;
const HUD_Y = 28;
// Every this many cleared lines, the next piece is a bomb that clears the 3 x 3 area it lands on.
const LINES_PER_BOMB = 10;

function colorFor(value: number): number {
  if (value === RISING.GARBAGE_COLOR_INDEX) return GARBAGE_COLOR;
  return TETRIS_COLORS[value];
}

export class GameScene extends Phaser.Scene {
  private board = new TetrisBoard(COLS, ROWS);
  private active!: ActivePiece;
  private nextType: PieceType = randomPieceType();
  private cellRects: Phaser.GameObjects.Rectangle[][] = [];
  private nextRects: Phaser.GameObjects.Rectangle[] = [];
  private dropTimer!: Phaser.Time.TimerEvent;
  private risingTimer!: Phaser.Time.TimerEvent;
  private risingIntervalMs = RISING.INITIAL_INTERVAL_MS;
  private lastGapCol = -1;
  private score = 0;
  private lines = 0;
  private level = 1;
  private scoreText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private gameOver = false;
  private bombsGiven = 0;
  private markers: Phaser.GameObjects.Rectangle[] = [];
  private bombDot!: Phaser.GameObjects.Arc;
  private nextBombDot!: Phaser.GameObjects.Arc;
  private nextLabel!: Phaser.GameObjects.Text;

  private endStarted = false;

  constructor() {
    super("InvertedTetris.Game");
  }

  /** A run carried on after a WATCH AD: CONTINUE (score kept, one continue per run). */
  private continued = false;

  init(data?: { continueScore?: number }): void {
    this.board = new TetrisBoard(COLS, ROWS);
    this.cellRects = [];
    this.nextRects = [];
    this.continued = data?.continueScore !== undefined;
    this.score = data?.continueScore ?? 0;
    this.lines = 0;
    this.level = 1;
    this.risingIntervalMs = RISING.INITIAL_INTERVAL_MS;
    this.lastGapCol = -1;
    this.gameOver = false;
    this.bombsGiven = 0;
    this.markers = [];
    this.nextType = randomPieceType();
  }

  create(): void {
    this.endStarted = false;
    this.cameras.main.setBackgroundColor(APP_COLORS.BACKGROUND);
    this.drawFrame();
    this.buildGrids();
    this.spawnNext();

    this.dropTimer = this.time.addEvent({
      delay: TIMING.BASE_DROP_MS,
      loop: true,
      callback: () => this.tickDown(),
    });
    this.risingTimer = this.time.addEvent({
      delay: this.risingIntervalMs,
      loop: true,
      callback: () => this.insertRisingRow(),
    });

    this.input.keyboard?.on("keydown-LEFT", () => {
      sfx.move();
      this.tryMove(-1, 0);
    });
    this.input.keyboard?.on("keydown-RIGHT", () => {
      sfx.move();
      this.tryMove(1, 0);
    });
    this.input.keyboard?.on("keydown-DOWN", () => {
      sfx.move();
      this.tickDown();
    });
    this.input.keyboard?.on("keydown-UP", () => this.tryRotate());
    this.input.keyboard?.on("keydown-SPACE", () => this.hardDrop());

    this.createControls();
    createPauseButton(this);
    const meta = getGameMeta("inverted-tetris");
    createInfoButton(this, meta.title, meta.howToPlay);
  }

  private drawFrame(): void {
    this.add
      .rectangle(
        PLAYFIELD_X + (COLS * CELL) / 2,
        PLAYFIELD_Y + (ROWS * CELL) / 2,
        COLS * CELL + 4,
        ROWS * CELL + 4,
        0x000000,
        0
      )
      .setStrokeStyle(2, APP_COLORS.ACCENT);
  }

  private buildGrids(): void {
    for (let y = 0; y < ROWS; y++) {
      const row: Phaser.GameObjects.Rectangle[] = [];
      for (let x = 0; x < COLS; x++) {
        const rect = this.add.rectangle(
          PLAYFIELD_X + x * CELL + CELL / 2,
          PLAYFIELD_Y + y * CELL + CELL / 2,
          CELL - 2,
          CELL - 2,
          EMPTY_CELL_COLOR
        );
        row.push(rect);
      }
      this.cellRects.push(row);
    }
    // Landing markers: a short bar under each column the piece will land in.
    for (let x = 0; x < COLS; x++) {
      this.markers.push(this.add.rectangle(PLAYFIELD_X + x * CELL + CELL / 2, 0, CELL - 8, 4, GB.DARKEST).setVisible(false));
    }
    this.bombDot = this.add.circle(0, 0, CELL / 2 - 5, GB.LIGHTEST).setStrokeStyle(3, GB.DARKEST).setVisible(false);

    // Top row, left to right: NEXT with its preview, SCORE, LEVEL. It stops
    // short of the help and pause buttons in the top right corner.
    this.nextLabel = this.add.text(PLAYFIELD_X, HUD_Y, "NEXT", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#545a41" });
    const nextCell = 12;
    const nextX = PLAYFIELD_X + 58;
    const nextY = HUD_Y - 4;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const rect = this.add.rectangle(
          nextX + x * nextCell + nextCell / 2,
          nextY + y * nextCell + nextCell / 2,
          nextCell - 2,
          nextCell - 2,
          EMPTY_CELL_COLOR
        );
        this.nextRects.push(rect);
      }
    }

    this.nextBombDot = this.add.circle(nextX + nextCell * 1.5, nextY + nextCell / 2, nextCell / 2 - 1, GB.LIGHTEST).setStrokeStyle(2, GB.DARKEST).setVisible(false);
    const scoreX = PLAYFIELD_X + 132;
    this.add.text(scoreX, HUD_Y, "SCORE", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#545a41" });
    this.scoreText = this.add.text(scoreX, HUD_Y + 20, String(this.score), {
      fontFamily: FONT_FAMILY,
      fontSize: "12px",
      color: "#16170f",
    });

    const levelX = PLAYFIELD_X + 262;
    this.add.text(levelX, HUD_Y, "LEVEL", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#545a41" });
    this.levelText = this.add.text(levelX, HUD_Y + 20, "1", {
      fontFamily: FONT_FAMILY,
      fontSize: "12px",
      color: "#16170f",
    });
  }

  private createControls(): void {
    createDPad(this, DPAD_X, DPAD_Y, {
      onPress: (dir) => {
        if (dir === "left") this.tryMove(-1, 0);
        else if (dir === "right") this.tryMove(1, 0);
        else if (dir === "down") this.tickDown();
        else if (dir === "up") this.tryRotate();
      },
      repeat: ["left", "right", "down"],
    });
    createRoundButton(this, BUTTON_X_LEFT, BUTTON_Y, "ROT", () => this.tryRotate(), 40);
    createRoundButton(this, BUTTON_X_RIGHT, BUTTON_Y, "DRP", () => this.hardDrop(), 40);
  }

  private spawnNext(): void {
    const type = this.nextType;
    // A bomb is earned every LINES_PER_BOMB cleared lines.
    if (Math.floor(this.lines / LINES_PER_BOMB) > this.bombsGiven) {
      this.bombsGiven++;
      this.nextType = "B";
    } else {
      this.nextType = randomPieceType();
    }
    this.active = spawnPiece(type, COLS);
    if (!this.board.canPlace(this.active)) {
      this.endGame();
      return;
    }
    this.redraw();
  }

  private tryMove(dx: number, dy: number): boolean {
    if (this.gameOver) return false;
    const moved: ActivePiece = { ...this.active, x: this.active.x + dx, y: this.active.y + dy };
    if (this.board.canPlace(moved)) {
      this.active = moved;
      this.redraw();
      return true;
    }
    return false;
  }

  private tryRotate(): void {
    if (this.gameOver || this.active.type === "B") return;
    const rotated = rotatedPiece(this.board, this.active);
    if (rotated) {
      this.active = rotated;
      sfx.rotate();
      this.redraw();
    }
  }

  private tickDown(): void {
    if (this.gameOver) return;
    if (!this.tryMove(0, 1)) {
      this.lockPiece();
    }
  }

  private hardDrop(): void {
    if (this.gameOver) return;
    while (this.tryMove(0, 1)) {
      // fall until blocked
    }
    this.lockPiece();
  }

  private lockPiece(): void {
    if (this.active.type === "B") {
      this.explodeBomb();
      return;
    }
    this.board.lock(this.active);
    const cleared = this.board.clearFullLines();
    if (cleared > 0) {
      sfx.lineClear();
      const lineScores = [0, 100, 300, 500, 800];
      this.score += lineScores[cleared] * this.level;
      this.lines += cleared;
      const newLevel = Math.floor(this.lines / RISING.LINES_PER_LEVEL) + 1;
      if (newLevel !== this.level) {
        this.level = newLevel;
        this.risingIntervalMs = Math.max(
          RISING.MIN_INTERVAL_MS,
          RISING.INITIAL_INTERVAL_MS - (this.level - 1) * RISING.INTERVAL_STEP_MS
        );
        this.risingTimer.remove();
        this.risingTimer = this.time.addEvent({
          delay: this.risingIntervalMs,
          loop: true,
          callback: () => this.insertRisingRow(),
        });
      }
      this.scoreText.setText(String(this.score));
      this.levelText.setText(String(this.level));
    } else {
      sfx.lock();
    }
    if (!this.gameOver) {
      this.spawnNext();
    }
  }

  /** The bomb clears every block in the 3 x 3 area around where it lands. */
  private explodeBomb(): void {
    const [[bx, by]] = this.board.cellsFor(this.active);
    let blasted = 0;
    for (let y = by - 1; y <= by + 1; y++) {
      for (let x = bx - 1; x <= bx + 1; x++) {
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS && this.board.grid[y][x] !== 0) {
          this.board.grid[y][x] = 0;
          blasted++;
        }
      }
    }
    sfx.lineClear();
    this.cameras.main.shake(120, 0.006);
    this.score += blasted * 20 * this.level;
    this.scoreText.setText(String(this.score));
    if (!this.gameOver) this.spawnNext();
  }

  private insertRisingRow(): void {
    if (this.gameOver) return;
    // Holes usually stay in the same column as the row below, so a row can
    // be cleared by dropping one piece down a well, not by filling scattered
    // single holes.
    const gapCount = Phaser.Math.Between(RISING.MIN_GAPS, RISING.MAX_GAPS);
    const gaps = new Set<number>();
    if (this.lastGapCol < 0 || Math.random() < 0.3) this.lastGapCol = Phaser.Math.Between(0, COLS - 1);
    gaps.add(this.lastGapCol);
    while (gaps.size < gapCount) {
      gaps.add(Phaser.Math.Clamp(this.lastGapCol + (Math.random() < 0.5 ? -1 : 1), 0, COLS - 1));
    }
    const newRow = Array.from({ length: COLS }, (_, x) => (gaps.has(x) ? 0 : RISING.GARBAGE_COLOR_INDEX));
    this.board.grid.shift();
    this.board.grid.push(newRow);
    this.active = { ...this.active, y: this.active.y - 1 };

    if (this.board.grid[0].some((cell) => cell !== 0)) {
      this.endGame();
      return;
    }
    if (!this.board.canPlace(this.active)) {
      this.endGame();
      return;
    }
    this.redraw();
  }

  private redraw(): void {
    const activeCells = new Set(this.board.cellsFor(this.active).map(([x, y]) => `${x},${y}`));
    // Ghost: where the piece will land.
    const landing = this.board.cellsFor(landingPiece(this.board, this.active));
    const landY = new Map<number, number>();
    for (const [x, y] of landing) landY.set(x, Math.max(landY.get(x) ?? -1, y));
    const activeColor = TETRIS_COLORS[PIECE_COLOR_INDEX[this.active.type]];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const rect = this.cellRects[y][x];
        const boardValue = this.board.grid[y][x];
        if (boardValue !== 0) {
          rect.setFillStyle(colorFor(boardValue));
        } else if (activeCells.has(`${x},${y}`)) {
          rect.setFillStyle(activeColor);
        } else {
          rect.setFillStyle(EMPTY_CELL_COLOR);
        }
      }
    }
    // Landing markers under the lowest landing cell of each column.
    this.markers.forEach((m, x) => {
      const y = landY.get(x);
      const show = y !== undefined && y >= 0 && !activeCells.has(`${x},${y}`);
      m.setVisible(show);
      if (show) m.setY(PLAYFIELD_Y + y * CELL + CELL - 4);
    });
    const isBomb = this.active.type === "B";
    this.bombDot.setVisible(isBomb);
    if (isBomb) {
      const [[cx, cy]] = this.board.cellsFor(this.active);
      this.bombDot.setPosition(PLAYFIELD_X + cx * CELL + CELL / 2, PLAYFIELD_Y + cy * CELL + CELL / 2).setVisible(cy >= 0);
    }
    this.drawNextPreview();
  }

  private drawNextPreview(): void {
    const cells = new Set(PIECE_ROTATIONS[this.nextType][0].map(([x, y]) => `${x},${y}`));
    this.nextBombDot.setVisible(this.nextType === "B");
    this.nextLabel.setText(this.nextType === "B" ? "BOMB!" : "NEXT");
    const color = TETRIS_COLORS[PIECE_COLOR_INDEX[this.nextType]];
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const rect = this.nextRects[y * 4 + x];
        rect.setFillStyle(cells.has(`${x},${y}`) ? color : EMPTY_CELL_COLOR);
      }
    }
  }

  private async endGame(): Promise<void> {
    // Two losing events in one frame must not end the game twice.
    if (this.endStarted) return;
    this.endStarted = true;
    this.gameOver = true;
    this.dropTimer.remove();
    this.risingTimer.remove();
    sfx.gameOver();
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const highScore = Math.max(saved.highScores["inverted-tetris"] ?? 0, this.score);
    const updated = {
      ...saved,
      highScores: { ...saved.highScores, "inverted-tetris": highScore },
    };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
    this.scene.start("InvertedTetris.GameOver", { score: this.score, highScore, continued: this.continued });
  }
}
