import { Bell, Bot, Brain, Coffee, Keyboard, Sparkles, SlidersHorizontal, Tags } from "lucide-react";
import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import { AssistantPane } from "./panes/AssistantPane";
import { CategoriesPane } from "./panes/CategoriesPane";
import { GeneralPane } from "./panes/GeneralPane";
import { MemoryPane } from "./panes/MemoryPane";
import { NotificationsPane } from "./panes/NotificationsPane";
import { ProviderPane } from "./panes/ProviderPane";
import { RestPane } from "./panes/RestPane";
import { ShortcutPane } from "./panes/ShortcutPane";

export type SettingsPane = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Shown under the title — the page header carries it, not the card. */
  description?: string;
  component: ComponentType;
};

/**
 * Settings is a set of small pages, not one long scroll: the left column picks
 * a pane and only that pane renders. Order here is the order in the index.
 */
export const SETTINGS_GROUPS: { group: string; panes: SettingsPane[] }[] = [
  {
    group: "Planning",
    panes: [
      {
        id: "general",
        label: "General",
        icon: SlidersHorizontal,
        description: "Defaults for new tasks, your daily focus target, and how Yolo looks.",
        component: GeneralPane
      },
      {
        id: "categories",
        label: "Categories",
        icon: Tags,
        description:
          "Organize tasks by area. Pick a color so they stand out across the app.",
        component: CategoriesPane
      },
      {
        id: "rest",
        label: "Rest",
        icon: Coffee,
        description:
          "Breaks help your time count. Rest is never tracked as a task — it stays out of your stats and shows in the log only as a calm marker.",
        component: RestPane
      }
    ]
  },
  {
    group: "AI assistant",
    panes: [
      {
        id: "provider",
        label: "Provider",
        icon: Sparkles,
        description:
          "Connect a model provider to power the assistant, the daily debrief and smart capture. Your key is only sent to the provider you choose.",
        component: ProviderPane
      },
      {
        id: "assistant",
        label: "Assistant",
        icon: Bot,
        description:
          "Shape who your assistant is, what it knows about you, and how much it can do on its own.",
        component: AssistantPane
      },
      {
        id: "memory",
        label: "Memory",
        icon: Brain,
        description:
          "Let the assistant remember durable facts about you between conversations.",
        component: MemoryPane
      }
    ]
  },
  {
    group: "System",
    panes: [
      {
        id: "notifications",
        label: "Notifications & tray",
        icon: Bell,
        description: "How reminders reach you, and whether Yolo stays in the tray.",
        component: NotificationsPane
      },
      {
        id: "shortcut",
        label: "Global shortcut",
        icon: Keyboard,
        description:
          "Quick-add shortcut used both inside the app and system-wide while Yolo is running.",
        component: ShortcutPane
      }
    ]
  }
];

export const SETTINGS_PANES: SettingsPane[] = SETTINGS_GROUPS.flatMap((group) => group.panes);

export const DEFAULT_SETTINGS_PANE = SETTINGS_PANES[0].id;

export function findSettingsPane(id: string): SettingsPane {
  return SETTINGS_PANES.find((pane) => pane.id === id) ?? SETTINGS_PANES[0];
}
