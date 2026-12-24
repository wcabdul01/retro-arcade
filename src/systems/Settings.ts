import { Preferences } from "@capacitor/preferences";

const KEY = "retro-arcade-settings";

// Contrast is applied as a CSS filter on the game canvas, so every screen in
// every game picks it up uniformly without any per-game color code.
export const CONTRAST_LEVELS = [80, 100, 120, 140, 160];
const DEFAULT_CONTRAST_INDEX = 1; // 100%

interface SettingsData {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  contrastIndex: number;
  /** Left-handed layout: D-pad on the right, action buttons on the left. */
  leftHanded: boolean;
  /** Game titles whose how-to-play card has auto-shown once already. */
  seenHowToPlay: string[];
  /** Finished games (any game over / win), for review prompt timing. */
  gamesCompleted: number;
  reviewPromptsShown: number;
  /** Times the rate-and-share card has shown (see reviewPrompt.ts). */
  rateShareShown: number;
  /** The player rated or shared from that card: it never shows again. */
  rateShareDone: boolean;
  /** Times the follow-us card has shown (see reviewPrompt.ts). */
  followShown: number;
  /** The player opened the Facebook or Instagram page from that card. */
  followDone: boolean;
}

const DEFAULT_SETTINGS: SettingsData = {
  soundEnabled: true,
  vibrationEnabled: true,
  contrastIndex: DEFAULT_CONTRAST_INDEX,
  leftHanded: false,
  seenHowToPlay: [],
  gamesCompleted: 0,
  reviewPromptsShown: 0,
  rateShareShown: 0,
  rateShareDone: false,
  followShown: 0,
  followDone: false,
};

function applyContrast(percent: number): void {
  if (typeof document === "undefined") return;
  // Applied to the canvas's parent, so the texture around the canvas (see
  // responsiveScale.ts) changes with the canvas and the two always match.
  const root = document.getElementById("game-root");
  const canvas = root?.querySelector("canvas") as HTMLCanvasElement | null;
  if (canvas) canvas.style.filter = "";
  if (root) root.style.filter = percent === 100 ? "" : `contrast(${percent}%)`;
}

class SettingsStore {
  private data: SettingsData = { ...DEFAULT_SETTINGS };

  async load(): Promise<void> {
    try {
      const { value } = await Preferences.get({ key: KEY });
      if (value) {
        this.data = { ...DEFAULT_SETTINGS, ...JSON.parse(value) };
      }
    } catch {
      this.data = { ...DEFAULT_SETTINGS };
    }
    applyContrast(this.contrastPercent);
  }

  get soundEnabled(): boolean {
    return this.data.soundEnabled;
  }

  get vibrationEnabled(): boolean {
    return this.data.vibrationEnabled;
  }

  get leftHanded(): boolean {
    return this.data.leftHanded === true;
  }

  setLeftHanded(value: boolean): void {
    this.data.leftHanded = value;
    this.persist();
  }

  get contrastIndex(): number {
    return this.data.contrastIndex;
  }

  get contrastPercent(): number {
    return CONTRAST_LEVELS[this.data.contrastIndex] ?? 100;
  }

  hasSeenHowToPlay(gameTitle: string): boolean {
    return this.data.seenHowToPlay.includes(gameTitle);
  }

  markHowToPlaySeen(gameTitle: string): void {
    if (this.hasSeenHowToPlay(gameTitle)) return;
    this.data.seenHowToPlay = [...this.data.seenHowToPlay, gameTitle];
    this.persist();
  }

  get gamesCompleted(): number {
    return this.data.gamesCompleted;
  }

  get reviewPromptsShown(): number {
    return this.data.reviewPromptsShown;
  }

  recordGameCompleted(): void {
    this.data.gamesCompleted += 1;
    this.persist();
  }

  recordReviewPromptShown(): void {
    this.data.reviewPromptsShown += 1;
    this.persist();
  }

  get rateShareShown(): number {
    return this.data.rateShareShown;
  }

  get rateShareDone(): boolean {
    return this.data.rateShareDone;
  }

  recordRateShareShown(): void {
    this.data.rateShareShown += 1;
    this.persist();
  }

  markRateShareDone(): void {
    this.data.rateShareDone = true;
    this.persist();
  }

  get followShown(): number {
    return this.data.followShown;
  }

  get followDone(): boolean {
    return this.data.followDone;
  }

  recordFollowShown(): void {
    this.data.followShown += 1;
    this.persist();
  }

  markFollowDone(): void {
    this.data.followDone = true;
    this.persist();
  }

  setSoundEnabled(value: boolean): void {
    this.data.soundEnabled = value;
    this.persist();
  }

  setVibrationEnabled(value: boolean): void {
    this.data.vibrationEnabled = value;
    this.persist();
  }

  cycleContrast(): void {
    this.data.contrastIndex = (this.data.contrastIndex + 1) % CONTRAST_LEVELS.length;
    applyContrast(this.contrastPercent);
    this.persist();
  }

  private persist(): void {
    void Preferences.set({ key: KEY, value: JSON.stringify(this.data) });
  }
}

export const Settings = new SettingsStore();
