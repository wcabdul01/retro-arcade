import Phaser from "phaser";

/**
 * Leaves a screen (Play Again, Main Menu) after an optional ad, at most once
 * per visit, and only if this screen is still the one showing when the ad is
 * done. Without it, tapping PLAY AGAIN and then MAIN MENU (or Android back)
 * while the ad was still coming could throw the player from the lobby into a
 * new game when the late ad finished.
 */
export function leaveOnce(scene: Phaser.Scene, viaAd: (done: () => void) => void, go: () => void): void {
  if (scene.data.get("leaving")) return;
  scene.data.set("leaving", true);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.data.remove("leaving"));
  viaAd(() => {
    if (scene.sys.isActive()) go();
  });
}
