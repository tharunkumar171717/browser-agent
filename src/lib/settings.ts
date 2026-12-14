export interface Settings {
  baseUrl: string;
  apiKey: string;
  model: string;
  maxSteps: number;
  confirmRisky: boolean;
  extraInstructions: string;
}

export const DEFAULT_SETTINGS: Settings = {
  baseUrl: "https://opencode.ai/zen/v1",
  apiKey: "",
  model: "",
  maxSteps: 40,
  confirmRisky: true,
  extraInstructions: "",
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function listModels(settings: Pick<Settings, "baseUrl" | "apiKey">): Promise<string[]> {
  const res = await fetch(`${settings.baseUrl.replace(/\/$/, "")}/models`, {
    headers: settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {},
  });
  if (!res.ok) throw new Error(`Model list failed: HTTP ${res.status}`);
  const json = await res.json();
  return (json.data ?? []).map((m: { id: string }) => m.id).sort();
}
