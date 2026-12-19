import { Bell } from "lucide-react";
import { useNotificationPermission } from "../../../hooks/useNotificationPermission";
import { previewReminder } from "../../../services/reminders/dispatch";
import type { ReminderChannel, ReminderKind } from "../../../services/reminders/types";
import { useSettingsStore } from "../../../stores/settingsStore";
import { useUiStore } from "../../../stores/uiStore";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Field";
import { SettingsSection } from "../../ui/PageHeader";
import { SettingRow } from "../controls";

/**
 * Reminder preferences, arranged the way the engine actually decides:
 * *what* each kind is worth (the channels), then *when* the app should hold
 * its tongue regardless (quiet hours, the focus guard).
 *
 * The old single "notification style" dropdown could only say "all of it is a
 * banner" or "all of it takes over the screen", which is why full screen was
 * unusable: nobody wants their whole display seized because a timer passed an
 * estimate.
 */

const KINDS: { kind: ReminderKind; label: string; hint: string }[] = [
  {
    kind: "start",
    label: "Time to start",
    hint: "A task you planned for this hour hasn't been started."
  },
  {
    kind: "planned-end",
    label: "Planned time is up",
    hint: "Work in progress has reached the end time you planned for it."
  },
  {
    kind: "overrun",
    label: "Over the estimate",
    hint: "The running task has used up the time you estimated."
  }
];

const CHANNELS: { value: ReminderChannel; label: string }[] = [
  { value: "silent", label: "In app only" },
  { value: "banner", label: "Desktop notification" },
  { value: "alert", label: "Full screen" }
];

function TimeField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      {label}
      <input
        type="time"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground outline-none focus-visible:shadow-ring"
      />
    </label>
  );
}

export function ReminderSettings() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const notificationPermission = useNotificationPermission();
  const addToast = useUiStore((state) => state.addToast);

  const setChannel = (kind: ReminderKind, channel: ReminderChannel) =>
    void updateSetting("reminderChannels", { ...settings.reminderChannels, [kind]: channel });

  async function sendPreview(channel: ReminderChannel) {
    await previewReminder(channel);
    // A banner that silently no-ops because the OS never granted permission is
    // the exact "reminder that never happened" this redesign is about; say so.
    if (channel === "banner" && notificationPermission.status !== "granted") {
      addToast({
        kind: "error",
        title: "Notifications are blocked",
        description:
          "Your OS hasn't allowed Yolo to show notifications, so desktop reminders can't reach you.",
        actions: notificationPermission.canOpenSettings
          ? [
              {
                label: "Open settings",
                variant: "primary",
                onClick: () => void notificationPermission.openSettings()
              }
            ]
          : undefined
      });
    }
  }

  return (
    <div className="grid gap-4">
      <SettingsSection
        icon={Bell}
        title="Reminders"
        description="Reminders wait in the bell until you answer them. These settings only decide how far out of the app each one is allowed to reach."
      >
        <div className="divide-y divide-border">
          <SettingRow
            label="Enable reminders"
            hint="Turn this off and nothing is tracked or raised."
            value={settings.enableNotifications}
            onChange={(value) => void updateSetting("enableNotifications", value)}
          />

          {settings.enableNotifications ? (
            <>
              {KINDS.map(({ kind, label, hint }) => (
                <div key={kind} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">{label}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
                  </div>
                  <div className="w-52 shrink-0">
                    <Select
                      value={settings.reminderChannels[kind]}
                      onChange={(event) =>
                        setChannel(kind, event.target.value as ReminderChannel)
                      }
                    >
                      {CHANNELS.map((channel) => (
                        <option key={channel.value} value={channel.value}>
                          {channel.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              ))}

              <SettingRow
                label="Escalate if ignored"
                hint="After three unanswered nudges, say it once on the full screen instead of a fourth banner."
                value={settings.reminderEscalate}
                onChange={(value) => void updateSetting("reminderEscalate", value)}
              />
              <SettingRow
                label="Protect focus sessions"
                hint="While a session is running, hold reminders about other tasks in the bell."
                value={settings.reminderFocusGuard}
                onChange={(value) => void updateSetting("reminderFocusGuard", value)}
              />

              <SettingRow
                label="Quiet hours"
                hint="Reminders still collect in the bell — they just stay silent."
                value={settings.reminderQuietHoursEnabled}
                onChange={(value) => void updateSetting("reminderQuietHoursEnabled", value)}
              />
              {settings.reminderQuietHoursEnabled ? (
                <div className="flex flex-wrap items-center gap-4 py-3">
                  <TimeField
                    label="From"
                    value={settings.reminderQuietStart}
                    onChange={(value) => void updateSetting("reminderQuietStart", value)}
                  />
                  <TimeField
                    label="Until"
                    value={settings.reminderQuietEnd}
                    onChange={(value) => void updateSetting("reminderQuietEnd", value)}
                  />
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      Desktop notifications
                    </span>
                    {notificationPermission.status === "granted" ? (
                      <Badge variant="success" dot>
                        Allowed
                      </Badge>
                    ) : (
                      <Badge variant="warning" dot>
                        Blocked
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {notificationPermission.status === "granted"
                      ? "Reminders set to “Desktop notification” can reach you outside Yolo."
                      : "Until your OS allows this, those reminders only appear in the bell."}
                  </div>
                </div>
                {notificationPermission.status !== "granted" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const result = await notificationPermission.request();
                      if (result !== "granted") {
                        await notificationPermission.openSettings();
                      }
                    }}
                  >
                    Allow
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">Preview</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    See exactly what a reminder looks like on each channel.
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void sendPreview("banner")}
                  >
                    Notification
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void sendPreview("alert")}
                  >
                    Full screen
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </SettingsSection>
    </div>
  );
}
