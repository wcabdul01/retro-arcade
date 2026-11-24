import Phaser from "phaser";

/**
 * Wall-clock milliseconds a scene has been played since `start()`, not
 * counting time spent paused (pause menu, app in the background). Time
 * bonuses use it, so pausing no longer eats the bonus (QA F7).
 */
export function playClock(scene: Phaser.Scene): { start(): void; elapsedMs(): number } {
  let startedAt = Date.now();
  let pausedMs = 0;
  let pausedAt = 0;
  const onPause = (): void => {
    if (!pausedAt) pausedAt = Date.now();
  };
  const onResume = (): void => {
    if (pausedAt) pausedMs += Date.now() - pausedAt;
    pausedAt = 0;
  };
  scene.events.on(Phaser.Scenes.Events.PAUSE, onPause);
  scene.events.on(Phaser.Scenes.Events.RESUME, onResume);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.PAUSE, onPause);
    scene.events.off(Phaser.Scenes.Events.RESUME, onResume);
  });
  return {
    start(): void {
      startedAt = Date.now();
      pausedMs = 0;
      pausedAt = 0;
    },
    elapsedMs(): number {
      const now = Date.now();
      return now - startedAt - pausedMs - (pausedAt ? now - pausedAt : 0);
    },
  };
}
