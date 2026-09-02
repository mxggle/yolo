import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  XCircle
} from "lucide-react";
import { useState } from "react";
import { AI_LANGUAGES } from "../../services/ai/languages";
import { clearModelCache } from "../../services/ai/modelDirectory";
import { connectOpenRouter } from "../../services/ai/oauth";
import { testConnection } from "../../services/ai/connectionCheck";
import {
  PROVIDERS,
  PROVIDER_GROUP_LABELS,
  getProvider
} from "../../services/ai/providerCatalog";
import { switchProviderPatch } from "../../services/ai/providerProfiles";
import { useSettingsStore } from "../../stores/settingsStore";
import type { AiProvider } from "../../types";
import { openExternal } from "../../utils/openExternal";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu";
import { cn } from "../../utils/cn";
import { ModelPicker } from "./ModelPicker";

const PROVIDER_OPTIONS: SelectOption<AiProvider>[] = PROVIDERS.map((provider) => ({
  value: provider.id,
  label: provider.label,
  group: PROVIDER_GROUP_LABELS[provider.group],
  ...(provider.blurb ? { description: provider.blurb } : {})
}));

type TestState =
  | { status: "idle" }
  | { status: "testing" }
  | { status: "ok"; message: string }
  | { status: "failed"; message: string };

/**
 * Provider setup: pick who serves the model, prove the connection works, then
 * choose the model from what that provider actually offers.
 *
 * Two things drive the layout. Credentials are remembered per provider, so
 * trying a local model and coming back doesn't cost you your key. And the
 * fields that don't apply to a provider (a base URL for a hosted API, a key for
 * a local runtime) aren't shown at all rather than shown inert.
 */
export function ProviderSettings() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const updateSettingQuiet = useSettingsStore((state) => state.updateSettingQuiet);
  const [showApiKey, setShowApiKey] = useState(false);
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const [connecting, setConnecting] = useState(false);

  const provider = getProvider(settings.aiProvider);

  async function changeProvider(next: AiProvider) {
    if (next === settings.aiProvider) return;
    setTest({ status: "idle" });
    clearModelCache();
    await updateSettings(switchProviderPatch(settings, next));
  }

  async function runTest() {
    setTest({ status: "testing" });
    const result = await testConnection(settings);
    setTest(
      result.ok
        ? { status: "ok", message: `${result.model} answered in ${result.latencyMs} ms` }
        : { status: "failed", message: result.message }
    );
  }

  async function connectOauth() {
    setConnecting(true);
    setTest({ status: "idle" });
    try {
      const key = await connectOpenRouter();
      clearModelCache();
      await updateSetting("aiApiKey", key);
    } catch (error) {
      setTest({
        status: "failed",
        message: error instanceof Error ? error.message : String(error)
      });
    } finally {
      setConnecting(false);
    }
  }

  const keyConfigured = settings.aiApiKey.trim().length > 0;

  return (
    <>
      {/* Two-up against the settings content column (SettingsPage owns the
          `@container`), so a narrow canvas gets one field per row instead of
          two crushed ones. */}
      <div className="grid gap-4 @[560px]:grid-cols-2">
        <Field label="Provider" hint={provider.blurb}>
          <SelectMenu
            label="AI provider"
            value={settings.aiProvider}
            onChange={(value) => void changeProvider(value)}
            options={PROVIDER_OPTIONS}
          />
        </Field>

        {provider.requiresKey ? (
          <Field
            label="API key"
            hint={
              provider.keyPrefix && keyConfigured && !settings.aiApiKey.startsWith(provider.keyPrefix)
                ? `${provider.label} keys usually start with ${provider.keyPrefix}`
                : undefined
            }
          >
            <div className="relative">
              <Input
                type={showApiKey ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                placeholder={provider.keyPrefix ? `${provider.keyPrefix}…` : "Paste your API key"}
                value={settings.aiApiKey}
                onChange={(event) => {
                  clearModelCache();
                  setTest({ status: "idle" });
                  updateSettingQuiet("aiApiKey", event.target.value);
                }}
                className="pr-9"
              />
              <button
                type="button"
                aria-label={showApiKey ? "Hide API key" : "Show API key"}
                title={showApiKey ? "Hide API key" : "Show API key"}
                onClick={() => setShowApiKey((value) => !value)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground focus-visible:shadow-ring"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
        ) : (
          <Field label="Authentication" hint="This runtime runs locally and needs no key.">
            <p className="flex h-9 items-center text-sm text-muted-foreground">
              No key required
            </p>
          </Field>
        )}

        <Field
          label="Model"
          hint={
            provider.defaultModel
              ? `Fetched from ${provider.label} — leave on Auto for ${provider.defaultModel}`
              : `Fetched from ${provider.label}`
          }
        >
          <ModelPicker
            label="Model"
            settings={settings}
            value={settings.aiModel}
            onChange={(model) => void updateSetting("aiModel", model)}
            {...(provider.defaultModel
              ? { autoLabel: `Auto — ${provider.defaultModel}` }
              : {})}
          />
        </Field>

        {provider.editableBaseUrl ? (
          <Field
            label="Base URL"
            hint={
              provider.baseUrl
                ? `Leave empty for ${provider.baseUrl}`
                : "OpenAI-compatible endpoint, e.g. http://localhost:11434/v1"
            }
          >
            <Input
              type="text"
              spellCheck={false}
              placeholder={provider.baseUrl || "https://your-endpoint/v1"}
              value={settings.aiBaseUrl}
              onChange={(event) => {
                clearModelCache();
                setTest({ status: "idle" });
                updateSettingQuiet("aiBaseUrl", event.target.value);
              }}
            />
          </Field>
        ) : null}

        <Field
          label="Output language"
          hint="The language AI features write in, e.g. the daily debrief"
        >
          <SelectMenu
            label="Output language"
            value={settings.aiLanguage}
            onChange={(value) => void updateSetting("aiLanguage", value)}
            options={AI_LANGUAGES.map((language) => ({
              value: language.value,
              label: language.label
            }))}
          />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {provider.oauth ? (
          <Button
            variant="secondary"
            size="sm"
            loading={connecting}
            onClick={() => void connectOauth()}
          >
            {connecting ? null : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {keyConfigured ? "Reconnect" : `Connect with ${provider.label}`}
          </Button>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          loading={test.status === "testing"}
          onClick={() => void runTest()}
        >
          Test connection
        </Button>

        {provider.keyUrl ? (
          <button
            type="button"
            onClick={() => void openExternal(provider.keyUrl as string)}
            className="inline-flex items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground focus-visible:shadow-ring"
          >
            Get an API key
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}

        {test.status === "ok" || test.status === "failed" ? (
          <p
            className={cn(
              "inline-flex min-w-0 items-center gap-1.5 text-xs",
              test.status === "ok" ? "text-success" : "text-destructive"
            )}
            role="status"
          >
            {test.status === "ok" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{test.message}</span>
          </p>
        ) : null}
      </div>
    </>
  );
}
