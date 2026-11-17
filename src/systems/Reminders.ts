import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { dailyChallengeFor, Stats } from "./Stats";

// Gentle reminder notifications, scheduled on the phone (no server):
//  - the next three days at 6 pm: that day's daily challenge;
//  - today at 8:30 pm, when a streak of 2+ days would otherwise break.
// Everything is rescheduled each time the app opens or goes to the
// background, so a challenge already done today is never announced.

const KEY = "ra-reminders";
const DAILY_HOUR = 18;
const STREAK_HOUR = 20;
const STREAK_MINUTE = 30;
const IDS = [7001, 7002, 7003, 7010];
// White joystick in res/drawable-*/ic_stat_notify.png (tools/icons/make_icons.py).
const ICON = { smallIcon: "ic_stat_notify", iconColor: "#545a41" };

interface ReminderPrefs {
  enabled: boolean;
  /** The system permission has been asked for once. */
  asked: boolean;
}

function load(): ReminderPrefs {
  try {
    return { enabled: true, asked: false, ...(JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<ReminderPrefs>) };
  } catch {
    return { enabled: true, asked: false };
  }
}

function save(p: ReminderPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

const supported = (): boolean => Capacitor.isNativePlatform();

function at(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}

class RemindersImpl {
  private prefs = load();

  get isSupported(): boolean {
    return supported();
  }

  get enabled(): boolean {
    return this.prefs.enabled;
  }

  async setEnabled(value: boolean): Promise<void> {
    this.prefs.enabled = value;
    save(this.prefs);
    if (value) await this.askPermission(true);
    await this.reschedule();
  }

  /** Asks for the notification permission once, after the player has
   * finished their first game (not at first launch). */
  async askAfterFirstGame(): Promise<void> {
    if (!supported() || this.prefs.asked || !this.prefs.enabled) return;
    await this.askPermission(false);
    await this.reschedule();
  }

  private async askPermission(force: boolean): Promise<boolean> {
    if (!supported()) return false;
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === "granted") return true;
      if (this.prefs.asked && !force) return false;
      this.prefs.asked = true;
      save(this.prefs);
      return (await LocalNotifications.requestPermissions()).display === "granted";
    } catch {
      return false;
    }
  }

  /** Cancels and re-creates every reminder from today's state. */
  async reschedule(now = new Date()): Promise<void> {
    if (!supported()) return;
    try {
      await LocalNotifications.cancel({ notifications: IDS.map((id) => ({ id })) });
      if (!this.prefs.enabled) return;
      if ((await LocalNotifications.checkPermissions()).display !== "granted") return;

      const notifications = [];
      const doneToday = Stats.isDailyDone(now);
      for (let d = 0; d < 3; d++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d + (doneToday ? 1 : 0));
        const when = at(day, DAILY_HOUR);
        if (when.getTime() <= now.getTime() + 60_000) continue;
        const c = dailyChallengeFor(day);
        notifications.push({
          id: IDS[d],
          title: "TODAY'S CHALLENGE IS READY",
          body: `${c.title}: reach ${c.target} ${c.unit.toLowerCase()} in one game.`,
          schedule: { at: when, allowWhileIdle: true },
          ...ICON,
        });
      }
      const streak = Stats.streak(now);
      const streakTime = at(now, STREAK_HOUR, STREAK_MINUTE);
      if (!doneToday && streak >= 2 && streakTime.getTime() > now.getTime() + 60_000) {
        notifications.push({
          id: IDS[3],
          title: `KEEP YOUR ${streak}-DAY STREAK`,
          body: "Play today's challenge before midnight to keep it going.",
          schedule: { at: streakTime, allowWhileIdle: true },
          ...ICON,
        });
      }
      if (notifications.length) await LocalNotifications.schedule({ notifications });
    } catch {
      // Notifications unavailable on this device: nothing to do.
    }
  }
}

export const Reminders = new RemindersImpl();
