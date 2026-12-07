import Phaser from "phaser";
import { AdsManager } from "../systems/AdsManager";
import { GAME_WIDTH, FONT_FAMILY } from "../config/AppConfig";
import { createButton } from "./createButton";

/**
 * "WATCH AD: CONTINUE" on a game-over screen: a rewarded video, then the run
 * carries on with its score (1.7.2, revenue review: only 1% of loaded
 * rewarded ads were ever shown, because most games never offered one).
 * Remove Ads owners get the continue straight away ("CONTINUE").
 * One continue per run: callers show this only when the run has not used one.
 * Returns false (and adds nothing) when this build or phone has no ads at
 * all, e.g. an iPhone build without ad keys: the button could never work.
 */
export function addContinueButton(scene: Phaser.Scene, y: number, onContinue: () => void): boolean {
  if (AdsManager.adsUnavailable) return false;
  let busy = false;
  const note = scene.add
    .text(GAME_WIDTH / 2, y - 34, "", { fontFamily: FONT_FAMILY, fontSize: "8px", color: "#545a41" })
    .setOrigin(0.5);
  createButton(scene, GAME_WIDTH / 2, y, AdsManager.isAdFree ? "CONTINUE" : "WATCH AD: CONTINUE", () => {
    if (busy) return;
    busy = true;
    if (!AdsManager.isAdFree) note.setText("LOADING AD...");
    AdsManager.showRewarded(
      "continue",
      () => {
        if (!scene.sys.isActive()) return; // the player already left this screen
        onContinue();
      },
      () => {
        busy = false;
        note.setText("NO AD - TRY LATER");
      }
    );
  });
  return true;
}
