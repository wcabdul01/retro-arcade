import Phaser from "phaser";
import { gameUnits } from "../../../platform/sharpRendering";
import { FONT_FAMILY, COLORS as APP_COLORS } from "../../../config/AppConfig";
import { FLEET, PLAYER, BULLET, SI_COLORS, GAMEPLAY } from "../config";
import { Player } from "../entities/Player";
import { Invader } from "../entities/Invader";
import { Bullet } from "../entities/Bullet";
import { getPlatformAdapter } from "../../../platform";
import { sfx } from "../../../systems/SoundManager";
import { createDPad } from "../../../ui/createDPad";
import { createRoundButton } from "../../../ui/createRoundButton";
import {
  HUD_ROW_Y,
  PLAYFIELD_X,
  PLAYFIELD_Y,
  PLAYFIELD_WIDTH,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_BOTTOM,
  DPAD_X,
  DPAD_Y,
  BUTTON_X,
  BUTTON_Y,
} from "../../../ui/controlLayout";
import { createPauseButton } from "../../../ui/createPauseButton";
import { createInfoButton } from "../../../ui/createInfoButton";
import { getGameMeta } from "../../../hub/gameRegistry";

interface GameSceneData {
  score?: number;
  wave?: number;
  lives?: number;
  continued?: boolean;
}

export class GameScene extends Phaser.Scene {
  private player!: Player;
  private invaders: Invader[] = [];
  private playerBullets: Bullet[] = [];
  private invaderBullets: Bullet[] = [];
  private shields: Phaser.GameObjects.Rectangle[] = [];
  private saucer: Phaser.GameObjects.Rectangle | null = null;
  private saucerTimer: Phaser.Time.TimerEvent | null = null;
  private targetX: number | null = null;
  private continued = false;
  private fleetDir = 1;
  private stepMs = FLEET.MAX_STEP_MS;
  private stepTimer!: Phaser.Time.TimerEvent;
  private fireTimer!: Phaser.Time.TimerEvent;
  private lastPlayerFire = 0;
  private score = 0;
  private lives = GAMEPLAY.START_LIVES;
  private wave = 1;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private gameOver = false;

  private endStarted = false;

  constructor() {
    super("SpaceInvaders.Game");
  }

  init(data: GameSceneData): void {
    this.continued = data.continued ?? false;
    this.invaders.length = 0;
    this.playerBullets.length = 0;
    this.invaderBullets.length = 0;
    this.targetX = null;
    this.shields.length = 0;
    this.saucer = null;
    this.fleetDir = 1;
    this.score = data.score ?? 0;
    this.lives = data.lives ?? GAMEPLAY.START_LIVES;
    this.wave = data.wave ?? 1;
    this.gameOver = false;
  }

  create(): void {
    this.endStarted = false;
    this.cameras.main.setBackgroundColor(APP_COLORS.BACKGROUND);
    this.physics.world.setBounds(PLAYFIELD_X, PLAYFIELD_Y, PLAYFIELD_WIDTH, PLAYFIELD_HEIGHT);
    this.drawHeader();
    this.drawFrame();
    this.player = new Player(this, PLAYFIELD_X + PLAYFIELD_WIDTH / 2, PLAYFIELD_BOTTOM - PLAYER.Y_OFFSET);
    this.spawnWave();

    this.physics.add.collider(this.playerBullets, this.invaders, this.handleInvaderHit, undefined, this);
    this.physics.add.overlap(this.invaderBullets, this.player, this.handlePlayerHit, undefined, this);

    // Only touches that start inside the playfield steer the ship, so the
    // D-pad, FIRE, pause and help buttons never drag it across the screen.
    const inField = (y: number): boolean => y >= PLAYFIELD_Y && y <= PLAYFIELD_BOTTOM;
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (inField(gameUnits(p.isDown ? p.downY : p.y))) this.targetX = gameUnits(p.x);
    });
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (!inField(gameUnits(p.y))) return;
      this.targetX = gameUnits(p.x);
      this.tryFire();
    });
    this.input.keyboard?.on("keydown-LEFT", () => this.player.moveTo(this.player.x - 30));
    this.input.keyboard?.on("keydown-RIGHT", () => this.player.moveTo(this.player.x + 30));
    this.input.keyboard?.on("keydown-SPACE", () => this.tryFire());

    this.createControls();
    createPauseButton(this);
    const meta = getGameMeta("space-invaders");
    createInfoButton(this, meta.title, meta.howToPlay);

    this.buildShields();
    this.physics.add.overlap(this.playerBullets, this.shields, this.handleShieldHit, undefined, this);
    this.physics.add.overlap(this.invaderBullets, this.shields, this.handleShieldHit, undefined, this);
    this.scheduleFire();
    this.scheduleSaucer();
  }

  /** The fleet fires faster with every wave (900 ms down to 350 ms). */
  private scheduleFire(): void {
    this.fireTimer?.remove();
    const delay = Math.max(350, BULLET.INVADER_FIRE_INTERVAL_MS - (this.wave - 1) * 70);
    this.fireTimer = this.time.addEvent({ delay, loop: true, callback: () => this.invaderFire() });
  }

  /** Three bunkers of small blocks above the ship. Shots from either side
   * chip them away one block at a time. They are rebuilt for every wave. */
  private buildShields(): void {
    this.shields.forEach((b) => b.destroy());
    this.shields.length = 0;
    const size = 9;
    const cols = 6;
    const rows = 3;
    const top = this.player.y - 78;
    for (let s = 0; s < 3; s++) {
      const centerX = PLAYFIELD_X + (PLAYFIELD_WIDTH * (s + 1)) / 4;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Notch in the bottom middle, like a classic bunker.
          if (r === rows - 1 && (c === 2 || c === 3)) continue;
          const block = this.add.rectangle(centerX + (c - (cols - 1) / 2) * size, top + r * size, size, size, SI_COLORS.PLAYER);
          this.physics.add.existing(block, true);
          this.shields.push(block);
        }
      }
    }
  }

  private handleShieldHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (a, b) => {
    const bullet = (a instanceof Bullet ? a : b) as unknown as Bullet;
    const block = (a instanceof Bullet ? b : a) as unknown as Phaser.GameObjects.Rectangle;
    this.removeBullet(bullet);
    const idx = this.shields.indexOf(block);
    if (idx >= 0) this.shields.splice(idx, 1);
    block.destroy();
  };

  /** A bonus ship crosses the top of the screen every 15 to 25 seconds. */
  private scheduleSaucer(): void {
    this.saucerTimer?.remove();
    this.saucerTimer = this.time.addEvent({
      delay: Phaser.Math.Between(15000, 25000),
      callback: () => {
        if (this.gameOver) return;
        const fromLeft = Math.random() < 0.5;
        const saucer = this.add.rectangle(fromLeft ? PLAYFIELD_X + 20 : PLAYFIELD_X + PLAYFIELD_WIDTH - 20, PLAYFIELD_Y + 10, 34, 10, SI_COLORS.PLAYER);
        this.physics.add.existing(saucer);
        (saucer.body as Phaser.Physics.Arcade.Body).setVelocityX(fromLeft ? 95 : -95);
        this.saucer = saucer;
        const hitCheck = this.physics.add.overlap(this.playerBullets, saucer, (x, y) => {
          const bullet = (x instanceof Bullet ? x : y) as unknown as Bullet;
          this.removeBullet(bullet);
          if (this.saucer !== saucer) return;
          const points = 150 + this.wave * 50;
          sfx.score();
          this.score += points;
          this.scoreText.setText(`Score: ${this.score}`);
          const label = this.add
            .text(Phaser.Math.Clamp(saucer.x, PLAYFIELD_X + 30, PLAYFIELD_X + PLAYFIELD_WIDTH - 30), saucer.y + 14, `+${points}`, { fontFamily: FONT_FAMILY, fontSize: "9px", color: "#16170f" })
            .setOrigin(0.5);
          this.tweens.add({ targets: label, alpha: 0, duration: 800, onComplete: () => label.destroy() });
          saucer.destroy();
          this.saucer = null;
        });
        // Drop the hit check with the ship, or one more is left running for every bonus ship.
        saucer.once(Phaser.GameObjects.Events.DESTROY, () => hitCheck.destroy());
        this.scheduleSaucer();
      },
    });
  }

  update(_time: number, delta: number): void {
    if (this.gameOver) return;
    // The ship glides to the finger (fast, but not an instant jump).
    if (this.targetX !== null) {
      const dx = this.targetX - this.player.x;
      const step = Math.sign(dx) * Math.min(Math.abs(dx), (700 * delta) / 1000);
      this.player.moveTo(this.player.x + step);
      if (Math.abs(dx) < 1) this.targetX = null;
    }
    if (this.saucer && (this.saucer.x < PLAYFIELD_X + 17 || this.saucer.x > PLAYFIELD_X + PLAYFIELD_WIDTH - 17)) {
      this.saucer.destroy();
      this.saucer = null;
    }
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      // Removed when its tip reaches the frame, so no shot is drawn outside the play area.
      if (b.y - b.height / 2 <= PLAYFIELD_Y) this.removeBullet(b);
    }
    for (let i = this.invaderBullets.length - 1; i >= 0; i--) {
      const b = this.invaderBullets[i];
      if (b.y + b.height / 2 >= PLAYFIELD_BOTTOM) this.removeBullet(b);
    }
  }

  private createControls(): void {
    createDPad(this, DPAD_X, DPAD_Y, {
      onPress: (dir) => {
        if (dir === "left") this.player.moveTo(this.player.x - 30);
        else if (dir === "right") this.player.moveTo(this.player.x + 30);
      },
      repeat: ["left", "right"],
    });
    createRoundButton(this, BUTTON_X, BUTTON_Y, "FIRE", () => this.tryFire(), 40);
  }

  private drawHeader(): void {
    this.scoreText = this.add
      .text(PLAYFIELD_X, HUD_ROW_Y, `Score: ${this.score}`, { fontFamily: FONT_FAMILY, fontSize: "10px", color: "#16170f" })
      .setOrigin(0, 0.5);
    this.livesText = this.add
      .text(PLAYFIELD_X + PLAYFIELD_WIDTH, HUD_ROW_Y, `Lives: ${this.lives}`, { fontFamily: FONT_FAMILY, fontSize: "10px", color: "#16170f" })
      .setOrigin(1, 0.5);
  }

  private drawFrame(): void {
    this.add
      .rectangle(
        PLAYFIELD_X + PLAYFIELD_WIDTH / 2,
        PLAYFIELD_Y + PLAYFIELD_HEIGHT / 2,
        PLAYFIELD_WIDTH + 4,
        PLAYFIELD_HEIGHT + 4,
        0x000000,
        0
      )
      .setStrokeStyle(2, APP_COLORS.ACCENT);
  }

  private waveMaxStepMs(): number {
    return Math.max(350, FLEET.MAX_STEP_MS - (this.wave - 1) * 50);
  }

  private spawnWave(): void {
    this.invaders.forEach((inv) => inv.destroy());
    this.invaders.length = 0;
    const fleetWidth = FLEET.COLS * FLEET.CELL_W;
    const left = PLAYFIELD_X + (PLAYFIELD_WIDTH - fleetWidth) / 2;
    for (let row = 0; row < FLEET.ROWS; row++) {
      for (let col = 0; col < FLEET.COLS; col++) {
        const x = left + col * FLEET.CELL_W + FLEET.CELL_W / 2;
        const y = PLAYFIELD_Y + FLEET.TOP_OFFSET + row * FLEET.CELL_H + FLEET.CELL_H / 2;
        const invader = new Invader(this, x, y, row, SI_COLORS.ROWS[row % SI_COLORS.ROWS.length]);
        this.invaders.push(invader);
      }
    }
    this.fleetDir = 1;
    this.stepMs = this.waveMaxStepMs();
    this.restartStepTimer();
  }

  private restartStepTimer(): void {
    this.stepTimer?.remove();
    this.stepTimer = this.time.addEvent({ delay: this.stepMs, loop: true, callback: () => this.stepFleet() });
  }

  private stepFleet(): void {
    if (this.gameOver || this.invaders.length === 0) return;
    const xs = this.invaders.map((i) => i.x);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    let dx = this.fleetDir * FLEET.STEP_X;
    let dy = 0;
    const willHitRight = maxX + dx > PLAYFIELD_X + PLAYFIELD_WIDTH - FLEET.CELL_W / 2;
    const willHitLeft = minX + dx < PLAYFIELD_X + FLEET.CELL_W / 2;
    if (willHitRight || willHitLeft) {
      this.fleetDir *= -1;
      dx = 0;
      dy = FLEET.STEP_DOWN;
    }
    this.invaders.forEach((inv) => inv.moveBy(dx, dy));

    const maxY = Math.max(...this.invaders.map((i) => i.y));
    // The fleet flattens any bunker it reaches.
    for (let i = this.shields.length - 1; i >= 0; i--) {
      if (maxY + FLEET.CELL_H / 2 >= this.shields[i].y - 5) {
        this.shields[i].destroy();
        this.shields.splice(i, 1);
      }
    }
    if (maxY >= this.player.y - 40) {
      // The fleet reaching the ship costs a life and sends it back up.
      sfx.hurt();
      this.lives -= 1;
      this.livesText.setText(`Lives: ${this.lives}`);
      if (this.lives <= 0) {
        this.endGame();
        return;
      }
      const lift = Math.min(maxY - (PLAYFIELD_Y + FLEET.TOP_OFFSET + FLEET.CELL_H / 2), FLEET.STEP_DOWN * 8);
      this.invaders.forEach((inv) => inv.moveBy(0, -lift));
      this.buildShields();
      return;
    }

    const total = FLEET.ROWS * FLEET.COLS;
    const ratio = this.invaders.length / total;
    const maxStep = this.waveMaxStepMs();
    const newStepMs = Math.round(FLEET.MIN_STEP_MS + (maxStep - FLEET.MIN_STEP_MS) * ratio);
    if (newStepMs !== this.stepMs) {
      this.stepMs = newStepMs;
      this.restartStepTimer();
    }
  }

  private invaderFire(): void {
    if (this.gameOver || this.invaders.length === 0) return;
    if (this.invaderBullets.length >= Math.min(6, BULLET.MAX_INVADER_BULLETS + Math.floor((this.wave - 1) / 3))) return;
    const shooter = Phaser.Utils.Array.GetRandom(this.invaders);
    const bullet = new Bullet(this, shooter.x, shooter.y + FLEET.CELL_H / 2, "invader");
    this.invaderBullets.push(bullet);
  }

  private tryFire(): void {
    if (this.gameOver) return;
    const now = this.time.now;
    if (now - this.lastPlayerFire < BULLET.PLAYER_COOLDOWN_MS) return;
    this.lastPlayerFire = now;
    sfx.shoot();
    const bullet = new Bullet(this, this.player.x, this.player.y - PLAYER.HEIGHT / 2 - 8, "player");
    this.playerBullets.push(bullet);
  }

  private removeBullet(bullet: Bullet): void {
    const arr = bullet.owner === "player" ? this.playerBullets : this.invaderBullets;
    const idx = arr.indexOf(bullet);
    if (idx >= 0) arr.splice(idx, 1);
    bullet.destroy();
  }

  private handleInvaderHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (bulletObj, invaderObj) => {
    const bullet = bulletObj as unknown as Bullet;
    const invader = invaderObj as unknown as Invader;
    this.removeBullet(bullet);
    const idx = this.invaders.indexOf(invader);
    // A second bullet reaching an invader already shot this frame must not score or clear the wave twice.
    if (idx < 0) return;
    this.invaders.splice(idx, 1);
    sfx.score();
    this.score += invader.scoreValue;
    this.scoreText.setText(`Score: ${this.score}`);
    invader.destroy();
    if (this.invaders.length === 0) {
      this.wave += 1;
      this.time.delayedCall(1000, () => {
        this.spawnWave();
        this.buildShields();
        this.scheduleFire();
      });
    }
  };

  private handlePlayerHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (bulletObj) => {
    // Bullets still in flight after game over must not end the game twice (QA F6).
    if (this.gameOver) return;
    const bullet = bulletObj as unknown as Bullet;
    this.removeBullet(bullet);
    sfx.hurt();
    this.lives -= 1;
    this.livesText.setText(`Lives: ${this.lives}`);
    if (this.lives <= 0) {
      this.endGame();
    }
  };

  private async endGame(): Promise<void> {
    // Two losing events in one frame must not end the game twice.
    if (this.endStarted) return;
    this.endStarted = true;
    this.gameOver = true;
    this.stepTimer?.remove();
    this.fireTimer?.remove();
    this.saucerTimer?.remove();
    sfx.gameOver();
    const adapter = getPlatformAdapter();
    const saved = await adapter.loadData();
    const highScore = Math.max(saved.highScores["space-invaders"] ?? 0, this.score);
    const updated = {
      ...saved,
      highScores: { ...saved.highScores, "space-invaders": highScore },
    };
    await adapter.saveData(updated);
    this.registry.set("saveData", updated);
    this.scene.start("SpaceInvaders.GameOver", { score: this.score, highScore, wave: this.wave, continued: this.continued });
  }
}
