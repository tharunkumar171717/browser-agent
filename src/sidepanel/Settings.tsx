import { useState } from "react";
import { listModels, saveSettings, type Settings } from "../lib/settings";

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
      setStatus(`${list.length} models loaded`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  const save = async () => {
    await saveSettings(s);
    onSaved(s);
  };

  return (
    <div className="settings">
      <label>
        API base URL
        <input value={s.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} />
      </label>
      <label>
        OpenCode Zen API key
        <input type="password" value={s.apiKey} onChange={(e) => set("apiKey", e.target.value)} placeholder="Stored only in this browser" />
      </label>
      <label>
        Model
        <div className="row">
          <input list="models" value={s.model} onChange={(e) => set("model", e.target.value)} placeholder="e.g. a model id from Zen" />
          <button type="button" onClick={fetchModels}>Load list</button>
        </div>
        <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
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
      <p className="hint">{status}</p>
      <button className="primary" onClick={save}>Save</button>
    </div>
  );
}
