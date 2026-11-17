import Phaser from "phaser";
import { COLORS, FONT_FAMILY, GAME_WIDTH, GAME_HEIGHT } from "../config/AppConfig";
import { getPlatformAdapter, DEFAULT_SAVE_DATA, type SaveData } from "../platform";
import { Settings } from "../systems/Settings";
import { AdsManager } from "../systems/AdsManager";
import { Purchases } from "../systems/Purchases";
import { CloudSave } from "../systems/CloudSave";
import { mergeSaves } from "../platform/mergeSaves";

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
    AdsManager.initialize();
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
