import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireClick, flush, render } from "../assistant/_render";
import { DEFAULT_SETTINGS, type AppSettings } from "../../types";

const store = vi.hoisted(() => ({
  settings: {} as AppSettings,
  updateSetting: vi.fn(async () => {}),
  updateSettings: vi.fn(async () => {}),
  updateSettingQuiet: vi.fn()
}));
vi.mock("../../stores/settingsStore", () => ({
  useSettingsStore: (selector: (state: typeof store) => unknown) => selector(store)
}));

const connection = vi.hoisted(() => ({ testConnection: vi.fn() }));
vi.mock("../../services/ai/connectionCheck", () => connection);

import { ProviderSettings } from "./ProviderSettings";

function mount(overrides: Partial<AppSettings> = {}): HTMLElement {
  store.settings = { ...DEFAULT_SETTINGS, ...overrides };
  return render(<ProviderSettings />);
}

function button(root: ParentNode, label: RegExp): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll("button")).find(
    (element) =>
      label.test(element.getAttribute("aria-label") ?? "") ||
      label.test(element.textContent ?? "")
  );
  if (!found) throw new Error(`button ${label} not found`);
  return found;
}

describe("ProviderSettings", () => {
  beforeEach(() => {
    store.updateSetting.mockClear();
    store.updateSettings.mockClear();
    connection.testConnection.mockReset();
  });

  it("asks for a key for a hosted provider and links to its console", () => {
    const root = mount({ aiProvider: "openai" });
    expect(root.textContent).toContain("API key");
    expect(root.textContent).toContain("Get an API key");
    expect(root.textContent).not.toContain("Base URL");
  });

  it("shows a base URL — and no key field — for a local runtime", () => {
    const root = mount({ aiProvider: "ollama" });
    expect(root.textContent).toContain("No key required");
    expect(root.textContent).toContain("Base URL");
  });

  it("offers one-click sign-in only where the provider supports it", () => {
    expect(mount({ aiProvider: "openrouter" }).textContent).toContain(
      "Connect with OpenRouter"
    );
    expect(mount({ aiProvider: "anthropic" }).textContent).not.toContain("Connect with");
  });

  it("reports a successful connection test with its latency", async () => {
    connection.testConnection.mockResolvedValue({
      ok: true,
      latencyMs: 412,
      model: "gpt-5.1"
    });
    const root = mount({ aiProvider: "openai", aiApiKey: "sk-test" });

    fireClick(button(root, /test connection/i));
    await flush();

    expect(root.textContent).toContain("gpt-5.1 answered in 412 ms");
  });

  it("reports a failed connection test", async () => {
    connection.testConnection.mockResolvedValue({ ok: false, message: "Invalid key" });
    const root = mount({ aiProvider: "openai", aiApiKey: "sk-bad" });

    fireClick(button(root, /test connection/i));
    await flush();

    expect(root.textContent).toContain("Invalid key");
  });
});
