import type { AiProvider, AiProviderProfile, AppSettings } from "../../types";

type ProfileFields = Pick<
  AppSettings,
  "aiProvider" | "aiApiKey" | "aiModel" | "aiBaseUrl" | "aiProviderProfiles"
>;

/**
 * The settings patch for moving to another provider.
 *
 * Switching providers is something people do while shopping around, so the
 * credentials of the provider being left are stashed and the incoming one's are
 * restored. Without this, trying a local model for ten minutes would cost you
 * the key you pasted before.
 */
export function switchProviderPatch(
  settings: ProfileFields,
  next: AiProvider
): ProfileFields {
  const profiles: Record<string, AiProviderProfile> = {
    ...settings.aiProviderProfiles,
    [settings.aiProvider]: {
      apiKey: settings.aiApiKey,
      model: settings.aiModel,
      baseUrl: settings.aiBaseUrl
    }
  };
  const saved = profiles[next] ?? { apiKey: "", model: "", baseUrl: "" };
  return {
    aiProviderProfiles: profiles,
    aiProvider: next,
    aiApiKey: saved.apiKey,
    aiModel: saved.model,
    aiBaseUrl: saved.baseUrl
  };
}
