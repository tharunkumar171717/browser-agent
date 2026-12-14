import { useState } from "react";
import { PROVIDERS, listModels, saveSettings, skillSlug, type Settings, type Skill } from "../lib/settings";

export function SettingsView({ value, onSaved }: { value: Settings; onSaved: (s: Settings) => void }) {
  const [s, setS] = useState(value);
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));

  const fetchModels = async () => {
    setStatus("Loading models…");
    try {
      const list = await listModels(s);
      setModels(list);
      // A leftover id from another provider would filter the suggestion list down to nothing.
      if (s.model && !list.includes(s.model)) set("model", "");
      setStatus(`${list.length} models loaded. Click the Model box to choose one.`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  const norm = (u: string) => u.trim().replace(/\/+$/, "");
  const provider = PROVIDERS.find((p) => norm(p.baseUrl) === norm(s.baseUrl));
  const switchProvider = (baseUrl: string) =>
    setS((p) => {
      const keys = { ...p.keys, [norm(p.baseUrl)]: p.apiKey };
      return { ...p, keys, baseUrl, apiKey: keys[norm(baseUrl)] ?? "", model: "" };
    });

  const setSkill = (i: number, patch: Partial<Skill>) =>
    setS((p) => ({ ...p, skills: p.skills.map((k, j) => (j === i ? { ...k, ...patch } : k)) }));
  const addSkill = (k: Skill) => setS((p) => ({ ...p, skills: [...p.skills, k] }));
  const removeSkill = (i: number) => setS((p) => ({ ...p, skills: p.skills.filter((_, j) => j !== i) }));

  const save = async () => {
    const skills = s.skills
      .map((k) => ({ ...k, name: skillSlug(k.name) }))
      .filter((k) => k.name && k.instructions.trim());
    const names = skills.map((k) => k.name);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) {
      setStatus(`Two skills are named "${dup}". Rename one.`);
      return;
    }
    const next = { ...s, skills, keys: { ...s.keys, [norm(s.baseUrl)]: s.apiKey } };
    await saveSettings(next);
    onSaved(next);
  };

  return (
    <div className="settings">
      <label>
        Provider
        <select value={provider?.baseUrl ?? ""} onChange={(e) => e.target.value && switchProvider(e.target.value)}>
          {PROVIDERS.map((p) => <option key={p.baseUrl} value={p.baseUrl}>{p.name}</option>)}
          <option value="">Custom (OpenAI-compatible)</option>
        </select>
      </label>
      <label>
        API base URL
        <input value={s.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} />
      </label>
      <label>
        API key {provider?.keyUrl && <a href={provider.keyUrl} target="_blank" rel="noreferrer">get a key</a>}
        <input type="password" value={s.apiKey} onChange={(e) => set("apiKey", e.target.value)} placeholder="Stored only in this browser" />
      </label>
      <label>
        Model
        <div className="row">
          <input list="models" value={s.model} onChange={(e) => set("model", e.target.value)} placeholder="e.g. gemini-2.5-flash" />
          <button type="button" onClick={fetchModels}>Load list</button>
        </div>
        <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
      </label>
      <label>
        Fallback model (optional)
        <input list="models" value={s.fallbackModel} onChange={(e) => set("fallbackModel", e.target.value)} placeholder="Used if the main model keeps failing" />
      </label>
      <label>
        Retries on rate limit / server errors
        <input type="number" min={0} max={10} value={s.maxRetries} onChange={(e) => set("maxRetries", Math.max(0, Math.min(10, Number(e.target.value) || 0)))} />
      </label>
      <label className="check">
        <input type="checkbox" checked={s.vision} onChange={(e) => set("vision", e.target.checked)} />
        Let the model take screenshots (needs a vision model)
      </label>
      <label>
        Max steps per task
        <input type="number" min={1} max={200} value={s.maxSteps} onChange={(e) => set("maxSteps", Number(e.target.value) || 40)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={s.confirmRisky} onChange={(e) => set("confirmRisky", e.target.checked)} />
        Ask before running custom JavaScript in a page
      </label>
      <label>
        Standing instructions (optional)
        <textarea rows={3} value={s.extraInstructions} onChange={(e) => set("extraInstructions", e.target.value)} />
      </label>
      <div className="skills">
        <strong>Skills</strong>
        <p className="hint">Saved instructions. Run one by typing /name in the chat, e.g. "/summarize" or "/fill-form https://…". The agent can also load a skill by itself when a task matches its description.</p>
        {s.skills.map((k, i) => (
          <div key={i} className="skill">
            <div className="row">
              <input value={k.name} onChange={(e) => setSkill(i, { name: e.target.value })} placeholder="name (e.g. summarize)" />
              <button type="button" onClick={() => removeSkill(i)} title="Delete skill">✕</button>
            </div>
            <input value={k.description} onChange={(e) => setSkill(i, { description: e.target.value })} placeholder="When to use it (one line)" />
            <textarea rows={8} value={k.instructions} onChange={(e) => setSkill(i, { instructions: e.target.value })} placeholder="Step-by-step instructions" />
          </div>
        ))}
        <div className="row">
          <button type="button" onClick={() => addSkill({ name: "", description: "", instructions: "" })}>+ New skill</button>
        </div>
      </div>
      <p className="hint">{status}</p>
      <button className="primary" onClick={save}>Save</button>
    </div>
  );
}
