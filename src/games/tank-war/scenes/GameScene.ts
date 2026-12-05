import Phaser from "phaser";
import { FONT_FAMILY, COLORS as APP_COLORS } from "../../../config/AppConfig";
import { ARENA, BULLET, GAMEPLAY, TW_COLORS } from "../config";
import { generateWallLayout, enemyCountForLevel, enemySpawnCols, enemySpeedForLevel } from "../data/levels";
import { Tank, Direction } from "../entities/Tank";
import { Bullet } from "../entities/Bullet";
import { Wall } from "../entities/Wall";
import { getPlatformAdapter } from "../../../platform";
import { createDPad } from "../../../ui/createDPad";
import { createRoundButton } from "../../../ui/createRoundButton";
import { sfx } from "../../../systems/SoundManager";
import { playClock } from "../../../ui/playClock";
import {
  DPAD_X,
  DPAD_Y,
  BUTTON_X,
  BUTTON_Y,
  HUD_ROW_Y,
  PLAYFIELD_X,
  PLAYFIELD_Y,
  PLAYFIELD_WIDTH,
  PLAYFIELD_HEIGHT,
} from "../../../ui/controlLayout";
import { createPauseButton } from "../../../ui/createPauseButton";
import { createInfoButton } from "../../../ui/createInfoButton";
import { getGameMeta } from "../../../hub/gameRegistry";
import { PlayServices } from "../../../systems/PlayServices";

// Frame matches Brick Breaker's box exactly; the arena grid (which may not
// fill it exactly, since ARENA.COLS/ROWS are fixed) is centered inside via
// GRID_X/GRID_Y.
const GRID_X = PLAYFIELD_X + (PLAYFIELD_WIDTH - ARENA.COLS * ARENA.CELL) / 2;
const GRID_Y = PLAYFIELD_Y + (PLAYFIELD_HEIGHT - ARENA.ROWS * ARENA.CELL) / 2;

function cellToX(col: number): number {
  return GRID_X + col * ARENA.CELL + ARENA.CELL / 2;
}

function cellToY(row: number): number {
  return GRID_Y + row * ARENA.CELL + ARENA.CELL / 2;
}

interface GameSceneData {
  levelIndex?: number;
  score?: number;
  lives?: number;
  continued?: boolean;
}

export class GameScene extends Phaser.Scene {
  private player!: Tank;
  private enemies: Tank[] = [];
  private walls: Wall[] = [];
  private playerBullets: Bullet[] = [];
  private enemyBullets: Bullet[] = [];
  private enemyTimers: Phaser.Time.TimerEvent[] = [];
  private lastPlayerFire = 0;
  private touchDirection: Direction | null = null;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private fireKey!: Phaser.Input.Keyboard.Key;
  private levelIndex = 0;
  private score = 0;
  private levelClock!: ReturnType<typeof playClock>;
  private continued = false;
  private base!: Phaser.GameObjects.Rectangle;
  private baseLost = false;
  private lives = GAMEPLAY.START_LIVES;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private gameOver = false;
  private ending = false;

  private endStarted = false;

  constructor() {
    super("TankWar.Game");
  }

  init(data: GameSceneData): void {
    this.walls.length = 0;
    this.enemies.length = 0;
    this.playerBullets.length = 0;
    this.enemyBullets.length = 0;
    this.enemyTimers.forEach((t) => t.remove());
    this.enemyTimers = [];
    this.lastPlayerFire = 0;
    this.touchDirection = null;
    this.levelIndex = data.levelIndex ?? 0;
    this.continued = data.continued ?? false;
    this.score = data.score ?? 0;
    this.lives = data.lives ?? GAMEPLAY.START_LIVES;
    this.gameOver = false;
    this.ending = false;
    this.baseLost = false;
  }

  create(): void {
    this.endStarted = false;
    this.levelClock = playClock(this);
    this.cameras.main.setBackgroundColor(APP_COLORS.BACKGROUND);
    this.physics.world.setBounds(GRID_X, GRID_Y, ARENA.COLS * ARENA.CELL, ARENA.ROWS * ARENA.CELL);
    this.drawHeader();
    this.buildWalls();

    const startCol = Math.floor(ARENA.COLS / 2);
    this.buildBase(startCol);
    // The player starts beside the base it has to defend.
    this.player = new Tank(this, cellToX(startCol - 2), cellToY(ARENA.ROWS - 1), TW_COLORS.PLAYER);

    this.spawnEnemies();

    this.physics.add.collider(this.player, this.base);
    this.physics.add.collider(this.enemies, this.base);
    this.physics.add.overlap(this.enemyBullets, this.base, this.handleEnemyBulletHitBase, undefined, this);
    this.physics.add.overlap(this.playerBullets, this.base, this.handlePlayerBulletHitBase, undefined, this);
    this.physics.add.collider(this.player, this.walls);
    this.physics.add.collider(this.enemies, this.walls);
    this.physics.add.collider(this.enemies, this.enemies);
    this.physics.add.collider(this.player, this.enemies);
    this.physics.add.collider(this.playerBullets, this.walls, this.handleBulletWallHit, undefined, this);
    this.physics.add.collider(this.enemyBullets, this.walls, this.handleBulletWallHit, undefined, this);
    this.physics.add.collider(this.playerBullets, this.enemies, this.handlePlayerBulletHitEnemy, undefined, this);
    this.physics.add.overlap(this.enemyBullets, this.player, this.handleEnemyBulletHitPlayer, undefined, this);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.fireKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    this.createControls();
    createPauseButton(this);
    const meta = getGameMeta("tank-war");
    createInfoButton(this, meta.title, meta.howToPlay);
  }

  update(): void {
    if (this.gameOver) return;
    let dir: Direction | null = this.touchDirection;
    if (!dir) {
      if (this.cursors.left.isDown) dir = "left";
      else if (this.cursors.right.isDown) dir = "right";
      else if (this.cursors.up.isDown) dir = "up";
      else if (this.cursors.down.isDown) dir = "down";
    }
    this.player.setVelocityDir(dir);

    if (Phaser.Input.Keyboard.JustDown(this.fireKey)) {
      this.tryFire();
    }

    const arenaLeft = GRID_X;
    const arenaRight = GRID_X + ARENA.COLS * ARENA.CELL;
    const arenaTop = GRID_Y;
    const arenaBottom = GRID_Y + ARENA.ROWS * ARENA.CELL;
    this.player.clampToBounds(arenaLeft, arenaRight, arenaTop, arenaBottom);
    this.enemies.forEach((enemy) => {
      enemy.clampToBounds(arenaLeft, arenaRight, arenaTop, arenaBottom);
      if (enemy.isStopped()) {
        const free = enemy.freeDirections();
        const dir = free.length > 0 ? Phaser.Utils.Array.GetRandom(free) : this.randomDir();
        enemy.setVelocityDir(dir);
      }
    });

    const left = GRID_X - 10;
    const right = GRID_X + ARENA.COLS * ARENA.CELL + 10;
    const top = GRID_Y - 10;
    const bottom = GRID_Y + ARENA.ROWS * ARENA.CELL + 10;
    [...this.playerBullets, ...this.enemyBullets].forEach((b) => {
      if (b.x < left || b.x > right || b.y < top || b.y > bottom) {
        this.removeBullet(b);
      }
    });
  }

  private drawHeader(): void {
    const boxCenterX = PLAYFIELD_X + PLAYFIELD_WIDTH / 2;
    this.add
      .text(boxCenterX, HUD_ROW_Y, `Wave ${this.levelIndex + 1}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "10px",
        color: "#16170f",
      })
      .setOrigin(0.5);
    this.scoreText = this.add
      .text(PLAYFIELD_X, HUD_ROW_Y, `Score: ${this.score}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "10px",
        color: "#16170f",
      })
      .setOrigin(0, 0.5);
    this.livesText = this.add
      .text(PLAYFIELD_X + PLAYFIELD_WIDTH, HUD_ROW_Y, `Lives: ${this.lives}`, {
        fontFamily: FONT_FAMILY,
        fontSize: "10px",
        color: "#16170f",
      })
      .setOrigin(1, 0.5);
    this.add
      .rectangle(boxCenterX, PLAYFIELD_Y + PLAYFIELD_HEIGHT / 2, PLAYFIELD_WIDTH + 4, PLAYFIELD_HEIGHT + 4, 0x000000, 0)
      .setStrokeStyle(2, APP_COLORS.ACCENT);
  }

  /** The base: a flag block at the bottom centre. One enemy shell on it
   * ends the game, whatever lives are left. */
  private buildBase(col: number): void {
    const x = cellToX(col);
    const y = cellToY(ARENA.ROWS - 1);
    // Brick wall round the flag (left, top-left, top, top-right, right).
    [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]].forEach(([dc, dr]) => {
      const c = col + dc;
      const r = ARENA.ROWS - 1 + dr;
      if (c >= 0 && c < ARENA.COLS) this.walls.push(new Wall(this, cellToX(c), cellToY(r)));
    });
    this.base = this.add.rectangle(x, y, 26, 26, APP_COLORS.BACKGROUND).setStrokeStyle(3, TW_COLORS.PLAYER);
    this.physics.add.existing(this.base, true);
    // Flag: pole and pennant.
    const g = this.add.graphics();
    g.fillStyle(TW_COLORS.PLAYER, 1);
    g.fillRect(x - 6, y - 9, 3, 18);
    g.fillTriangle(x - 3, y - 9, x + 8, y - 4, x - 3, y + 1);
  }

  private handleEnemyBulletHitBase: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (a, b) => {
    if (this.ending) return;
    const bullet = (a instanceof Bullet ? a : b) as unknown as Bullet;
    this.removeBullet(bullet);
    sfx.hurt();
    this.baseLost = true;
    void this.endGame(false);
  };

  private handlePlayerBulletHitBase: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (a, b) => {
    // The player's own shells stop at the base without harming it.
    this.removeBullet((a instanceof Bullet ? a : b) as unknown as Bullet);
  };

  /** Direction that takes `enemy` toward a target point along the longer axis. */
  private dirToward(enemy: Tank, tx: number, ty: number): Direction {
    const dx = tx - enemy.x;
    const dy = ty - enemy.y;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
    return dy < 0 ? "up" : "down";
  }

  /** Enemies hunt: mostly the player, sometimes the base, sometimes at
   * random. They get more single-minded with every wave. */
  private enemyDir(enemy: Tank): Direction {
    const focus = Math.min(0.35 + this.levelIndex * 0.07, 0.8);
    if (Math.random() > focus) return this.randomDir();
    return Math.random() < 0.7
      ? this.dirToward(enemy, this.player.x, this.player.y)
      : this.dirToward(enemy, this.base.x, this.base.y);
  }

  private buildWalls(): void {
    const layout = generateWallLayout(this.levelIndex);
    layout.forEach((rowStr, row) => {
      for (let col = 0; col < ARENA.COLS; col++) {
        if (rowStr[col] === "X") {
          this.walls.push(new Wall(this, cellToX(col), cellToY(row)));
        }
      }
    });
  }

  private spawnEnemies(): void {
    const count = enemyCountForLevel(this.levelIndex);
    const cols = enemySpawnCols(count);
    const speed = enemySpeedForLevel(this.levelIndex);
    cols.forEach((col) => {
      const enemy = new Tank(this, cellToX(col), cellToY(0), TW_COLORS.ENEMY, speed);
      enemy.setVelocityDir(this.randomDir());
      this.enemies.push(enemy);
      this.scheduleEnemyDirectionChange(enemy);
      this.scheduleEnemyFire(enemy);
    });
  }

  private randomDir(): Direction {
    const dirs: Direction[] = ["up", "down", "left", "right"];
    return Phaser.Utils.Array.GetRandom(dirs);
  }

  private scheduleEnemyDirectionChange(enemy: Tank): void {
    const delay = Phaser.Math.Between(GAMEPLAY.ENEMY_DIR_CHANGE_MIN_MS, GAMEPLAY.ENEMY_DIR_CHANGE_MAX_MS);
    const timer = this.time.addEvent({
      delay,
      callback: () => {
        if (this.gameOver || !this.enemies.includes(enemy)) return;
        enemy.setVelocityDir(this.enemyDir(enemy));
        this.scheduleEnemyDirectionChange(enemy);
      },
    });
    // Forget timers that have already fired, so the list does not grow all level.
    this.enemyTimers = this.enemyTimers.filter((t) => !t.hasDispatched);
    this.enemyTimers.push(timer);
  }

  private scheduleEnemyFire(enemy: Tank): void {
    const minMs = Math.max(500, BULLET.ENEMY_FIRE_MIN_MS - this.levelIndex * 100);
    const maxMs = Math.max(1000, BULLET.ENEMY_FIRE_MAX_MS - this.levelIndex * 150);
    const delay = Phaser.Math.Between(minMs, maxMs);
    const timer = this.time.addEvent({
      delay,
      callback: () => {
        if (this.gameOver || !this.enemies.includes(enemy)) return;
        // Lined up with the player (same row or column)? Turn and shoot at them.
        const half = ARENA.CELL / 2;
        if (Math.abs(enemy.x - this.player.x) < half || Math.abs(enemy.y - this.player.y) < half) {
          enemy.setVelocityDir(this.dirToward(enemy, this.player.x, this.player.y));
        }
        const bullet = new Bullet(this, enemy.x, enemy.y, enemy.facing, "enemy");
        this.enemyBullets.push(bullet);
        this.scheduleEnemyFire(enemy);
      },
    });
    // Forget timers that have already fired, so the list does not grow all level.
    this.enemyTimers = this.enemyTimers.filter((t) => !t.hasDispatched);
    this.enemyTimers.push(timer);
  }

  private createControls(): void {
    createDPad(this, DPAD_X, DPAD_Y, {
      onPress: (dir) => {
        this.touchDirection = dir;
      },
      onRelease: (dir) => {
        if (this.touchDirection === dir) this.touchDirection = null;
      },
    });

    createRoundButton(this, BUTTON_X, BUTTON_Y, "FIRE", () => this.tryFire(), 40);
  }

  private tryFire(): void {
    if (this.gameOver) return;
    const now = this.time.now;
    if (now - this.lastPlayerFire < BULLET.PLAYER_COOLDOWN_MS) return;
    this.lastPlayerFire = now;
    sfx.shoot();
    const bullet = new Bullet(this, this.player.x, this.player.y, this.player.facing, "player");
    this.playerBullets.push(bullet);
  }

  private removeBullet(bullet: Bullet): void {
    const arr = bullet.owner === "player" ? this.playerBullets : this.enemyBullets;
    const idx = arr.indexOf(bullet);
    if (idx >= 0) arr.splice(idx, 1);
    bullet.destroy();
  }

  private handleBulletWallHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (bulletObj, wallObj) => {
    const bullet = bulletObj as unknown as Bullet;
    const wall = wallObj as unknown as Wall;
    this.removeBullet(bullet);
    sfx.hit();
    const idx = this.walls.indexOf(wall);
    if (idx >= 0) this.walls.splice(idx, 1);
    wall.destroy();
  };

  private handlePlayerBulletHitEnemy: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (bulletObj, enemyObj) => {
    if (this.ending) return;
    const bullet = bulletObj as unknown as Bullet;
    const enemy = enemyObj as unknown as Tank;
    this.removeBullet(bullet);
    const idx = this.enemies.indexOf(enemy);
    // A second shell reaching a tank already destroyed this frame must not score again.
    if (idx < 0) return;
    this.enemies.splice(idx, 1);
    enemy.destroy();
    sfx.score();
    this.score += GAMEPLAY.ENEMY_SCORE;
    this.scoreText.setText(`Score: ${this.score}`);
    if (this.enemies.length === 0) {
      this.onLevelClear();
    }
  };

  private handleEnemyBulletHitPlayer: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (bulletObj) => {
    if (this.ending) return;
    const bullet = bulletObj as unknown as Bullet;
    this.removeBullet(bullet);
    sfx.hurt();
    this.lives -= 1;
    this.livesText.setText(`Lives: ${this.lives}`);
    if (this.lives <= 0) {
      this.endGame(false);
    }
  };

  private onLevelClear(): void {
    this.ending = true;
    this.gameOver = true;
    this.enemyTimers.forEach((t) => t.remove());
    // Level bonus: up to 300 for speed (5 less per second) plus 50 per life.
    const seconds = this.levelClock.elapsedMs() / 1000;
    this.score += Math.max(0, 300 - Math.floor(seconds) * 5) + this.lives * 50;
    this.scoreText.setText(`Score: ${this.score}`);
    const nextIndex = this.levelIndex + 1;
    this.physics.pause();
    sfx.win();
    this.time.delayedCall(1200, () => {
      this.scene.restart({ levelIndex: nextIndex, score: this.score, lives: this.lives, continued: this.continued });
    });
  }

  private async endGame(win: boolean): Promise<void> {
    // Two losing events in one frame must not end the game twice.
    if (this.endStarted) return;
    this.endStarted = true;
    PlayServices.tankWave(this.levelIndex + 1);
    this.gameOver = true;
    this.ending = true;
    this.enemyTimers.forEach((t) => t.remove());
    this.physics.pause();
    if (win) sfx.win();
    else sfx.gameOver();
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const highScore = Math.max(saved.highScores["tank-war"] ?? 0, this.score);
    const updated = { ...saved, highScores: { ...saved.highScores, "tank-war": highScore } };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
    this.scene.start("TankWar.GameOver", { win, score: this.score, highScore, levelIndex: this.levelIndex, baseLost: this.baseLost, continued: this.continued });
  }
}
