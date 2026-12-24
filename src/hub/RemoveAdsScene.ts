import Phaser from "phaser";
import { GAME_WIDTH, GAME_HEIGHT, GB, FONT_FAMILY } from "../config/AppConfig";
import { Purchases } from "../systems/Purchases";
import { sfx } from "../systems/SoundManager";
import { drawCheckIcon, drawNoAdsIcon } from "../ui/icons";
import { Analytics } from "../systems/Analytics";

const PANEL_W = 400;
const PANEL_H = 600;
const HEADER_H = 70;
const LIGHTEST_TEXT = "#abb18c";
const DARKEST_TEXT = "#16170f";

/**
 * "No Ads" offer, shown over the lobby: from the NO ADS badge, the Settings
 * button, and now and then on its own (Purchases.shouldOffer()). Close with
 * the X, the "I'm OK with ads" link, or by buying.
 */
export class RemoveAdsScene extends Phaser.Scene {
  private busy = false;
  private message!: Phaser.GameObjects.Text;

  constructor() {
    super("RemoveAds");
  }

  create(data?: { source?: "badge" | "settings" }): void {
    this.busy = false;
    Purchases.markOffered();
    // The lobby opens it on its own (no source) now and then.
    Analytics.noAdsOpened(data?.source ?? "auto");
    const cx = GAME_WIDTH / 2;
    const top = (GAME_HEIGHT - PANEL_H) / 2 - 30;

    // Interactive backdrop so taps don't reach the scene underneath.
    this.add.rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, GB.DARKEST, 0.95).setInteractive();

    const panel = this.add.container(0, 0);
    panel.add(this.add.rectangle(cx, top + PANEL_H / 2, PANEL_W, PANEL_H, GB.LIGHTEST).setStrokeStyle(4, GB.DARKEST));
    panel.add(this.add.rectangle(cx, top + HEADER_H / 2, PANEL_W, HEADER_H, GB.DARK).setStrokeStyle(4, GB.DARKEST));
    panel.add(
      this.add.text(cx, top + HEADER_H / 2, "NO ADS", { fontFamily: FONT_FAMILY, fontSize: "22px", color: LIGHTEST_TEXT }).setOrigin(0.5)
    );

    // Close (X) in the header.
    const closeX = cx + PANEL_W / 2 - 36;
    const closeY = top + HEADER_H / 2;
    const close = this.add
      .rectangle(closeX, closeY, 44, 44, GB.DARKEST)
      .setStrokeStyle(3, GB.LIGHTEST)
      // Touch area is larger than the drawn X (64 game units square).
      .setInteractive({ hitArea: new Phaser.Geom.Rectangle(-10, -10, 64, 64), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    const cross = this.add.graphics({ x: closeX, y: closeY });
    cross.lineStyle(5, GB.LIGHTEST, 1);
    cross.lineBetween(-10, -10, 10, 10);
    cross.lineBetween(-10, 10, 10, -10);
    close.on("pointerdown", () => this.dismiss());
    panel.add([close, cross]);

    panel.add(drawNoAdsIcon(this, cx, top + HEADER_H + 110, 78, { fill: GB.LIGHT, ink: GB.DARKEST, text: DARKEST_TEXT }));

    // What you get.
    const listTop = top + HEADER_H + 220;
    panel.add(this.add.rectangle(cx, listTop + 75, PANEL_W - 50, 150, GB.DARK).setStrokeStyle(3, GB.DARKEST));
    const price = Purchases.priceLabel;
    const rows = ["NO ADS BETWEEN GAMES", "NO BANNER ADS", price ? `ONE-TIME PURCHASE: ${price}` : "ONE-TIME PURCHASE"];
    rows.forEach((row, i) => {
      const y = listTop + 30 + i * 45;
      panel.add(drawCheckIcon(this, cx - PANEL_W / 2 + 55, y, 22, GB.LIGHTEST));
      panel.add(
        this.add
          .text(cx - PANEL_W / 2 + 80, y, row, { fontFamily: FONT_FAMILY, fontSize: "10px", color: LIGHTEST_TEXT })
          .setOrigin(0, 0.5)
      );
    });

    // Buy button.
    const buyY = top + PANEL_H - 75;
    const buy = this.add.rectangle(cx, buyY, 300, 70, GB.DARKEST).setStrokeStyle(4, GB.DARK).setInteractive({ useHandCursor: true });
    const buyLabel = this.add.text(cx, buyY, "REMOVE ADS!", { fontFamily: FONT_FAMILY, fontSize: "18px", color: LIGHTEST_TEXT }).setOrigin(0.5);
    buy.on("pointerover", () => buy.setFillStyle(GB.DARK));
    buy.on("pointerout", () => buy.setFillStyle(GB.DARKEST));
    buy.on("pointerdown", () => {
      sfx.select();
      void this.buy();
    });
    panel.add([buy, buyLabel]);

    this.message = this.add
      .text(cx, buyY - 58, "", { fontFamily: FONT_FAMILY, fontSize: "8px", color: DARKEST_TEXT, align: "center", wordWrap: { width: PANEL_W - 40 } })
      .setOrigin(0.5);
    panel.add(this.message);

    // "No thanks" link under the panel.
    const linkY = top + PANEL_H + 50;
    const link = this.add
      .text(cx, linkY, "I'M OK WITH ADS FOR NOW", { fontFamily: FONT_FAMILY, fontSize: "11px", color: DARKEST_TEXT, backgroundColor: "#abb18c", padding: { x: 10, y: 8 } })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    const underline = this.add.rectangle(cx, linkY + 12, link.width - 20, 2, GB.DARKEST);
    link.on("pointerdown", () => this.dismiss());
    panel.add([link, underline]);

    // Pop in.
    panel.setScale(0.9).setAlpha(0);
    panel.setPosition((GAME_WIDTH * 0.1) / 2, (GAME_HEIGHT * 0.1) / 2);
    this.tweens.add({ targets: panel, scale: 1, alpha: 1, x: 0, y: 0, duration: 160, ease: "Back.Out" });
  }

  /** Android back button: same as the X. */
  handleBack(): boolean {
    this.dismiss();
    return true;
  }

  private dismiss(): void {
    if (this.busy) return;
    sfx.select();
    Analytics.noAdsClosed();
    this.scene.stop();
  }

  private async buy(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.message.setText("");
    Analytics.noAdsBuyTapped();
    const { status, message } = await Purchases.buy(this.registry);
    Analytics.noAdsResult(status);
    if (!this.scene.isActive()) return;
    this.busy = false;
    if (status === "owned") {
      this.message.setText("ADS REMOVED. THANK YOU!");
      this.time.delayedCall(1200, () => this.scene.stop());
    } else if (message) {
      this.message.setText(message.toUpperCase());
    }
  }
}
