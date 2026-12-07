import { freeAllowance } from "../../../systems/freeAllowance";
import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY, COLORS as APP_COLORS } from "../../../config/AppConfig";
import { GRID_SIZE, CELL, DIFFICULTIES, GAMEPLAY, SUDOKU_COLORS } from "../config";
import { generatePuzzle, Grid } from "../engine";
import { PLAYFIELD_Y } from "../../../ui/controlLayout";
import { getPlatformAdapter } from "../../../platform";
import { sfx } from "../../../systems/SoundManager";
import { createPauseButton } from "../../../ui/createPauseButton";
import { createInfoButton } from "../../../ui/createInfoButton";
import { getGameMeta } from "../../../hub/gameRegistry";
import { drawBulbIcon, drawUndoIcon } from "../../../ui/icons";
import { AdsManager } from "../../../systems/AdsManager";
import { showToast } from "../../../ui/toast";
import { playClock } from "../../../ui/playClock";

// 1.7.2 (revenue review): 2 free per game (was 5); a video gives 3 more.
// Remote Config free_hints / free_undos (RemoteSettings.ts) can change them;
// builds with no ads at all keep the old 5 (freeAllowance.ts).
const START_HINTS = (): number => freeAllowance("free_hints");
const START_UNDOS = (): number => freeAllowance("free_undos");
const AD_REPLENISH_AMOUNT = 3;

// Sudoku has no D-pad, so its layout is centered on the full canvas width
// rather than the shared (D-pad-oriented) PLAYFIELD box. This vertical shift
// centers the whole title->grid->numberpad->hint-row block in the taller
// canvas instead of leaving it clustered near the top.
const CONTENT_TOP = 30;
const CONTENT_BOTTOM = 910;
const VERTICAL_OFFSET = (GAME_HEIGHT - (CONTENT_BOTTOM - CONTENT_TOP)) / 2 - CONTENT_TOP;

interface ContinueState {
  difficultyIndex: number;
  score: number;
  puzzle: Grid;
  solution: Grid;
  current: Grid;
  filledCount: number;
  totalEmpty: number;
  /** Clock start of the original game (time bonus keeps counting). */
  /** Play time so far in ms (paused time not counted). */
  playedMs?: number;
}

interface GameSceneData {
  difficultyIndex?: number;
  continueState?: ContinueState;
}

interface CellState {
  row: number;
  col: number;
  given: boolean;
  rect: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
  /** Pencil marks: digits the player thinks could go here. */
  notes: Set<number>;
  notesText: Phaser.GameObjects.Text;
}

interface SelectedCell {
  row: number;
  col: number;
}

interface SudokuMove {
  row: number;
  col: number;
  prevValue: number;
  wasMistake: boolean;
  scoreDelta: number;
  filledDelta: number;
}

export class GameScene extends Phaser.Scene {
  private difficultyIndex = 0;
  private puzzle: Grid = [];
  private solution: Grid = [];
  private current: Grid = [];
  private cells: CellState[][] = [];
  private selected: SelectedCell | null = null;
  private totalEmpty = 0;
  private filledCount = 0;
  private lives = GAMEPLAY.START_LIVES;
  private score = 0;
  // Play time carried over from before a continue, plus this run's clock.
  private carriedMs = 0;
  private clock!: ReturnType<typeof playClock>;
  private notesMode = false;
  private notesButtonText!: Phaser.GameObjects.Text;
  private ended = false;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private gridX = 0;
  private gridY = 0;
  private numberPadBottom = 0;
  private continueState: ContinueState | null = null;
  private moveHistory: SudokuMove[] = [];
  /** Cells whose 10 points the player earned (not hint-filled). */
  private earned = new Set<string>();
  private hintsLeft = START_HINTS();
  private undosLeft = START_UNDOS();
  private hintButtonText!: Phaser.GameObjects.Text;
  private undoButtonText!: Phaser.GameObjects.Text;
  private adRequestInProgress = false;

  private endStarted = false;

  constructor() {
    super("Sudoku.Game");
  }

  init(data: GameSceneData): void {
    this.continueState = data.continueState ?? null;
    this.difficultyIndex = data.continueState?.difficultyIndex ?? data.difficultyIndex ?? 0;
    this.cells = [];
    this.selected = null;
    this.filledCount = data.continueState?.filledCount ?? 0;
    this.totalEmpty = data.continueState?.totalEmpty ?? 0;
    this.lives = data.continueState ? 1 : GAMEPLAY.START_LIVES;
    this.score = data.continueState?.score ?? 0;
    this.ended = false;
    this.notesMode = false;
    this.moveHistory = [];
    this.earned = new Set();
    this.hintsLeft = START_HINTS();
    this.undosLeft = START_UNDOS();
    this.adRequestInProgress = false;
  }

  create(): void {
    this.endStarted = false;
    // A continued puzzle keeps its clock (no fresh time bonus).
    this.carriedMs = this.continueState?.playedMs ?? 0;
    this.clock = playClock(this);
    this.cameras.main.setBackgroundColor(APP_COLORS.BACKGROUND);
    this.drawHeader();
    createPauseButton(this);
    const meta = getGameMeta("sudoku");
    createInfoButton(this, meta.title, meta.howToPlay);

    if (this.continueState) {
      this.puzzle = this.continueState.puzzle;
      this.solution = this.continueState.solution;
      this.current = this.continueState.current;
      this.buildGrid();
      this.buildNumberPad();
      this.buildHintUndoRow();
      this.setupKeyboard();
      return;
    }

    const loadingText = this.add
      .text(GAME_WIDTH / 2, PLAYFIELD_Y + 150 + VERTICAL_OFFSET, "GENERATING...", {
        fontFamily: FONT_FAMILY,
        fontSize: "11px",
        color: "#545a41",
      })
      .setOrigin(0.5);

    this.time.delayedCall(30, () => {
      const level = DIFFICULTIES[this.difficultyIndex] ?? DIFFICULTIES[0];
      const { puzzle, solution } = generatePuzzle(level.clues);
      this.puzzle = puzzle;
      this.solution = solution;
      this.current = puzzle.map((row) => [...row]);

      let empty = 0;
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (puzzle[r][c] === 0) empty += 1;
        }
      }
      this.totalEmpty = empty;

      loadingText.destroy();
      this.buildGrid();
      this.buildNumberPad();
      this.buildHintUndoRow();
      this.setupKeyboard();
    });
  }

  private setupKeyboard(): void {
    this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
      if (this.ended) return;
      if (event.key >= "1" && event.key <= "9") {
        this.enterDigit(Number(event.key));
        return;
      }
      switch (event.key) {
        case "Backspace":
        case "Delete":
        case "0":
          this.clearSelected();
          break;
        case "ArrowUp":
          event.preventDefault();
          this.moveSelection(0, -1);
          break;
        case "ArrowDown":
          event.preventDefault();
          this.moveSelection(0, 1);
          break;
        case "ArrowLeft":
          event.preventDefault();
          this.moveSelection(-1, 0);
          break;
        case "ArrowRight":
          event.preventDefault();
          this.moveSelection(1, 0);
          break;
      }
    });
  }

  private moveSelection(dcol: number, drow: number): void {
    const base = this.selected ?? { row: 0, col: 0 };
    const row = Phaser.Math.Clamp(base.row + drow, 0, GRID_SIZE - 1);
    const col = Phaser.Math.Clamp(base.col + dcol, 0, GRID_SIZE - 1);
    this.selectCell(row, col);
  }

  private drawHeader(): void {
    const gridWidth = GRID_SIZE * CELL;
    const gridLeft = (GAME_WIDTH - gridWidth) / 2;
    this.scoreText = this.add.text(gridLeft, 36 + VERTICAL_OFFSET, `SCORE ${this.score}`, {
      fontFamily: FONT_FAMILY,
      fontSize: "11px",
      color: "#16170f",
    });
    this.livesText = this.add
      .text(gridLeft + gridWidth, 36 + VERTICAL_OFFSET, `LIVES ${this.lives}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "11px",
        color: "#16170f",
      })
      .setOrigin(1, 0);
  }

  private buildGrid(): void {
    const gridWidth = GRID_SIZE * CELL;
    this.gridX = (GAME_WIDTH - gridWidth) / 2;
    this.gridY = PLAYFIELD_Y + 8 + VERTICAL_OFFSET;

    this.add
      .rectangle(
        this.gridX + gridWidth / 2,
        this.gridY + gridWidth / 2,
        gridWidth + 4,
        gridWidth + 4,
        0x000000,
        0
      )
      .setStrokeStyle(2, APP_COLORS.ACCENT);

    for (let row = 0; row < GRID_SIZE; row++) {
      const rowCells: CellState[] = [];
      for (let col = 0; col < GRID_SIZE; col++) {
        const x = this.gridX + col * CELL + CELL / 2;
        const y = this.gridY + row * CELL + CELL / 2;
        const given = this.puzzle[row][col] !== 0;
        const rect = this.add
          .rectangle(x, y, CELL - 1, CELL - 1, SUDOKU_COLORS.CELL_BG)
          .setStrokeStyle(1, SUDOKU_COLORS.GRID_LINE, 0.35)
          .setInteractive({ useHandCursor: true });
        const value = this.current[row][col];
        const text = this.add
          .text(x, y, value ? String(value) : "", {
            fontFamily: FONT_FAMILY,
            fontSize: "20px",
            color: given ? "#16170f" : "#545a41",
          })
          .setOrigin(0.5);
        // Pencil marks sit in a small 3x3 block inside the cell.
        const notesText = this.add
          .text(x, y, "", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#16170f", align: "center", lineSpacing: 3 })
          .setOrigin(0.5);
        rect.on("pointerdown", () => this.selectCell(row, col));
        rowCells.push({ row, col, given, rect, text, notes: new Set<number>(), notesText });
      }
      this.cells.push(rowCells);
    }

    this.drawBoxLines(gridWidth);
  }

  private drawBoxLines(gridWidth: number): void {
    const g = this.add.graphics();
    g.lineStyle(3, SUDOKU_COLORS.BOX_LINE, 1);
    g.beginPath();
    for (let i = 0; i <= GRID_SIZE; i += 3) {
      const x = this.gridX + i * CELL;
      g.moveTo(x, this.gridY);
      g.lineTo(x, this.gridY + gridWidth);
      const y = this.gridY + i * CELL;
      g.moveTo(this.gridX, y);
      g.lineTo(this.gridX + gridWidth, y);
    }
    g.strokePath();
  }

  private buildNumberPad(): void {
    const gridWidth = GRID_SIZE * CELL;
    const cols = 3;
    const rows = 3;
    const btnW = 130;
    const btnH = 70;
    const gapX = 12;
    const gapY = 12;
    const padWidth = cols * btnW + (cols - 1) * gapX;
    const padX = (GAME_WIDTH - padWidth) / 2;
    const padTop = this.gridY + gridWidth + 20;

    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const digit = i + 1;
      const x = padX + col * (btnW + gapX) + btnW / 2;
      const y = padTop + row * (btnH + gapY) + btnH / 2;
      this.makeNumberButton(x, y, btnW, btnH, String(digit), () => this.enterDigit(digit));
    }

    const padBottom = padTop + rows * btnH + (rows - 1) * gapY;
    const clearHeight = 48;
    const clearGap = 20;
    const clearY = padBottom + clearGap + clearHeight / 2;
    // CLEAR and the NOTES switch share the row under the number pad.
    const halfW = (padWidth - gapX) / 2;
    this.makeNumberButton(padX + halfW / 2, clearY, halfW, clearHeight, "CLEAR", () => this.clearSelected());
    this.notesButtonText = this.makeNumberButton(padX + padWidth - halfW / 2, clearY, halfW, clearHeight, "NOTES: OFF", () =>
      this.toggleNotesMode()
    );
    this.notesButtonText.setFontSize(12);
    this.numberPadBottom = clearY + clearHeight / 2;
  }

  private buildHintUndoRow(): void {
    const btnW = 199;
    const btnH = 60;
    const gap = 16;
    const centerX = GAME_WIDTH / 2;
    const rowY = this.numberPadBottom + 30 + btnH / 2;
    this.hintButtonText = this.makeIconButton(centerX - btnW / 2 - gap / 2, rowY, btnW, btnH, "hint", () => this.useHint());
    this.undoButtonText = this.makeIconButton(centerX + btnW / 2 + gap / 2, rowY, btnW, btnH, "undo", () => this.undo());
    this.updateResourceText();
  }

  private makeNumberButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    onClick: () => void
  ): Phaser.GameObjects.Text {
    const bg = this.add
      .rectangle(x, y, w, h, GB.DARK)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive({ useHandCursor: true });
    const text = this.add
      .text(x, y, label, { fontFamily: FONT_FAMILY, fontSize: "16px", color: "#abb18c" })
      .setOrigin(0.5);
    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      sfx.select();
      onClick();
    });
    return text;
  }

  private makeIconButton(
    x: number,
    y: number,
    w: number,
    h: number,
    icon: "hint" | "undo",
    onClick: () => void
  ): Phaser.GameObjects.Text {
    const bg = this.add
      .rectangle(x, y, w, h, GB.DARK)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive({ useHandCursor: true });
    const iconX = x - w * 0.16;
    if (icon === "hint") drawBulbIcon(this, iconX, y, h * 0.5);
    else drawUndoIcon(this, iconX, y, h * 0.5);
    const text = this.add
      .text(x + w * 0.12, y, "", { fontFamily: FONT_FAMILY, fontSize: "16px", color: "#abb18c" })
      .setOrigin(0, 0.5);
    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      sfx.select();
      onClick();
    });
    return text;
  }

  private updateResourceText(): void {
    this.hintButtonText.setText(this.hintsLeft > 0 ? `${this.hintsLeft}` : AdsManager.isAdFree ? "+" : "AD");
    this.undoButtonText.setText(this.undosLeft > 0 ? `${this.undosLeft}` : AdsManager.isAdFree ? "+" : "AD");
  }

  private useHint(): void {
    if (this.ended) return;
    if (this.hintsLeft <= 0) {
      this.promptForAd("hint");
      return;
    }
    let target = this.selected;
    if (!target || this.current[target.row][target.col] !== 0) {
      target = this.findEmptyCell();
    }
    if (!target) return;
    const { row, col } = target;
    const cell = this.cells[row][col];
    const prevValue = this.current[row][col];
    const digit = this.solution[row][col];
    this.current[row][col] = digit;
    cell.text.setText(String(digit));
    cell.notes.clear();
    this.drawNotes(cell);
    this.clearNotesFor(row, col, digit);
    this.filledCount += 1;
    this.moveHistory.push({ row, col, prevValue, wasMistake: false, scoreDelta: 0, filledDelta: 1 });
    this.hintsLeft -= 1;
    this.updateResourceText();
    sfx.select();
    if (this.filledCount >= this.totalEmpty) {
      this.endGame(true);
    }
  }

  private findEmptyCell(): SelectedCell | null {
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (this.current[r][c] === 0) return { row: r, col: c };
      }
    }
    return null;
  }

  private undo(): void {
    if (this.ended) return;
    // Nothing to take back: do not spend an undo or offer an ad for one.
    if (this.moveHistory.length === 0) return;
    if (this.undosLeft <= 0) {
      this.promptForAd("undo");
      return;
    }
    const move = this.moveHistory.pop();
    if (!move) return;
    if (move.wasMistake) {
      this.lives += 1;
      this.livesText.setText(`LIVES ${this.lives}`);
    } else {
      this.current[move.row][move.col] = move.prevValue;
      this.cells[move.row][move.col].text.setText(move.prevValue ? String(move.prevValue) : "");
      this.filledCount -= move.filledDelta;
      this.score -= move.scoreDelta;
      const key = `${move.row},${move.col}`;
      if (move.scoreDelta > 0) this.earned.delete(key);
      else if (move.scoreDelta < 0) this.earned.add(key);
      this.scoreText.setText(`SCORE ${this.score}`);
    }
    this.undosLeft -= 1;
    this.updateResourceText();
    sfx.move();
  }

  private promptForAd(kind: "hint" | "undo"): void {
    // Remove Ads owners get the refill straight away, with no ad.
    if (this.adRequestInProgress) return;
    this.adRequestInProgress = true;
    // The button reads "..." while the video loads, so it never looks dead.
    if (!AdsManager.isAdFree) (kind === "hint" ? this.hintButtonText : this.undoButtonText).setText("...");
    AdsManager.showRewarded(
      kind === "hint" ? "hints" : "undos",
      () => {
        if (kind === "hint") this.hintsLeft += AD_REPLENISH_AMOUNT;
        else this.undosLeft += AD_REPLENISH_AMOUNT;
        this.updateResourceText();
        this.adRequestInProgress = false;
      },
      () => {
        this.adRequestInProgress = false;
        this.updateResourceText();
        if (!AdsManager.isAdFree) showToast(this, "NO AD RIGHT NOW");
      }
    );
  }

  private selectCell(row: number, col: number): void {
    if (this.ended) return;
    sfx.select();
    if (this.selected) {
      const prev = this.cells[this.selected.row][this.selected.col];
      prev.rect.setFillStyle(SUDOKU_COLORS.CELL_BG);
    }
    this.selected = { row, col };
    this.cells[row][col].rect.setFillStyle(SUDOKU_COLORS.SELECTED);
  }

  private toggleNotesMode(): void {
    this.notesMode = !this.notesMode;
    this.notesButtonText.setText(this.notesMode ? "NOTES: ON" : "NOTES: OFF");
  }

  private drawNotes(cell: CellState): void {
    if (cell.notes.size === 0) {
      cell.notesText.setText("");
      return;
    }
    const mark = (d: number): string => (cell.notes.has(d) ? String(d) : " ");
    cell.notesText.setText([1, 4, 7].map((d) => `${mark(d)} ${mark(d + 1)} ${mark(d + 2)}`).join("\n"));
  }

  /** A placed digit rubs out that pencil mark along its row, column and box. */
  private clearNotesFor(row: number, col: number, digit: number): void {
    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const related = r === row || c === col || (r >= boxRow && r < boxRow + 3 && c >= boxCol && c < boxCol + 3);
        const other = this.cells[r][c];
        if (related && other.notes.delete(digit)) this.drawNotes(other);
      }
    }
  }

  private enterDigit(digit: number): void {
    if (this.ended || !this.selected) return;
    const { row, col } = this.selected;
    const cell = this.cells[row][col];
    if (cell.given || this.current[row][col] === digit) return;

    // Notes mode: pencil the digit in (or rub it out). No life is at risk.
    if (this.notesMode) {
      if (this.current[row][col] !== 0) return;
      if (!cell.notes.delete(digit)) cell.notes.add(digit);
      this.drawNotes(cell);
      return;
    }

    if (this.solution[row][col] === digit) {
      this.current[row][col] = digit;
      cell.text.setText(String(digit));
      cell.notes.clear();
      this.drawNotes(cell);
      this.clearNotesFor(row, col, digit);
      sfx.score();
      this.score += 10;
      this.earned.add(`${row},${col}`);
      this.scoreText.setText(`SCORE ${this.score}`);
      this.filledCount += 1;
      this.moveHistory.push({ row, col, prevValue: 0, wasMistake: false, scoreDelta: 10, filledDelta: 1 });
      if (this.filledCount >= this.totalEmpty) {
        this.endGame(true);
      }
    } else {
      sfx.hurt();
      this.lives -= 1;
      this.livesText.setText(`LIVES ${this.lives}`);
      this.moveHistory.push({ row, col, prevValue: 0, wasMistake: true, scoreDelta: 0, filledDelta: 0 });
      if (this.lives <= 0) {
        this.endGame(false);
      }
    }
  }

  private clearSelected(): void {
    if (this.ended || !this.selected) return;
    const { row, col } = this.selected;
    const cell = this.cells[row][col];
    if (cell.given) return;
    if (cell.notes.size > 0) {
      cell.notes.clear();
      this.drawNotes(cell);
    }
    if (this.current[row][col] !== 0) {
      const prevValue = this.current[row][col];
      this.current[row][col] = 0;
      cell.text.setText("");
      this.filledCount -= 1;
      // Clearing a correct digit takes its 10 points back, so CLEAR then
      // re-enter cannot farm points (QA F3). Undo gives them back.
      const key = `${row},${col}`;
      const scoreDelta = this.earned.delete(key) ? -10 : 0;
      this.score += scoreDelta;
      this.scoreText.setText(`SCORE ${this.score}`);
      this.moveHistory.push({ row, col, prevValue, wasMistake: false, scoreDelta, filledDelta: -1 });
    }
  }

  private async endGame(win: boolean): Promise<void> {
    // Two losing events in one frame must not end the game twice.
    if (this.endStarted) return;
    this.endStarted = true;
    this.ended = true;
    if (win) {
      sfx.win();
      // Win bonus: up to 600 for speed (1 less per second) plus 50 per life left.
      const seconds = Math.floor((this.carriedMs + this.clock.elapsedMs()) / 1000);
      this.score += Math.max(0, 600 - seconds) + this.lives * 50;
    } else sfx.gameOver();
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const highScore = Math.max(saved.highScores["sudoku"] ?? 0, this.score);
    const updated = {
      ...saved,
      highScores: { ...saved.highScores, sudoku: highScore },
    };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
    const resumeState: ContinueState | undefined = win
      ? undefined
      : {
          difficultyIndex: this.difficultyIndex,
          score: this.score,
          puzzle: this.puzzle,
          solution: this.solution,
          current: this.current,
          filledCount: this.filledCount,
          totalEmpty: this.totalEmpty,
          playedMs: this.carriedMs + this.clock.elapsedMs(),
        };
    this.scene.start("Sudoku.GameOver", { win, score: this.score, highScore, resumeState, continued: this.continueState !== null });
  }
}
