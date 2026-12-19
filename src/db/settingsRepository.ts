import { getDatabase } from "./client";
import { DEFAULT_SETTINGS, type AppSettings } from "../types";

type SettingsRow = {
  key: string;
  value: string;
};

function parseSettingValue<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

const UPSERT_SETTING = `INSERT INTO settings (key, value) VALUES ($1, $2)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value`;

export const settingsRepository = {
  async getAll(): Promise<AppSettings> {
    const db = await getDatabase();
    const rows = await db.select<SettingsRow[]>("SELECT key, value FROM settings");
    const settings = { ...DEFAULT_SETTINGS };

    for (const row of rows) {
      if (row.key in settings) {
        const key = row.key as keyof AppSettings;
        settings[key] = parseSettingValue(row.value, settings[key]) as never;
      }
    }

    // `notificationStyle` ("system" | "fullscreen" | the older "popup") was one
    // switch for every reminder. It became per-kind channels. Read it straight
    // off the rows — the loop above only copies keys that still exist in
    // `AppSettings`, and this one deliberately doesn't — so someone who had
    // picked full screen keeps being interrupted and everyone else keeps
    // their banners.
    const legacyStyle = rows.find((row) => row.key === "notificationStyle")?.value;
    if (legacyStyle !== undefined && !rows.some((row) => row.key === "reminderChannels")) {
      const wasFullscreen = parseSettingValue<string>(legacyStyle, "system") === "fullscreen";
      settings.reminderChannels = {
        start: wasFullscreen ? "alert" : "banner",
        "planned-end": wasFullscreen ? "alert" : "banner",
        // An overrun taking over the whole screen is what made full screen
        // unlivable; the migration quietly steps it down a rung.
        overrun: wasFullscreen ? "banner" : "silent"
      };
    }

    // A partially-written channel map (a new kind shipping after a user's row
    // was saved) would otherwise leave `undefined` where a channel belongs.
    settings.reminderChannels = {
      ...DEFAULT_SETTINGS.reminderChannels,
      ...settings.reminderChannels
    };
    if (typeof settings.birthDate !== "string") {
      settings.birthDate = "";
    }

    return settings;
  },

  async set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
    const db = await getDatabase();
    await db.execute(UPSERT_SETTING, [key, JSON.stringify(value)]);
  },

  /**
   * Writes several settings that belong together (e.g. the provider, its key
   * and its model all changing as one). Rows go in one at a time — the SQL
   * plugin has no batch API — so a failure part-way can leave the earlier keys
   * written; callers reload or roll back from the value they held.
   */
  async setMany(patch: Partial<AppSettings>): Promise<void> {
    const db = await getDatabase();
    for (const [key, value] of Object.entries(patch)) {
      await db.execute(UPSERT_SETTING, [key, JSON.stringify(value)]);
    }
  }
};
