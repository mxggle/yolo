import type { PermissionLevel } from "../services/ai/assistant/agentTools/types";
import type { ReminderChannel, ReminderKind } from "../services/reminders/types";

export type AppTheme = "system" | "light" | "dark";

/**
 * Provider ids are persisted in settings, so this list is append-only:
 * renaming an entry silently drops a user's configuration. Everything each id
 * means (endpoint, wire protocol, auth, models) lives in
 * `src/services/ai/providerCatalog.ts`.
 */
export type AiProvider =
  | "anthropic"
  | "openai"
  | "gemini"
  | "xai"
  | "deepseek"
  | "mistral"
  | "moonshot"
  | "zhipu"
  | "qwen"
  | "openrouter"
  | "chatgpt"
  | "groq"
  | "together"
  | "ollama"
  | "lmstudio"
  | "custom";

/**
 * Per-kind reminder loudness. `ReminderKind` / `ReminderChannel` are defined
 * with the reminder engine (`src/services/reminders/types.ts`) so the rules,
 * the policy and this preference can never drift apart.
 */
export type ReminderChannelMap = Record<ReminderKind, ReminderChannel>;

/**
 * What happens after a focus session is marked done.
 * - `off`: nothing (the original behavior).
 * - `ask`: offer a break via a non-blocking toast.
 * - `auto`: drop straight into the rest screen.
 */
export type RestAfterTask = "off" | "ask" | "auto";

export type AppSettings = {
  defaultCategoryId: string;
  dailyFocusTargetMinutes: number;
  startWeekOnMonday: boolean;
  theme: AppTheme;
  enableTray: boolean;
  enableNotifications: boolean;
  /**
   * How loudly each kind of reminder is allowed to speak. `silent` keeps it to
   * the in-app inbox and its badge, `banner` reaches the OS, `alert` takes over
   * the screen.
   */
  reminderChannels: ReminderChannelMap;
  /**
   * Upgrade a banner to a full-screen alert on its last unanswered nudge —
   * the difference between "you missed it" and "you were never told".
   */
  reminderEscalate: boolean;
  /** Hold reminders for other tasks while a focus session is running. */
  reminderFocusGuard: boolean;
  /** Mute every reminder between `reminderQuietStart` and `reminderQuietEnd`. */
  reminderQuietHoursEnabled: boolean;
  /** `HH:MM`; may wrap past midnight (22:00 → 08:00 is the normal shape). */
  reminderQuietStart: string;
  reminderQuietEnd: string;
  globalShortcut: string;
  /** `YYYY-MM-DD`; empty until the user sets it. Powers the Life page. */
  birthDate: string;
  /** Life-expectancy horizon (years) for the "life in weeks" grid. */
  lifeExpectancyYears: number;
  /** Which AI provider powers debriefs and other AI features. */
  aiProvider: AiProvider;
  /**
   * The credential for the *currently selected* provider. Kept as its own
   * setting because every AI code path reads it; `aiProviderKeys` is the vault
   * it is swapped in and out of when the provider changes.
   */
  aiApiKey: string;
  /**
   * What was configured for each provider, keyed by provider id. Switching
   * providers swaps an entry in and out of `aiApiKey` / `aiModel` / `aiBaseUrl`
   * instead of throwing away what you set up for the last one.
   */
  aiProviderConfigs: Record<string, AiProviderConfig>;
  /** Model ID override; empty uses the provider's default model. */
  aiModel: string;
  /**
   * Endpoint override for providers that allow one (custom, Ollama, LM Studio,
   * Qwen's regional hosts). Empty uses the provider's shipped base URL.
   */
  aiBaseUrl: string;
  /** Language for AI output (English name, e.g. "Japanese"); empty lets the model decide. */
  aiLanguage: string;
  /** Free-text "About me" the assistant reads every turn (role, projects, hours, goals). */
  assistantProfile: string;
  /** The assistant's display name (its "soul" answers to this). */
  assistantName: string;
  /** Markdown SOUL.md-style identity block. Blank → the shipped DEFAULT_SOUL is used. */
  assistantSoul: string;
  /** How freely the assistant may apply write tools. */
  assistantPermissionLevel: PermissionLevel;
  /** Master switch for self-curated memory (background review + recall). */
  assistantMemoryEnabled: boolean;
  /** Optional cheaper model for the background memory review; empty → reuse aiModel. */
  assistantMemoryModel: string;
  /** Generate the daily debrief automatically at `debriefAutoTime`. */
  debriefAutoEnabled: boolean;
  /** Local time of day (`HH:mm`) for the automatic debrief. */
  debriefAutoTime: string;
  /**
   * Ambient focus atmosphere. Visual scene and sound layers are independent
   * axes; both default to off so the focus surfaces are unchanged out of the box.
   */
  /** Active procedural scene id (a `SCENES` entry) or `"none"`. */
  ambientScene: string;
  /** Focus clock face (a `CLOCKS` entry id); unknown values fall back to the ring. */
  focusClockStyle: string;
  /**
   * Per-sound layer prefs keyed by `SoundDef.id`. Default-merged against the
   * live `SOUNDS` manifest on use, so adding/removing a sound never corrupts
   * stored prefs (see `normalizeAmbientSounds`).
   */
  ambientSounds: Record<string, AmbientSoundPref>;
  /** Master output volume applied across all layers, 0..1. */
  ambientMasterVolume: number;
  /** Master mute toggle, independent of master volume. */
  ambientMuted: boolean;
  /**
   * Calendar. Yolo mirrors connected calendars read-only; these settings say
   * how the mirror is presented, and hold the OAuth client the sign-in uses.
   */
  /**
   * Google OAuth client id for the calendar sign-in. Empty until the user
   * pastes one (or a build supplies `VITE_GOOGLE_CLIENT_ID`) — Google requires
   * every desktop app to bring its own, and there is no shared fallback that
   * would be honest to ship.
   */
  googleClientId: string;
  /**
   * The matching client secret. Google issues one for "Desktop app" clients and
   * still expects it at the token endpoint, even though PKCE is what actually
   * protects the exchange — it is a client *identifier*, not a user secret.
   * Left empty for client types that don't issue one.
   */
  googleClientSecret: string;
  /** Show connected-calendar events alongside tasks on the Today page. */
  calendarShowInToday: boolean;
  /** Include events the user has declined. Off by default — a declined meeting
   *  is not a claim on your day. */
  calendarShowDeclined: boolean;
  /** Include all-day events. Off keeps the day view about time you actually owe. */
  calendarShowAllDay: boolean;
  /**
   * Rest / break mode. Rest is never tracked as a task; these only control when
   * and how the rest screen appears.
   */
  /** Master switch for the rest feature (entry points + auto-rest). */
  restEnabled: boolean;
  /** Default rest length in minutes for manual and offered breaks. */
  restDefaultMinutes: number;
  /** What to do once a focus session ends with "done". */
  restAfterTask: RestAfterTask;
  /**
   * Only offer / start an after-task break when the finished session ran at
   * least this long, so wrapping up a two-minute errand never nags you to rest.
   */
  restAfterTaskMinSessionMinutes: number;
};

/**
 * Remembered configuration for one provider. Every field is optional: an entry
 * only records what the user actually set.
 */
export type AiProviderConfig = {
  /** API key or OAuth-issued credential. */
  key?: string;
  /** Endpoint override, for providers that allow one. */
  baseUrl?: string;
  /** Last model picked for this provider. */
  model?: string;
  /**
   * The key was issued by signing in rather than pasted. Only changes how the
   * credential is presented (and that "Disconnect" is offered) — it is sent
   * exactly like a pasted key.
   */
  oauth?: boolean;
  /**
   * Refresh token, for sign-ins that return an expiring access token rather
   * than a durable key. `key` then holds the access token.
   */
  refreshToken?: string;
  /** Epoch milliseconds at which `key` stops being accepted. */
  expiresAt?: number;
  /** Account the credential belongs to, when the API wants it named. */
  accountId?: string;
};

/** Stored preference for a single ambient sound layer. */
export type AmbientSoundPref = {
  enabled: boolean;
  /** Per-layer volume, 0..1. */
  volume: number;
};

export const DEFAULT_SETTINGS: AppSettings = {
  defaultCategoryId: "inbox",
  dailyFocusTargetMinutes: 240,
  startWeekOnMonday: true,
  theme: "system",
  enableTray: true,
  enableNotifications: true,
  reminderChannels: {
    // Being late to your own plan is the one worth interrupting for. A planned
    // end matters slightly less, and an overrun is visible on the timer you are
    // already looking at — so it stays in the inbox unless you say otherwise.
    start: "banner",
    "planned-end": "banner",
    overrun: "silent"
  },
  reminderEscalate: true,
  reminderFocusGuard: true,
  reminderQuietHoursEnabled: false,
  reminderQuietStart: "22:00",
  reminderQuietEnd: "08:00",
  globalShortcut: "CommandOrControl+Shift+Space",
  birthDate: "",
  lifeExpectancyYears: 80,
  aiProvider: "anthropic",
  aiApiKey: "",
  aiProviderConfigs: {},
  aiModel: "",
  aiBaseUrl: "",
  aiLanguage: "",
  assistantProfile: "",
  assistantName: "Yolo Assistant",
  assistantSoul: "",
  assistantPermissionLevel: "auto",
  assistantMemoryEnabled: true,
  assistantMemoryModel: "",
  debriefAutoEnabled: false,
  debriefAutoTime: "23:00",
  ambientScene: "none",
  focusClockStyle: "ring",
  ambientSounds: {},
  ambientMasterVolume: 0.6,
  ambientMuted: false,
  googleClientId: "",
  googleClientSecret: "",
  calendarShowInToday: true,
  calendarShowDeclined: false,
  calendarShowAllDay: true,
  restEnabled: true,
  restDefaultMinutes: 5,
  restAfterTask: "ask",
  restAfterTaskMinSessionMinutes: 15
};
