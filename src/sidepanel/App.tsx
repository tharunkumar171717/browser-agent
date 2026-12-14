import { useEffect, useMemo, useRef, useState } from "react";
import { Agent, type AgentEvent } from "../lib/agent";
import { DEFAULT_SETTINGS, expandSkill, loadSettings, skillSlug, type Settings } from "../lib/settings";
import { SettingsView } from "./Settings";

type Item = { kind: "user" | "assistant" | "done" | "error" | "status"; text: string } | { kind: "tool"; name: string; args: unknown; result: string };
type Pending = { name: string; args: Record<string, unknown>; resolve: (ok: boolean) => void };

export function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
      if (!s.apiKey) setShowSettings(true);
    });
  }, []);

  useEffect(() => {
    // Braces matter: scrollIntoView may return a Promise, which React would treat as a cleanup function.
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [items, pending]);

  const agent = useMemo(
    () =>
      new Agent(
        () => settingsRef.current,
        (e: AgentEvent) => {
          if (e.type === "assistant") setItems((p) => [...p, { kind: "assistant", text: e.text }]);
          else if (e.type === "tool") setItems((p) => [...p, { kind: "tool", name: e.name, args: e.args, result: e.result }]);
          else if (e.type === "done") setItems((p) => [...p, { kind: "done", text: e.summary }]);
          else if (e.type === "status") setItems((p) => [...p, { kind: "status", text: e.text }]);
          else setItems((p) => [...p, { kind: "error", text: e.message }]);
        },
        (name, args) => new Promise<boolean>((resolve) => setPending({ name, args, resolve })),
      ),
    [],
  );

  const send = async () => {
    const text = input.trim();
    if (!text || running) return;
    setInput("");
    let prompt = text;
    if (/^\/[\w-]+/.test(text)) {
      const hit = expandSkill(settings.skills, text);
      if (!hit) {
        setItems((p) => [...p, { kind: "error", text: `No skill "${text.split(/\s/)[0]}". Add it in settings (⚙).` }]);
        return;
      }
      prompt = hit.prompt;
    }
    setItems((p) => [...p, { kind: "user", text }]);
    setRunning(true);
    await agent.run(prompt);
    setRunning(false);
  };

  const answer = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  const newChat = () => {
    agent.stop();
    agent.reset();
    setItems([]);
  };

  const slash = input.match(/^\/([\w-]*)$/);
  const suggestions = slash ? settings.skills.filter((k) => skillSlug(k.name).startsWith(slash[1].toLowerCase())) : [];

  if (!loaded) return null;

  return (
    <div className="app">
      <header>
        <strong>Browser Agent</strong>
        <span className="model">{settings.model || "no model"}</span>
        <button onClick={newChat} title="New chat">New</button>
        <button onClick={() => setShowSettings((v) => !v)} title="Settings">⚙</button>
      </header>

      {showSettings ? (
        <SettingsView
          value={settings}
          onSaved={(s) => {
            setSettings(s);
            setShowSettings(false);
          }}
        />
      ) : (
        <>
          <main>
            {items.length === 0 && <p className="hint">Tell me what to do in your browser. I can read and operate any tab.</p>}
            {items.map((it, i) =>
              it.kind === "tool" ? (
                <details key={i} className="tool">
                  <summary>
                    {it.name} {String(JSON.stringify(it.args) ?? "").slice(0, 80)}
                  </summary>
                  <pre>{String(it.result ?? "").slice(0, 2000)}</pre>
                </details>
              ) : (
                <div key={i} className={`msg ${it.kind}`}>{String(it.text ?? "")}</div>
              ),
            )}
            {running && !pending && <div className="hint">Working…</div>}
            {pending && (
              <div className="confirm">
                <p>Run this JavaScript on the page?</p>
                <pre>{String(pending.args.code ?? JSON.stringify(pending.args)).slice(0, 1500)}</pre>
                <button className="primary" onClick={() => answer(true)}>Allow</button>
                <button onClick={() => answer(false)}>Deny</button>
              </div>
            )}
            <div ref={bottom} />
          </main>
          {suggestions.length > 0 && (
            <div className="suggest">
              {suggestions.map((k) => (
                <button key={k.name} onClick={() => setInput(`/${skillSlug(k.name)} `)} title={k.description}>
                  /{skillSlug(k.name)} <span>{k.description}</span>
                </button>
              ))}
            </div>
          )}
          <footer>
            <textarea
              rows={3}
              value={input}
              placeholder="What should I do?  (Enter to send, Shift+Enter for newline)"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            {running ? <button onClick={() => agent.stop()}>Stop</button> : <button className="primary" onClick={send}>Send</button>}
          </footer>
        </>
      )}
    </div>
  );
}
