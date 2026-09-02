import { useSettingsStore } from "../../../stores/settingsStore";
import { Field } from "../../ui/Field";
import { TimeField } from "../../ui/TimeField";
import { ProviderSettings } from "../ProviderSettings";
import { SettingRow, SettingsCard } from "../SettingsControls";

export function ProviderPane() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <>
      <SettingsCard>
        <ProviderSettings />
      </SettingsCard>

      <SettingsCard
        title="Daily debrief"
        description="Let Yolo write the day's debrief for you, on a schedule."
      >
        <SettingRow
          label="Automatic daily debrief"
          hint="Generate the debrief on a schedule and notify you when it's ready."
          value={settings.debriefAutoEnabled}
          onChange={(value) => void updateSetting("debriefAutoEnabled", value)}
        />
        {settings.debriefAutoEnabled ? (
          <div className="max-w-[12rem] border-t border-border pt-4">
            <Field label="Debrief time" hint="Local time, every day">
              <TimeField
                label="Debrief time"
                value={settings.debriefAutoTime}
                onChange={(value) => void updateSetting("debriefAutoTime", value)}
                step={30}
                className="w-full"
              />
            </Field>
          </div>
        ) : null}
      </SettingsCard>
    </>
  );
}
