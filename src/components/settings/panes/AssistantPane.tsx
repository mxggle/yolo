import { Bell, SlidersHorizontal, Sparkles } from "lucide-react";
import { DEFAULT_SOUL } from "../../../services/ai/assistant/soul";
import type { PermissionLevel } from "../../../services/ai/assistant/agentTools/types";
import { DEFAULT_TRIGGER_DAILY_CAP } from "../../../services/ai/assistant/triggers/registry";
import { normalizeTriggerSwitches } from "../../../services/ai/assistant/triggers/triggerLog";
import { TRIGGER_IDS, type TriggerId } from "../../../services/ai/assistant/triggers/types";
import { useSettingsStore } from "../../../stores/settingsStore";
import { Field, Input, Textarea } from "../../ui/Field";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { ChoiceRow, DeferredNumberInput, SettingRow, SettingsCard } from "../SettingsControls";

const PERMISSION_SEGMENTS: { value: PermissionLevel; label: string; icon: typeof SlidersHorizontal }[] = [
  { value: "plan", label: "Plan", icon: SlidersHorizontal },
  { value: "ask", label: "Ask", icon: Bell },
  { value: "auto", label: "Auto", icon: Sparkles }
];

/** One line per trigger, in the order a day meets them. */
const TRIGGER_COPY: Record<TriggerId, { label: string; hint: string }> = {
  morning_brief: {
    label: "Morning brief",
    hint: "Opens the day with a short read on what's on and what to start first."
  },
  rollover: {
    label: "Yesterday's leftovers",
    hint: "On the first open of a new day, when unfinished work carried over."
  },
  overrun: {
    label: "Running long",
    hint: "When a focus session passes 1.5x the estimate you gave it."
  },
  idle_drift: {
    label: "Drifting",
    hint: "After 45 minutes with open tasks and no timer running."
  },
  evening_debrief: {
    label: "Daily debrief",
    hint: "Runs the end-of-day debrief at its scheduled time (set under Notifications)."
  }
};

export function AssistantPane() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const triggers = normalizeTriggerSwitches(settings.agentTriggers);

  return (
    <div className="space-y-4">
      <SettingsCard>
        <div className="space-y-4">
          <Field label="Assistant name" hint="What your assistant is called.">
            <Input
              type="text"
              placeholder="Yolo Assistant"
              value={settings.assistantName}
              onChange={(event) => void updateSetting("assistantName", event.target.value)}
            />
          </Field>
          <div>
            <Field
              label="Soul"
              hint="Defines who your assistant is and how it behaves — its identity, voice, and boundaries. Leave blank to use the default."
            >
              <Textarea
                rows={10}
                placeholder={DEFAULT_SOUL}
                value={settings.assistantSoul}
                onChange={(event) => void updateSetting("assistantSoul", event.target.value)}
                className="resize-y font-mono text-xs"
              />
            </Field>
            <button
              type="button"
              onClick={() => void updateSetting("assistantSoul", DEFAULT_SOUL)}
              className="mt-2 text-xs font-medium text-primary hover:underline"
            >
              Reset to default soul
            </button>
          </div>
          <Field
            label="About me"
            hint="About you — the assistant reads this to tailor its work to your role, projects, hours, and goals."
          >
            <Textarea
              rows={4}
              placeholder="e.g. I'm a product manager relocating to Tokyo. Mornings are for deep work; I keep meetings after 2pm. Current focus: the Q3 launch and learning Japanese."
              value={settings.assistantProfile}
              onChange={(event) => void updateSetting("assistantProfile", event.target.value)}
              className="resize-y"
            />
          </Field>
          <Field
            label="Autonomy"
            hint="Plan proposes changes, Ask confirms each change, Auto applies reversible changes."
          >
            <SegmentedControl
              segments={PERMISSION_SEGMENTS}
              value={settings.assistantPermissionLevel}
              onChange={(level) => void updateSetting("assistantPermissionLevel", level)}
              className="justify-self-start"
            />
          </Field>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Speaking first"
        description="Moments where the assistant opens the conversation instead of waiting to be asked. It always proposes and never applies a change on its own — that holds even on Auto. Turn all of these off and it speaks only when spoken to."
      >
        <div className="divide-y divide-border">
          {TRIGGER_IDS.map((id) => (
            <SettingRow
              key={id}
              label={TRIGGER_COPY[id].label}
              hint={TRIGGER_COPY[id].hint}
              value={triggers[id]}
              onChange={(next) => void updateSetting("agentTriggers", { ...triggers, [id]: next })}
            />
          ))}
          <ChoiceRow
            label="Most per day"
            hint="A hard ceiling across all of them. Once it's reached, the assistant stays quiet until tomorrow."
          >
            <DeferredNumberInput
              value={settings.agentTriggerDailyCap}
              min={0}
              max={20}
              fallback={DEFAULT_TRIGGER_DAILY_CAP}
              onCommit={(next) => void updateSetting("agentTriggerDailyCap", next)}
            />
          </ChoiceRow>
        </div>
      </SettingsCard>
    </div>
  );
}
