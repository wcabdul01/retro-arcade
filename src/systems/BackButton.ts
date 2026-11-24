import Phaser from "phaser";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { openPause } from "../ui/createPauseButton";
import { Reminders } from "./Reminders";
import { AdsManager } from "./AdsManager";

/** A scene that wants the Android back button implements this. Return true
 * when the press was used. */
export interface BackAware {
  handleBack(): boolean;
}

function isBackAware(scene: Phaser.Scene): scene is Phaser.Scene & BackAware {
  return typeof (scene as Partial<BackAware>).handleBack === "function";
}

/** Running scenes, topmost first, without the always-on LCD overlay. */
function runningScenes(game: Phaser.Game): Phaser.Scene[] {
  return game.scene
    .getScenes(true)
    .filter((s) => s.scene.key !== "Overlay")
    .reverse();
}

/**
 * One place decides what the Android back button (or back gesture) does:
 *  - an open card (No Ads, Settings, How To Play, Pause) closes;
 *  - in Retro Cricket / Retro Kick menus it goes back one menu;
 *  - during play it opens the pause menu;
 *  - on a game-over or level-picker screen it returns to the lobby;
 *  - in the lobby it sends the app to the background.
 */
function onBack(game: Phaser.Game): void {
  for (const scene of runningScenes(game)) {
    if (isBackAware(scene) && scene.handleBack()) return;
    if (openPause(scene)) return;
    const key = scene.scene.key;
    if (key === "Hub") {
      void Promise.resolve().then(() => App.minimizeApp()).catch(() => undefined);
      return;
    }
    if (key.includes("GameOver") || key.includes("Difficulty")) {
      scene.scene.start("Hub");
      return;
    }
    // Anything else (HUD scenes, the intro card) ignores the press.
  }
}

/** Opens the pause menu on whatever game is being played. */
function pauseRunningGame(game: Phaser.Game): void {
  for (const scene of runningScenes(game)) {
    if (openPause(scene)) return;
  }
}

export function installBackButton(game: Phaser.Game): void {
  if (Capacitor.isNativePlatform()) {
    void App.addListener("backButton", () => onBack(game));
    // Leaving the app mid-game (a call, the home button) pauses the game.
    void App.addListener("appStateChange", ({ isActive }) => {
      // Back from our own ad: make sure the game carries on even if the ad
      // SDK never reports the close (AdsManager.noteAppActive).
      if (isActive && AdsManager.inFullscreenAd) AdsManager.noteAppActive();
      if (!isActive) {
        // Our own full-screen ad puts the app in the background too; that is
        // not the player leaving, so the game must not pause behind it.
        if (AdsManager.inFullscreenAd) {
          AdsManager.noteAdOnScreen();
          return;
        }
        pauseRunningGame(game);
        void Reminders.reschedule();
      }
    });
    void Reminders.reschedule();
  } else {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseRunningGame(game);
    });
    // Escape stands in for the back button when testing in a browser.
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") onBack(game);
    });
  }
}
