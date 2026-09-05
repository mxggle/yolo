import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  RefreshCw,
  Trash2
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  googleClientFrom,
  hasBundledGoogleClient
} from "../../../services/calendar/clientConfig";
import { hasGoogleClient } from "../../../services/calendar/googleAuth";
import { useCalendarStore } from "../../../stores/calendarStore";
import { useSettingsStore } from "../../../stores/settingsStore";
import type { AppSettings } from "../../../types";
import { cn } from "../../../utils/cn";
import { openExternal } from "../../../utils/openExternal";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Field, Input } from "../../ui/Field";
import { IconButton } from "../../ui/IconButton";
import { SettingsSection } from "../../ui/PageHeader";
import { Switch } from "../../ui/Switch";
import { SettingRow } from "../controls";

const GOOGLE_CONSOLE_URL = "https://console.cloud.google.com/apis/credentials";

/**
 * Connecting calendars, choosing which ones show, and where they show.
 *
 * The section is ordered the way the decision actually goes: connect, then
 * pick calendars, then decide how loud they are. The OAuth client fields sit
 * last and collapsed — they are setup plumbing, and after the first connection
 * nobody should have to look at them again.
 */
export function CalendarSettings() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  const accounts = useCalendarStore((state) => state.accounts);
  const calendars = useCalendarStore((state) => state.calendars);
  const status = useCalendarStore((state) => state.status);
  const connecting = useCalendarStore((state) => state.connecting);
  const connect = useCalendarStore((state) => state.connect);
  const disconnect = useCalendarStore((state) => state.disconnect);
  const sync = useCalendarStore((state) => state.sync);
  const setCalendarSelected = useCalendarStore((state) => state.setCalendarSelected);

  const clientReady = hasGoogleClient(googleClientFrom(settings));
  // The setup fields open themselves when there is nothing to connect *with*,
  // so a build without a bundled client explains itself instead of failing.
  const [setupOpen, setSetupOpen] = useState(!clientReady);

  return (
    <div className="grid gap-4">
      <SettingsSection
        icon={CalendarDays}
        title="Google Calendar"
        description="Yolo mirrors your calendars read-only: it shows what your day already owes, and never writes anything back."
      >
        {accounts.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Connect an account and its events appear on Today, in the day line, and on
              the Calendar page — where you can turn any meeting into a tracked focus
              session.
            </p>
            <Button
              className="justify-self-start"
              loading={connecting}
              disabled={!clientReady}
              onClick={() => void connect()}
            >
              <Link2 className="h-4 w-4" />
              Connect Google Calendar
            </Button>
            {!clientReady ? (
              <p className="text-xs text-warning-soft-foreground">
                Add an OAuth client id below first — Google requires every desktop app to
                bring its own.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-2">
            {accounts.map((account) => (
              <div
                key={account.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface-2/60 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-foreground">
                      {account.email}
                    </span>
                    {account.last_error ? (
                      <Badge variant="danger">Needs attention</Badge>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {account.last_error ? (
                      <span className="flex items-center gap-1 text-destructive">
                        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {account.last_error}
                      </span>
                    ) : account.last_synced_at ? (
                      `Synced ${formatDistanceToNow(new Date(account.last_synced_at), {
                        addSuffix: true
                      })}`
                    ) : (
                      "Not synced yet"
                    )}
                  </div>
                </div>
                <IconButton
                  icon={Trash2}
                  label={`Disconnect ${account.email}`}
                  onClick={() => void disconnect(account.id)}
                />
              </div>
            ))}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void sync()}
                disabled={status === "syncing"}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", status === "syncing" && "animate-spin")}
                />
                {status === "syncing" ? "Syncing…" : "Sync now"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                loading={connecting}
                disabled={!clientReady}
                onClick={() => void connect()}
              >
                <Link2 className="h-3.5 w-3.5" />
                Add another account
              </Button>
            </div>
          </div>
        )}
      </SettingsSection>

      {calendars.length > 0 ? (
        <SettingsSection
          title="Calendars to show"
          description="Only the ones you tick are mirrored and drawn. Everything else stays untouched in Google."
        >
          <div className="grid gap-1">
            {accounts.map((account) => {
              const owned = calendars.filter(
                (calendar) => calendar.account_id === account.id
              );
              if (owned.length === 0) return null;
              return (
                <div key={account.id} className="grid gap-1">
                  {accounts.length > 1 ? (
                    <div className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                      {account.email}
                    </div>
                  ) : null}
                  {owned.map((calendar) => (
                    <div
                      key={calendar.id}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-inset ring-black/10"
                          style={{ backgroundColor: calendar.color ?? "#9ca3af" }}
                        />
                        <span className="truncate text-sm text-foreground">
                          {calendar.summary}
                        </span>
                        {calendar.is_primary ? (
                          <Badge variant="neutral" className="shrink-0">
                            Primary
                          </Badge>
                        ) : null}
                      </div>
                      <Switch
                        checked={calendar.selected}
                        onChange={(next) => void setCalendarSelected(calendar.id, next)}
                        label={`Show ${calendar.summary}`}
                      />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </SettingsSection>
      ) : null}

      <SettingsSection
        title="How events appear"
        description="Calendar events never become tasks on their own — they sit alongside your work until you choose to focus on one."
      >
        <SettingRow
          label="Show on Today"
          hint="Meetings appear in the day's list and on the day line."
          value={settings.calendarShowInToday}
          onChange={(value) => void updateSetting("calendarShowInToday", value)}
        />
        <SettingRow
          label="Show all-day events"
          hint="Trips, birthdays, out-of-office — shown as a band above the day."
          value={settings.calendarShowAllDay}
          onChange={(value) => void updateSetting("calendarShowAllDay", value)}
        />
        <SettingRow
          label="Show declined events"
          hint="Off by default: an hour you declined is an hour you got back."
          value={settings.calendarShowDeclined}
          onChange={(value) => void updateSetting("calendarShowDeclined", value)}
        />
      </SettingsSection>

      <section className="rounded-xl border border-border bg-surface shadow-card dark:ring-1 dark:ring-inset dark:ring-white/[0.04]">
        <button
          type="button"
          onClick={() => setSetupOpen((open) => !open)}
          aria-expanded={setupOpen}
          className="flex w-full items-center justify-between gap-2 px-5 py-4 text-left outline-none focus-visible:shadow-ring"
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Google OAuth client
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {hasBundledGoogleClient()
                ? "This build ships a client. Override it only if you want to use your own Google Cloud project."
                : "Google requires each desktop app to register its own client. Yours takes about two minutes to create."}
            </p>
          </div>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-normal",
              setupOpen && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>

        {setupOpen ? <ClientSetup settings={settings} /> : null}
      </section>
    </div>
  );
}

/**
 * The client id and secret, committed on blur rather than per keystroke — these
 * are pasted values, and saving on every character would fire a toast per
 * letter and store a dozen half-written client ids on the way through.
 */
function ClientSetup({ settings }: { settings: AppSettings }) {
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const [clientId, setClientId] = useState(settings.googleClientId);
  const [clientSecret, setClientSecret] = useState(settings.googleClientSecret);
  const [showSecret, setShowSecret] = useState(false);

  // Follow changes made elsewhere (another window, a restored backup).
  useEffect(() => setClientId(settings.googleClientId), [settings.googleClientId]);
  useEffect(() => setClientSecret(settings.googleClientSecret), [settings.googleClientSecret]);

  function commit() {
    const patch: Partial<AppSettings> = {};
    if (clientId.trim() !== settings.googleClientId) patch.googleClientId = clientId.trim();
    if (clientSecret.trim() !== settings.googleClientSecret) {
      patch.googleClientSecret = clientSecret.trim();
    }
    if (Object.keys(patch).length > 0) void updateSettings(patch);
  }

  return (
    <div className="border-t border-border px-5 pb-5 pt-4">
      <ol className="mb-4 grid gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <li>
          1. In Google Cloud Console, enable the <strong>Google Calendar API</strong> for a
          project.
        </li>
        <li>
          2. Create an OAuth client of type <strong>Desktop app</strong>.
        </li>
        <li>3. Paste the client id (and the secret Google shows next to it) below.</li>
      </ol>
      <button
        type="button"
        onClick={() => void openExternal(GOOGLE_CONSOLE_URL)}
        className="mb-4 inline-flex items-center gap-1 text-xs text-subtle outline-none transition-colors duration-fast hover:text-foreground focus-visible:shadow-ring"
      >
        Open Google Cloud credentials
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </button>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client ID">
          <Input
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="1234-abc.apps.googleusercontent.com"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            onBlur={commit}
          />
        </Field>
        <Field label="Client secret" hint="Optional — only some client types have one.">
          <div className="relative">
            <Input
              type={showSecret ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder="GOCSPX-…"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
              onBlur={commit}
              className="pr-9"
            />
            <button
              type="button"
              aria-label={showSecret ? "Hide client secret" : "Show client secret"}
              title={showSecret ? "Hide client secret" : "Show client secret"}
              onClick={() => setShowSecret((value) => !value)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground focus-visible:shadow-ring"
            >
              {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
      </div>
    </div>
  );
}
