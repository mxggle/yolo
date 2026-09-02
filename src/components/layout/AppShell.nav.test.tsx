import { BarChart3, CalendarDays, CheckSquare, Settings } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireClick, render } from "../assistant/_render";
import { useUiStore } from "../../stores/uiStore";
import { AppShell } from "./AppShell";

/**
 * The sidebar names the product's three beats and the pages inside a beat are
 * its tabs, so "which nav item is lit" is now *derived* rather than an equality
 * check. That derivation is load-bearing for every deep link in the app — the
 * tray's "My Day", the debrief toast, `useAgentTriggers` — all of which request
 * a member route and must still light up the beat that owns it.
 */

type RouteId = "today" | "plan" | "backlog" | "my-day" | "history" | "life" | "settings";

const routes = [
  { id: "today" as const, label: "Today", icon: CheckSquare },
  {
    id: "plan" as const,
    label: "Plan",
    icon: CalendarDays,
    members: [
      { id: "plan" as const, label: "Schedule" },
      { id: "backlog" as const, label: "Backlog" }
    ]
  },
  {
    id: "my-day" as const,
    label: "Review",
    icon: BarChart3,
    members: [
      { id: "my-day" as const, label: "My Day" },
      { id: "history" as const, label: "History" },
      { id: "life" as const, label: "Life" }
    ]
  },
  { id: "settings" as const, label: "Settings", icon: Settings, group: "footer" as const }
];

function shell(activeRoute: RouteId, onRouteChange = vi.fn()) {
  const container = render(
    <AppShell
      routes={routes}
      activeRoute={activeRoute}
      onRouteChange={onRouteChange}
      title="Yolo"
    >
      <div>canvas</div>
    </AppShell>
  );
  return { container, onRouteChange };
}

function litNavItem(container: HTMLElement): string | null {
  return (
    container.querySelector('nav button[aria-current="page"]')?.getAttribute("aria-label") ??
    null
  );
}

function tabs(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[role="tab"]')].map(
    (tab) => `${tab.textContent?.trim()}${tab.getAttribute("aria-selected") === "true" ? "*" : ""}`
  );
}

beforeEach(() => {
  useUiStore.setState({ sidebarCollapsed: false, shellPane: "canvas", assistantOpen: false });
});

describe("AppShell — the sidebar is the product's three beats", () => {
  it("lights the beat a member route belongs to, not just an exact match", () => {
    // "backlog" is not a nav item at all any more; it lives inside Plan.
    const { container } = shell("backlog");
    expect(litNavItem(container)).toBe("Plan");
  });

  it("keeps deep links working — a requested member route lands on its beat", () => {
    // What the tray, the debrief toast and the trigger toast all request.
    const { container } = shell("my-day");
    expect(litNavItem(container)).toBe("Review");
    expect(tabs(container)).toEqual(["My Day*", "History", "Life"]);
  });

  it("shows the beat's sections, marking the one in view", () => {
    const { container } = shell("history");
    expect(tabs(container)).toEqual(["My Day", "History*", "Life"]);
  });

  it("navigates when a section is chosen", () => {
    const { container, onRouteChange } = shell("backlog");
    const schedule = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Schedule"
    );
    fireClick(schedule!);
    expect(onRouteChange).toHaveBeenCalledWith("plan");
  });

  it("shows no section strip for a beat that is a single page", () => {
    const { container } = shell("today");
    expect(litNavItem(container)).toBe("Today");
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });

  it("leaves footer routes out of the beats", () => {
    const { container } = shell("settings");
    expect(litNavItem(container)).toBe("Settings");
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });
});
