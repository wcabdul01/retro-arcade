import { Analytics } from "../systems/Analytics";
import { RemoteSettings } from "../systems/RemoteSettings";
import Phaser from "phaser";
import { COLORS, FONT_FAMILY, GAME_WIDTH, GAME_HEIGHT } from "../config/AppConfig";
import { getPlatformAdapter, DEFAULT_SAVE_DATA, type SaveData } from "../platform";
import { Settings } from "../systems/Settings";
import { AdsManager } from "../systems/AdsManager";
import { Purchases } from "../systems/Purchases";
import { CloudSave } from "../systems/CloudSave";
import { mergeSaves } from "../platform/mergeSaves";
import { LOW_END_DEVICE } from "../platform/deviceTier";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    // The LCD grid is on screen from the very first frame.
    this.scene.launch("Overlay");
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, "LOADING...", {
        fontFamily: FONT_FAMILY,
        fontSize: "14px",
        color: "#16170f",
      })
      .setOrigin(0.5);
    this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
    this.boot();
  }

  private async boot(): Promise<void> {
    const adapter = getPlatformAdapter();
    await adapter.init();
    adapter.reportLoadingProgress(50);
    const saveData = await adapter.loadData().catch(() => ({ ...DEFAULT_SAVE_DATA }));
    this.registry.set("saveData", saveData);
    AdsManager.setAdFree(saveData.noAdsPurchased);
    await Settings.load();
    await Purchases.restoreAtLaunch(this.registry);
    // The ad SDK starts on the main thread (LevelPlay plus its Unity and Meta
    // networks), and on slow phones that froze the lobby just as the player
    // started tapping (1.6.2 ANRs in Firebase / Unity Ads / input dispatch).
    // It now starts a few seconds after the lobby is up. Nothing waits for it:
    // an ad asked for before then is simply skipped (see AdsManager).
    setTimeout(() => void AdsManager.initialize(), LOW_END_DEVICE ? 6000 : 2500);
    Analytics.appLaunched();
    // Remote tuning (RemoteSettings.ts) a little later still, in the background.
    setTimeout(() => RemoteSettings.refresh(), LOW_END_DEVICE ? 9000 : 4000);
    adapter.reportLoadingProgress(100);
    await adapter.notifyReady();
    this.scene.start("Hub");

    // Pull the Play Games cloud save in the background; the Hub redraws if
    // it brought back scores (see HubScene).
    const registry = this.registry;
    void CloudSave.syncAtLaunch(registry.get("saveData") as SaveData, async (merged) => {
      // Merge again with the newest device save: a game may have ended meanwhile.
      const updated = mergeSaves(await adapter.loadData().catch(() => merged), merged);
      await adapter.saveData(updated);
      registry.set("saveData", updated);
    });
  }
}
