import { useSettingsStore } from "../../../stores/settingsStore";
import { Field } from "../../ui/Field";
import { ShortcutInput } from "../../ui/ShortcutInput";
import { SettingsCard } from "../SettingsControls";

export function ShortcutPane() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <SettingsCard>
      <div className="max-w-sm">
        <Field label="Shortcut key">
          <ShortcutInput
            value={settings.globalShortcut}
            onChange={(value) => void updateSetting("globalShortcut", value)}
          />
        </Field>
      </div>
    </SettingsCard>
  );
}
