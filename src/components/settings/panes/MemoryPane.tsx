import { DEFAULT_MODELS } from "../../../services/ai/providers";
import { useSettingsStore } from "../../../stores/settingsStore";
import { Field } from "../../ui/Field";
import { MemoryManager } from "../MemoryManager";
import { ModelPicker } from "../ModelPicker";
import { SettingRow, SettingsCard } from "../SettingsControls";

export function MemoryPane() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <SettingsCard>
      <SettingRow
        label="Self-curated memory"
        hint="Learn from your conversations and recall what matters in future chats."
        value={settings.assistantMemoryEnabled}
        onChange={(value) => void updateSetting("assistantMemoryEnabled", value)}
      />
      <div className="mt-1 space-y-4 border-t border-border pt-4">
        {settings.assistantMemoryEnabled ? (
          <Field
            label="Memory model (optional)"
            hint="A cheaper model for the background memory review. Leave empty to reuse your assistant model."
          >
            <ModelPicker
              label="Memory model"
              settings={settings}
              value={settings.assistantMemoryModel}
              onChange={(model) => void updateSetting("assistantMemoryModel", model)}
              autoLabel={`Same as assistant — ${
                settings.aiModel || DEFAULT_MODELS[settings.aiProvider] || "provider default"
              }`}
            />
          </Field>
        ) : null}
        <MemoryManager />
      </div>
    </SettingsCard>
  );
}
