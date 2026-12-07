import { freeAllowance } from "../../../systems/freeAllowance";
import Phaser from "phaser";
import { gameUnits } from "../../../platform/sharpRendering";
import { GAME_WIDTH, GAME_HEIGHT, FONT_FAMILY, COLORS as APP_COLORS } from "../../../config/AppConfig";
import { CARD, SOL_COLORS, GAMEPLAY } from "../config";
import {
  Board,
  Card,
  SUITS,
  dealBoard,
  canAutoComplete,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  isRedGroup,
  isWon,
  nextAutoStep,
  suitSymbol,
} from "../engine";
import { CardView } from "../entities/CardView";
import { getPlatformAdapter } from "../../../platform";
import { sfx } from "../../../systems/SoundManager";
import { createPauseButton } from "../../../ui/createPauseButton";
import { createInfoButton } from "../../../ui/createInfoButton";
import { getGameMeta } from "../../../hub/gameRegistry";
import { AdsManager } from "../../../systems/AdsManager";
import { showToast } from "../../../ui/toast";
import { GB } from "../../../config/AppConfig";
import { drawBulbIcon, drawUndoIcon } from "../../../ui/icons";
import { countFinishedGame } from "../../../ui/addGameOverExtras";
import { leaveOnce } from "../../../ui/leaveOnce";
import { Stats } from "../../../systems/Stats";
import { PlayServices } from "../../../systems/PlayServices";

const MARGIN_X = (GAME_WIDTH - (7 * CARD.WIDTH + 6 * CARD.GAP)) / 2;

// Shifts the title/score/board block down so it's centered in the taller
// canvas (assuming a typical worst-case tableau cascade depth) instead of
// clustering near the top. The pause/hint/undo row at the very top is left
// alone — those are persistent controls, not part of the scrolling board.
const CONTENT_TOP = 18;
const CONTENT_BOTTOM = 600;
const VERTICAL_OFFSET = (GAME_HEIGHT - (CONTENT_BOTTOM - CONTENT_TOP)) / 2 - CONTENT_TOP;

const TOP_ROW_Y = 130 + VERTICAL_OFFSET;
const TABLEAU_TOP_Y = 226 + VERTICAL_OFFSET;
const STOCK_COL = 0;
const WASTE_COL = 1;
const FOUNDATION_COLS = [3, 4, 5, 6];

// 1.7.2 (revenue review): 2 free per game (was 5); a video gives 3 more.
// Remote Config free_hints / free_undos (RemoteSettings.ts) can change them;
// builds with no ads at all keep the old 5 (freeAllowance.ts).
const START_HINTS = (): number => freeAllowance("free_hints");
const START_UNDOS = (): number => freeAllowance("free_undos");
const AD_REPLENISH_AMOUNT = 3;
const AUTO_MOVE_MS = 110;

function colX(i: number): number {
  return MARGIN_X + i * (CARD.WIDTH + CARD.GAP) + CARD.WIDTH / 2;
}

interface Selection {
  source: "waste" | "tableau";
  col?: number;
  cards: Card[];
}

type PileRef = { pile: "waste" } | { pile: "tableau"; col: number };

type HistoryEntry =
  | { type: "draw"; cardId: number }
  | { type: "recycle"; cardIds: number[] }
  | {
      type: "move";
      cardIds: number[];
      from: PileRef;
      to: { pile: "tableau" | "foundation"; col: number };
      flippedCardId: number | null;
      scoreDelta: number;
    };

interface HintTarget {
  cardId: number;
  destX: number;
  destY: number;
}

export class GameScene extends Phaser.Scene {
  private board!: Board;
  private views = new Map<number, CardView>();
  private selection: Selection | null = null;
  private score = 0;
  private moves = 0;
  private scoreText!: Phaser.GameObjects.Text;
  private ended = false;
  private history: HistoryEntry[] = [];
  private hintsLeft = START_HINTS();
  private undosLeft = START_UNDOS();
  private hintButtonText!: Phaser.GameObjects.Text;
  private undoButtonText!: Phaser.GameObjects.Text;
  private adRequestInProgress = false;
  private autoButton!: Phaser.GameObjects.Container;
  private autoRunning = false;

  constructor() {
    super("Solitaire.Game");
  }

  init(): void {
    this.board = dealBoard();
    this.views.clear();
    this.selection = null;
    this.score = 0;
    this.moves = 0;
    this.ended = false;
    this.history = [];
    this.hintsLeft = START_HINTS();
    this.undosLeft = START_UNDOS();
    this.adRequestInProgress = false;
    this.autoRunning = false;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(APP_COLORS.BACKGROUND);
    this.drawHeader();
    this.drawSlots();
    this.buildCardViews();
    this.renderBoard();
    createPauseButton(this);
    const meta = getGameMeta("solitaire");
    createInfoButton(this, meta.title, meta.howToPlay);
    this.buildResourceButtons();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.moveDrag(p));
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.endDrag(p));
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, (p: Phaser.Input.Pointer) => this.endDrag(p));
    // A finger lifted over the pause menu never reaches this scene: put any
    // carried cards back so they are not left floating.
    const dropDrag = (): void => {
      if (!this.drag) return;
      this.drag = null;
      this.clearSelection();
      this.renderBoard();
    };
    this.events.on(Phaser.Scenes.Events.PAUSE, dropDrag);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.PAUSE, dropDrag));
  }

  private drawHeader(): void {
    this.scoreText = this.add.text(MARGIN_X, 28 + VERTICAL_OFFSET, "SCORE 0   MOVES 0", {
      fontFamily: FONT_FAMILY,
      fontSize: "9px",
      color: "#16170f",
    });
    this.buildNewDealButton(GAME_WIDTH - MARGIN_X - 52, 32 + VERTICAL_OFFSET);
  }

  /** Small NEW DEAL button on the score row, for a deal that is stuck. It
   * asks once ("SURE?") so a stray tap cannot throw a game away. */
  private buildNewDealButton(x: number, y: number): void {
    const bg = this.add
      .rectangle(x, y, 104, 26, GB.DARK)
      .setStrokeStyle(2, GB.DARKEST)
      .setInteractive({
        hitArea: new Phaser.Geom.Rectangle(-6, -10, 116, 46),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      });
    const label = this.add
      .text(x, y + 1, "NEW DEAL", { fontFamily: FONT_FAMILY, fontSize: "9px", color: "#abb18c" })
      .setOrigin(0.5);
    let armed = false;
    bg.on("pointerdown", () => {
      if (this.ended || this.autoRunning) return;
      sfx.select();
      if (armed) {
        this.abandonDeal();
        return;
      }
      armed = true;
      label.setText("SURE?");
      this.time.delayedCall(2500, () => {
        armed = false;
        if (label.active) label.setText("NEW DEAL");
      });
    });
  }

  /** NEW DEAL on a deal that was really played (10 moves or more) counts as a
   * finished game, like a lost run in the other games: it is added to the
   * stats and the usual between-games ad may show. The score is not kept,
   * because Solitaire only scores a win. */
  private abandonDeal(): void {
    if (this.moves < 10) {
      this.scene.restart();
      return;
    }
    this.ended = true;
    countFinishedGame();
    Stats.recordGame("solitaire", 0);
    PlayServices.afterGame("solitaire", 0);
    leaveOnce(this, (done) => AdsManager.showBreak(done), () => this.scene.restart());
  }

  private drawSlots(): void {
    const stockSlot = this.add
      .rectangle(colX(STOCK_COL), TOP_ROW_Y, CARD.WIDTH, CARD.HEIGHT, 0x000000, 0)
      .setStrokeStyle(2, SOL_COLORS.SLOT_BORDER)
      .setInteractive({ useHandCursor: true });
    stockSlot.on("pointerdown", () => this.drawFromStock());

    this.add
      .rectangle(colX(WASTE_COL), TOP_ROW_Y, CARD.WIDTH, CARD.HEIGHT, 0x000000, 0)
      .setStrokeStyle(2, SOL_COLORS.SLOT_BORDER);

    SUITS.forEach((suit, f) => {
      const x = colX(FOUNDATION_COLS[f]);
      const slot = this.add
        .rectangle(x, TOP_ROW_Y, CARD.WIDTH, CARD.HEIGHT, 0x000000, 0)
        .setStrokeStyle(2, SOL_COLORS.SLOT_BORDER)
        .setInteractive({ useHandCursor: true });
      slot.on("pointerdown", () => this.tryMoveSelectionToFoundation(f));
      this.add
        .text(x, TOP_ROW_Y, suitSymbol(suit), {
          fontFamily: FONT_FAMILY,
          fontSize: "17px",
          color: isRedGroup(suit) ? SOL_COLORS.LIGHT_SUIT : SOL_COLORS.DARK_SUIT,
        })
        .setOrigin(0.5)
        .setAlpha(0.45);
    });

    for (let col = 0; col < 7; col++) {
      const slot = this.add
        .rectangle(colX(col), TABLEAU_TOP_Y, CARD.WIDTH, CARD.HEIGHT, 0x000000, 0)
        .setStrokeStyle(2, SOL_COLORS.SLOT_BORDER)
        .setInteractive({ useHandCursor: true });
      slot.on("pointerdown", () => this.tryMoveSelectionToTableau(col));
    }
  }

  private buildResourceButtons(): void {
    const btnW = 180;
    const btnH = 50;
    const gap = 16;
    const centerX = GAME_WIDTH / 2;
    const rowY = CONTENT_BOTTOM + 40 + VERTICAL_OFFSET;
    this.hintButtonText = this.makeSmallButton(centerX - btnW / 2 - gap / 2, rowY, btnW, btnH, "hint", () => this.useHint());
    this.undoButtonText = this.makeSmallButton(centerX + btnW / 2 + gap / 2, rowY, btnW, btnH, "undo", () => this.undo());
    this.updateResourceText();
    this.buildAutoButton(centerX, rowY, btnW * 2 + gap, btnH);
  }

  // Covers the hint/undo row once the deal is solved (they're no use then),
  // so it never overlaps a long tableau column.
  private buildAutoButton(x: number, y: number, w: number, h: number): void {
    const bg = this.add
      .rectangle(0, 0, w, h, GB.DARK)
      .setStrokeStyle(3, GB.DARKEST)
      .setInteractive({ useHandCursor: true });
    const label = this.add
      .text(0, 0, "AUTO COMPLETE", { fontFamily: FONT_FAMILY, fontSize: "14px", color: "#abb18c" })
      .setOrigin(0.5);
    bg.on("pointerover", () => bg.setFillStyle(GB.DARKEST));
    bg.on("pointerout", () => bg.setFillStyle(GB.DARK));
    bg.on("pointerdown", () => {
      sfx.select();
      this.startAutoComplete();
    });
    this.autoButton = this.add.container(x, y, [bg, label]).setDepth(1000).setVisible(false);
    this.updateAutoButton();
  }

  private updateAutoButton(): void {
    if (!this.autoButton) return;
    this.autoButton.setVisible(!this.ended && !this.autoRunning && canAutoComplete(this.board));
  }

  private startAutoComplete(): void {
    if (this.ended || this.autoRunning || !canAutoComplete(this.board)) return;
    this.autoRunning = true;
    this.clearSelection();
    this.updateAutoButton();
    // Drawing must surface a playable card within one full pass of the deck;
    // if it doesn't, stop rather than cycle forever.
    let drawsWithoutProgress = 0;
    const timer = this.time.addEvent({
      delay: AUTO_MOVE_MS,
      loop: true,
      callback: () => {
        let step = this.ended ? null : nextAutoStep(this.board);
        if (step?.kind === "draw") {
          drawsWithoutProgress += 1;
          if (drawsWithoutProgress > this.board.stock.length + this.board.waste.length + 2) step = null;
        } else {
          drawsWithoutProgress = 0;
        }
        if (!step) {
          timer.remove();
          this.autoRunning = false;
          this.updateAutoButton();
          return;
        }
        if (step.kind === "draw") {
          this.drawFromStock(true);
        } else if (step.kind === "waste") {
          this.selection = { source: "waste", cards: [this.board.waste[this.board.waste.length - 1]] };
          this.tryMoveSelectionToFoundation(step.foundation);
        } else {
          const column = this.board.tableau[step.col];
          this.selection = { source: "tableau", col: step.col, cards: [column[column.length - 1]] };
          this.tryMoveSelectionToFoundation(step.foundation);
        }
      },
    });
  }

  private makeSmallButton(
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
    if (icon === "hint") drawBulbIcon(this, iconX, y, h * 0.6);
    else drawUndoIcon(this, iconX, y, h * 0.6);
    const text = this.add
      .text(x + w * 0.12, y, "", { fontFamily: FONT_FAMILY, fontSize: "14px", color: "#abb18c" })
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

  private buildCardViews(): void {
    const allCards: Card[] = [
      ...this.board.tableau.flat(),
      ...this.board.foundations.flat(),
      ...this.board.waste,
      ...this.board.stock,
    ];
    allCards.forEach((card) => {
      const view = new CardView(this, card);
      view.onTap((pointer) => {
        this.handleCardTap(card.id);
        this.startDrag(card.id, pointer);
      });
      this.views.set(card.id, view);
    });
  }

  private renderBoard(): void {
    this.board.stock.forEach((card, i) => {
      const view = this.views.get(card.id)!;
      const isTop = i === this.board.stock.length - 1;
      view.refresh();
      view.setPosition(colX(STOCK_COL), TOP_ROW_Y);
      view.setDepth(i);
      view.setVisible(isTop);
      view.setInputEnabled(isTop);
    });

    this.board.waste.forEach((card, i) => {
      const view = this.views.get(card.id)!;
      const isTop = i === this.board.waste.length - 1;
      view.refresh();
      view.setPosition(colX(WASTE_COL), TOP_ROW_Y);
      view.setDepth(i);
      view.setVisible(isTop);
      view.setInputEnabled(isTop);
    });

    this.board.foundations.forEach((pile, f) => {
      pile.forEach((card, i) => {
        const view = this.views.get(card.id)!;
        const isTop = i === pile.length - 1;
        view.refresh();
        view.setPosition(colX(FOUNDATION_COLS[f]), TOP_ROW_Y);
        view.setDepth(i);
        view.setVisible(isTop);
        view.setInputEnabled(isTop);
      });
    });

    this.board.tableau.forEach((column, col) => {
      let y = TABLEAU_TOP_Y;
      column.forEach((card, i) => {
        const view = this.views.get(card.id)!;
        view.refresh();
        view.setPosition(colX(col), y);
        view.setDepth(i);
        view.setVisible(true);
        view.setInputEnabled(card.faceUp);
        y += card.faceUp ? CARD.STACK_OFFSET_FACEUP : CARD.STACK_OFFSET_FACEDOWN;
      });
    });
    this.updateAutoButton();
  }

  private locateCard(id: number): { pile: "tableau" | "waste" | "foundation" | "stock"; col: number; index: number } | null {
    for (let col = 0; col < 7; col++) {
      const idx = this.board.tableau[col].findIndex((c) => c.id === id);
      if (idx >= 0) return { pile: "tableau", col, index: idx };
    }
    const wasteIdx = this.board.waste.findIndex((c) => c.id === id);
    if (wasteIdx >= 0) return { pile: "waste", col: -1, index: wasteIdx };
    for (let f = 0; f < 4; f++) {
      const fIdx = this.board.foundations[f].findIndex((c) => c.id === id);
      if (fIdx >= 0) return { pile: "foundation", col: f, index: fIdx };
    }
    const stockIdx = this.board.stock.findIndex((c) => c.id === id);
    if (stockIdx >= 0) return { pile: "stock", col: -1, index: stockIdx };
    return null;
  }

  // ---- Drag and drop: press a card (or the run under it) and slide it onto
  // a column or foundation. A press that does not move stays a tap.

  private drag: { views: { view: CardView; dx: number; dy: number }[]; x: number; y: number; moved: boolean } | null = null;

  private startDrag(id: number, pointer: Phaser.Input.Pointer): void {
    this.drag = null;
    if (this.ended || this.autoRunning || !this.selection || this.selection.cards[0].id !== id) return;
    const x = gameUnits(pointer.x);
    const y = gameUnits(pointer.y);
    const views = this.selection.cards.map((c) => {
      const view = this.views.get(c.id)!;
      return { view, dx: view.x - x, dy: view.y - y };
    });
    this.drag = { views, x, y, moved: false };
  }

  private moveDrag(pointer: Phaser.Input.Pointer): void {
    if (!this.drag || !pointer.isDown) return;
    const x = gameUnits(pointer.x);
    const y = gameUnits(pointer.y);
    if (!this.drag.moved && Math.hypot(x - this.drag.x, y - this.drag.y) < 10) return;
    this.drag.moved = true;
    this.drag.views.forEach(({ view, dx, dy }, i) => view.setPosition(x + dx, y + dy).setDepth(2000 + i));
  }

  private endDrag(pointer: Phaser.Input.Pointer): void {
    const drag = this.drag;
    this.drag = null;
    if (!drag || !drag.moved || !this.selection) return;
    // Drop point: the middle of the top card being carried.
    const lead = drag.views[0];
    const x = gameUnits(pointer.x) + lead.dx;
    const y = gameUnits(pointer.y) + lead.dy;
    const reach = CARD.WIDTH / 2 + CARD.GAP;
    let moved = false;
    if (y < TOP_ROW_Y + CARD.HEIGHT) {
      const f = FOUNDATION_COLS.findIndex((col) => Math.abs(x - colX(col)) < reach);
      if (f >= 0) moved = this.tryMoveSelectionToFoundation(f);
    }
    if (!moved) {
      let best = -1;
      let bestDist = Infinity;
      for (let col = 0; col < this.board.tableau.length; col++) {
        const d = Math.abs(x - colX(col));
        if (d < reach && d < bestDist) {
          best = col;
          bestDist = d;
        }
      }
      if (best >= 0 && y > TOP_ROW_Y + CARD.HEIGHT / 2) moved = this.tryMoveSelectionToTableau(best);
    }
    if (!moved) {
      // Not a legal spot: the cards slide back and the selection is dropped.
      this.clearSelection();
      this.renderBoard();
    }
  }

  private handleCardTap(id: number): void {
    if (this.ended || this.autoRunning) return;
    const loc = this.locateCard(id);
    if (!loc) return;

    if (loc.pile === "stock") {
      this.drawFromStock();
      return;
    }

    if (loc.pile === "foundation") {
      this.tryMoveSelectionToFoundation(loc.col);
      return;
    }

    // Tapping the selected card a second time sends it to its foundation.
    if (this.selection && this.selection.cards.length === 1 && this.selection.cards[0].id === id) {
      for (let f = 0; f < this.board.foundations.length; f++) {
        if (this.tryMoveSelectionToFoundation(f)) return;
      }
    }

    if (this.selection && loc.pile === "tableau") {
      if (this.tryMoveSelectionToTableau(loc.col)) return;
    }

    this.clearSelection();

    if (loc.pile === "waste") {
      if (loc.index !== this.board.waste.length - 1) return;
      this.setSelection({ source: "waste", cards: [this.board.waste[loc.index]] });
    } else if (loc.pile === "tableau") {
      const card = this.board.tableau[loc.col][loc.index];
      if (!card.faceUp) return;
      const group = this.board.tableau[loc.col].slice(loc.index);
      this.setSelection({ source: "tableau", col: loc.col, cards: group });
    }
  }

  private setSelection(sel: Selection): void {
    this.selection = sel;
    sel.cards.forEach((c) => this.views.get(c.id)?.setHighlighted(true));
    sfx.select();
  }

  private clearSelection(): void {
    if (!this.selection) return;
    this.selection.cards.forEach((c) => this.views.get(c.id)?.setHighlighted(false));
    this.selection = null;
  }

  private removeSelectionFromSource(): number | null {
    if (!this.selection) return null;
    if (this.selection.source === "waste") {
      this.board.waste.pop();
      return null;
    }
    if (this.selection.source === "tableau" && this.selection.col !== undefined) {
      const col = this.selection.col;
      const count = this.selection.cards.length;
      this.board.tableau[col].splice(this.board.tableau[col].length - count, count);
      const newTop = this.board.tableau[col][this.board.tableau[col].length - 1];
      if (newTop && !newTop.faceUp) {
        newTop.faceUp = true;
        return newTop.id;
      }
    }
    return null;
  }

  private selectionSourceRef(): PileRef {
    if (!this.selection) throw new Error("no selection");
    return this.selection.source === "waste" ? { pile: "waste" } : { pile: "tableau", col: this.selection.col ?? 0 };
  }

  private tryMoveSelectionToTableau(col: number): boolean {
    if (!this.selection) return false;
    const [firstCard] = this.selection.cards;
    if (this.selection.source === "tableau" && this.selection.col === col) {
      this.clearSelection();
      return false;
    }
    if (!canPlaceOnTableau(firstCard, this.board.tableau[col])) return false;
    const moved = this.selection.cards;
    const from = this.selectionSourceRef();
    const flippedCardId = this.removeSelectionFromSource();
    this.board.tableau[col].push(...moved);
    this.history.push({
      type: "move",
      cardIds: moved.map((c) => c.id),
      from,
      to: { pile: "tableau", col },
      flippedCardId,
      scoreDelta: 0,
    });
    this.clearSelection();
    this.moves += 1;
    sfx.move();
    this.renderBoard();
    this.updateHeader();
    return true;
  }

  private tryMoveSelectionToFoundation(foundationIndex: number): boolean {
    if (!this.selection) return false;
    if (this.selection.cards.length !== 1) return false;
    const card = this.selection.cards[0];
    if (!canPlaceOnFoundation(card, this.board.foundations[foundationIndex])) return false;
    const from = this.selectionSourceRef();
    const flippedCardId = this.removeSelectionFromSource();
    this.board.foundations[foundationIndex].push(card);
    this.history.push({
      type: "move",
      cardIds: [card.id],
      from,
      to: { pile: "foundation", col: foundationIndex },
      flippedCardId,
      scoreDelta: GAMEPLAY.SCORE_PER_FOUNDATION_CARD,
    });
    this.clearSelection();
    this.moves += 1;
    this.score += GAMEPLAY.SCORE_PER_FOUNDATION_CARD;
    sfx.score();
    this.renderBoard();
    this.updateHeader();
    if (isWon(this.board)) {
      this.handleWin();
    }
    return true;
  }

  private drawFromStock(fromAutoComplete = false): void {
    if (this.ended || (this.autoRunning && !fromAutoComplete)) return;
    this.clearSelection();
    if (this.board.stock.length > 0) {
      const card = this.board.stock.pop();
      if (!card) return;
      card.faceUp = true;
      this.board.waste.push(card);
      this.history.push({ type: "draw", cardId: card.id });
    } else if (this.board.waste.length > 0) {
      const order = this.board.waste.map((c) => c.id);
      while (this.board.waste.length > 0) {
        const card = this.board.waste.pop();
        if (!card) break;
        card.faceUp = false;
        this.board.stock.push(card);
      }
      this.history.push({ type: "recycle", cardIds: order });
    } else {
      return;
    }
    sfx.move();
    this.renderBoard();
  }

  private undo(): void {
    if (this.ended || this.autoRunning) return;
    // Nothing to take back: do not offer an ad for an undo that cannot be used.
    if (this.history.length === 0) return;
    if (this.undosLeft <= 0) {
      this.promptForAd("undo");
      return;
    }
    const entry = this.history.pop();
    if (!entry) return;
    this.clearSelection();

    if (entry.type === "draw") {
      const card = this.views.get(entry.cardId)?.card;
      if (card) {
        this.board.waste.pop();
        card.faceUp = false;
        this.board.stock.push(card);
      }
    } else if (entry.type === "recycle") {
      const restored: Card[] = [];
      for (let i = 0; i < entry.cardIds.length; i++) {
        const card = this.board.stock.pop();
        if (!card) break;
        card.faceUp = true;
        restored.push(card);
      }
      this.board.waste.push(...restored);
    } else {
      const count = entry.cardIds.length;
      if (entry.to.pile === "tableau") {
        this.board.tableau[entry.to.col].splice(this.board.tableau[entry.to.col].length - count, count);
      } else {
        this.board.foundations[entry.to.col].splice(this.board.foundations[entry.to.col].length - count, count);
      }
      if (entry.flippedCardId !== null) {
        const flipped = this.views.get(entry.flippedCardId)?.card;
        if (flipped) flipped.faceUp = false;
      }
      const movedCards = entry.cardIds.map((id) => this.views.get(id)?.card).filter((c): c is Card => !!c);
      if (entry.from.pile === "waste") {
        this.board.waste.push(...movedCards);
      } else {
        this.board.tableau[entry.from.col].push(...movedCards);
      }
      this.score -= entry.scoreDelta;
      this.moves = Math.max(0, this.moves - 1);
    }

    this.undosLeft -= 1;
    sfx.move();
    this.renderBoard();
    this.updateHeader();
    this.updateResourceText();
  }

  private columnTopY(col: number): number {
    let y = TABLEAU_TOP_Y;
    this.board.tableau[col].forEach((card) => {
      y += card.faceUp ? CARD.STACK_OFFSET_FACEUP : CARD.STACK_OFFSET_FACEDOWN;
    });
    return y;
  }

  private findHint(): HintTarget | null {
    if (this.board.waste.length > 0) {
      const card = this.board.waste[this.board.waste.length - 1];
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(card, this.board.foundations[f])) {
          return { cardId: card.id, destX: colX(FOUNDATION_COLS[f]), destY: TOP_ROW_Y };
        }
      }
    }
    for (let col = 0; col < 7; col++) {
      const column = this.board.tableau[col];
      if (column.length === 0) continue;
      const top = column[column.length - 1];
      if (!top.faceUp) continue;
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(top, this.board.foundations[f])) {
          return { cardId: top.id, destX: colX(FOUNDATION_COLS[f]), destY: TOP_ROW_Y };
        }
      }
    }
    if (this.board.waste.length > 0) {
      const card = this.board.waste[this.board.waste.length - 1];
      for (let col = 0; col < 7; col++) {
        if (canPlaceOnTableau(card, this.board.tableau[col])) {
          return { cardId: card.id, destX: colX(col), destY: this.columnTopY(col) };
        }
      }
    }
    for (let col = 0; col < 7; col++) {
      const column = this.board.tableau[col];
      const firstFaceUpIndex = column.findIndex((c) => c.faceUp);
      if (firstFaceUpIndex === -1) continue;
      const groupBottom = column[firstFaceUpIndex];
      for (let dest = 0; dest < 7; dest++) {
        if (dest === col) continue;
        // A whole column moved to an empty one changes nothing: never hint it.
        if (firstFaceUpIndex === 0 && this.board.tableau[dest].length === 0) continue;
        if (canPlaceOnTableau(groupBottom, this.board.tableau[dest])) {
          return { cardId: groupBottom.id, destX: colX(dest), destY: this.columnTopY(dest) };
        }
      }
    }
    if (this.board.stock.length > 0 || this.board.waste.length > 0) {
      return { cardId: -1, destX: colX(STOCK_COL), destY: TOP_ROW_Y };
    }
    return null;
  }

  private flashHint(hint: HintTarget): void {
    if (hint.cardId >= 0) {
      const view = this.views.get(hint.cardId);
      view?.setHighlighted(true);
      this.time.delayedCall(1400, () => view?.setHighlighted(false));
    }
    const marker = this.add
      .rectangle(hint.destX, hint.destY, CARD.WIDTH + 6, CARD.HEIGHT + 6, 0x000000, 0)
      .setStrokeStyle(3, SOL_COLORS.HIGHLIGHT)
      .setDepth(999);
    this.tweens.add({
      targets: marker,
      alpha: { from: 1, to: 0.2 },
      yoyo: true,
      repeat: 2,
      duration: 220,
      onComplete: () => marker.destroy(),
    });
  }

  private useHint(): void {
    if (this.ended || this.autoRunning) return;
    if (this.hintsLeft <= 0) {
      this.promptForAd("hint");
      return;
    }
    const hint = this.findHint();
    if (!hint) return;
    // Only the deck is left to try, and no card in it can be played anywhere:
    // say so instead of pointing at the deck for ever. No hint is spent.
    if (hint.cardId < 0) {
      const playable = [...this.board.stock, ...this.board.waste].some(
        (card) =>
          this.board.foundations.some((pile) => canPlaceOnFoundation(card, pile)) ||
          this.board.tableau.some((column) => canPlaceOnTableau(card, column))
      );
      if (!playable) {
        showToast(this, "NO MOVE FOUND. TRY NEW DEAL");
        return;
      }
    }
    this.hintsLeft -= 1;
    this.updateResourceText();
    sfx.select();
    this.flashHint(hint);
  }

  private updateHeader(): void {
    this.scoreText.setText(`SCORE ${this.score}   MOVES ${this.moves}`);
  }

  private async handleWin(): Promise<void> {
    this.ended = true;
    sfx.win();
    // Win bonus for an efficient game: 1000, less 4 per move made.
    this.score += Math.max(0, 1000 - this.moves * 4);
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const highScore = Math.max(saved.highScores["solitaire"] ?? 0, this.score);
    const updated = {
      ...saved,
      highScores: { ...saved.highScores, solitaire: highScore },
    };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
    this.scene.start("Solitaire.GameOver", { score: this.score, highScore, moves: this.moves });
  }
}
