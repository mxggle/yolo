import { AppWindow, Keyboard } from "lucide-react";
import { useSettingsStore } from "../../../stores/settingsStore";
import { Field } from "../../ui/Field";
import { SettingsSection } from "../../ui/PageHeader";
import { ShortcutInput } from "../../ui/ShortcutInput";
import { SettingRow } from "../controls";

/**
 * How Yolo behaves as a desktop app. Everything about *reminders* — channels,
 * quiet hours, the focus guard, previews — now lives on its own tab, because
 * it turned out to be a subject rather than a switch.
 */
export function SystemSettings() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <div className="grid gap-4">
      <SettingsSection icon={AppWindow} title="Menu bar & tray">
        <div className="divide-y divide-border">
          <SettingRow
            label="Enable tray"
            hint="Keep Yolo in the menu bar / system tray."
            value={settings.enableTray}
            onChange={(value) => void updateSetting("enableTray", value)}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        icon={Keyboard}
        title="Global shortcut"
        description="Quick-add shortcut used both inside the app and system-wide while Yolo is running."
      >
        <div className="max-w-sm">
          <Field label="Shortcut key">
            <ShortcutInput
              value={settings.globalShortcut}
              onChange={(value) => void updateSetting("globalShortcut", value)}
            />
          </Field>
        </div>
      </SettingsSection>
    </div>
  );
}
