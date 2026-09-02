import { Monitor, Moon, Sun } from "lucide-react";
import { useSettingsStore } from "../../../stores/settingsStore";
import { useTaskStore } from "../../../stores/taskStore";
import type { AppTheme } from "../../../types";
import { CategoryDot } from "../../ui/CategoryDot";
import { Field } from "../../ui/Field";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { SelectMenu } from "../../ui/SelectMenu";
import { ChoiceRow, DeferredNumberInput, SettingRow, SettingsCard } from "../SettingsControls";

// Three mutually exclusive looks, all worth seeing at once — a dropdown would
// hide two thirds of the answer behind a click.
const THEME_SEGMENTS: { value: AppTheme; label: string; icon: typeof Monitor }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon }
];

export function GeneralPane() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const categories = useTaskStore((state) => state.categories);

  return (
    <SettingsCard>
      <div className="grid gap-4 @[560px]:grid-cols-2">
        <Field label="Default category" hint="Where new tasks land.">
          <SelectMenu
            label="Default category"
            value={settings.defaultCategoryId}
            onChange={(value) => void updateSetting("defaultCategoryId", value)}
            options={categories.map((category) => ({
              value: category.id,
              label: category.name,
              adornment: <CategoryDot color={category.color} />
            }))}
          />
        </Field>
        <Field label="Daily focus target" hint="Focus minutes per day.">
          <DeferredNumberInput
            min={0}
            fallback={240}
            value={settings.dailyFocusTargetMinutes}
            onCommit={(value) => void updateSetting("dailyFocusTargetMinutes", value)}
          />
        </Field>
      </div>
      <div className="mt-4 divide-y divide-border border-t border-border">
        <ChoiceRow label="Theme" hint="Follow the system, or pin one.">
          <SegmentedControl
            segments={THEME_SEGMENTS}
            value={settings.theme}
            onChange={(value) => void updateSetting("theme", value)}
          />
        </ChoiceRow>
        <SettingRow
          label="Start week on Monday"
          hint="Applies to calendars and week summaries."
          value={settings.startWeekOnMonday}
          onChange={(value) => void updateSetting("startWeekOnMonday", value)}
        />
      </div>
    </SettingsCard>
  );
}
