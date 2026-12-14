export interface Skill {
  name: string; // used as /name in the chat
  description: string; // one line: when to use it
  instructions: string;
}

export const PROVIDERS: { name: string; baseUrl: string; keyUrl?: string }[] = [
  { name: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey" },
  { name: "OpenAI", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys" },
  { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys" },
  { name: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys" },
  { name: "OpenCode Zen", baseUrl: "https://opencode.ai/zen/v1", keyUrl: "https://opencode.ai/zen" },
  { name: "Ollama (local)", baseUrl: "http://localhost:11434/v1" },
];

export interface Settings {
  baseUrl: string;
  apiKey: string;
  keys: Record<string, string>; // remembered API key per base URL, so switching providers keeps each key
  model: string;
  fallbackModel: string; // used when the main model keeps failing (rate limits, outages)
  vision: boolean; // let the model take screenshots
  maxRetries: number; // retries per request on 429 / 5xx / network errors
  maxSteps: number;
  confirmRisky: boolean;
  extraInstructions: string;
  skills: Skill[];
}

export const DEFAULT_SETTINGS: Settings = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  apiKey: "",
  keys: {},
  model: "",
  fallbackModel: "",
  vision: true,
  maxRetries: 4,
  maxSteps: 40,
  confirmRisky: true,
  extraInstructions: "",
  skills: [],
};

export const skillSlug = (name: string) =>
  name.toLowerCase().trim().replace(/^\/+/, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");

export const findSkill = (skills: Skill[], name: string) =>
  skills.find((s) => skillSlug(s.name) === skillSlug(name));

// "/apply https://…" -> the skill's instructions plus the rest of the message. Returns null if no skill matches.
export function expandSkill(skills: Skill[], text: string): { skill: Skill; prompt: string } | null {
  const m = text.match(/^\/([\w-]+)\s*([\s\S]*)$/);
  const skill = m && findSkill(skills, m[1]);
  if (!skill) return null;
  return {
    skill,
    prompt: `Follow the skill "/${skillSlug(skill.name)}":\n<skill>\n${skill.instructions}\n</skill>\n\nUser request: ${m![2].trim() || "(none; run the skill as written)"}`,
  };
}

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
  // Gemini lists ids as "models/gemini-…"; the chat endpoint wants the bare id.
  return (json.data ?? []).map((m: { id: string }) => m.id.replace(/^models\//, "")).sort();
}
