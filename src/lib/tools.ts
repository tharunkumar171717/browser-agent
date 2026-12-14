import {
  attachFile,
  clickElement,
  hideLabels,
  showLabels,
  pressKeyOnPage,
  readText,
  runScript,
  scrollPage,
  selectOption,
  snapshotPage,
  typeIntoElement,
} from "./pageScripts";

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  risky?: boolean;
  vision?: boolean; // only offered when screenshots are enabled
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
});

export const TOOLS: ToolDef[] = [
  {
    name: "get_page",
    description:
      "Snapshot the current tab: URL, title, visible text and a numbered list of interactive elements. Element numbers are only valid until the next get_page call or page change.",
    parameters: obj({}),
  },
  {
    name: "screenshot",
    description:
      "Take a screenshot of the visible part of the current tab with every interactive element outlined and numbered (same numbers as get_page, which it also refreshes). Use it when the text snapshot is not enough: custom dropdowns, icons without labels, layout, images, charts, or to check what the page really looks like.",
    parameters: obj({}),
    vision: true,
  },
  {
    name: "click",
    description: "Click the interactive element with the given number from the latest get_page.",
    parameters: obj({ id: { type: "number" } }, ["id"]),
  },
  {
    name: "type",
    description: "Type text into an input, textarea or contenteditable element. Set submit to press Enter afterwards.",
    parameters: obj(
      {
        id: { type: "number" },
        text: { type: "string" },
        submit: { type: "boolean", description: "Press Enter after typing" },
        append: { type: "boolean", description: "Append instead of replacing existing text" },
      },
      ["id", "text"],
    ),
  },
  {
    name: "select_option",
    description: "Choose an option (by visible text or value) in a <select> element.",
    parameters: obj({ id: { type: "number" }, value: { type: "string" } }, ["id", "value"]),
  },
  {
    name: "press_key",
    description: "Press a key (e.g. Enter, Escape, Tab, ArrowDown) on the focused element.",
    parameters: obj({ key: { type: "string" } }, ["key"]),
  },
  {
    name: "scroll",
    description: "Scroll the page: up, down, top or bottom.",
    parameters: obj({ direction: { type: "string", enum: ["up", "down", "top", "bottom"] } }, ["direction"]),
  },
  {
    name: "read_text",
    description: "Read the text of the whole page or of the element matching a CSS selector.",
    parameters: obj({ selector: { type: "string", description: "Optional CSS selector" } }),
  },
  {
    name: "navigate",
    description: "Load a URL in the current tab and wait for it to finish loading.",
    parameters: obj({ url: { type: "string" } }, ["url"]),
  },
  {
    name: "new_tab",
    description: "Open a URL in a new tab and switch to it.",
    parameters: obj({ url: { type: "string" } }, ["url"]),
  },
  { name: "list_tabs", description: "List all open tabs in this window.", parameters: obj({}) },
  {
    name: "switch_tab",
    description: "Make the tab with the given id the current tab.",
    parameters: obj({ tab_id: { type: "number" } }, ["tab_id"]),
  },
  {
    name: "close_tab",
    description: "Close the tab with the given id.",
    parameters: obj({ tab_id: { type: "number" } }, ["tab_id"]),
  },
  {
    name: "run_js",
    description:
      "Run JavaScript in the current page (async function body; use return to send a value back). Use for things the other tools cannot do, such as reading data or calling page APIs. May be blocked by a page's CSP.",
    parameters: obj({ code: { type: "string" } }, ["code"]),
    risky: true,
  },
  {
    name: "list_files",
    description:
      "List the files the user has made available for upload (name, size, type and an optional note). Call this before upload_file.",
    parameters: obj({}),
  },
  {
    name: "upload_file",
    description:
      "Attach one of the user's files to a file input on the page, without opening a file picker. id is the file input (or the Upload/Attach button next to it) from get_page; omit it if the page has a single file input.",
    parameters: obj({ file: { type: "string", description: "Exact file name from list_files" }, id: { type: "number" } }, ["file"]),
  },
  {
    name: "load_skill",
    description:
      "Load the full instructions of one of the user's saved skills (listed in the system prompt). Use it when the task matches a skill's description, then follow those instructions.",
    parameters: obj({ name: { type: "string" } }, ["name"]),
  },
  {
    name: "wait",
    description: "Wait a number of seconds (max 15) for the page to update.",
    parameters: obj({ seconds: { type: "number" } }, ["seconds"]),
  },
  {
    name: "done",
    description: "Finish the task. Call this once the task is complete, or if it cannot be completed, with a summary for the user.",
    parameters: obj({ summary: { type: "string" } }, ["summary"]),
  },
];

export const toOpenAITools = (vision: boolean) =>
  TOOLS.filter((t) => vision || !t.vision).map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));

export const isRisky = (name: string) => !!TOOLS.find((t) => t.name === name)?.risky;

export const FILE_SERVER = "http://127.0.0.1:7777";
const FILE_HINT = `File server not reachable at ${FILE_SERVER}. Ask the user to run: npm run files -- ~/path/to/folder`;

async function fetchFile(path: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${FILE_SERVER}${path}`);
  } catch {
    throw new Error(FILE_HINT);
  }
  if (!res.ok) throw new Error(`File server: HTTP ${res.status} ${await res.text()}`);
  return res;
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export class BrowserSession {
  tabId: number | null = null;

  async init() {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    this.tabId = tab?.id ?? null;
    return tab;
  }

  private requireTab(): number {
    if (this.tabId == null) throw new Error("No active tab");
    return this.tabId;
  }

  private async inPage<A extends unknown[], R>(func: (...args: A) => R, args: A): Promise<Awaited<R>> {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: this.requireTab() }, func, args });
    return res.result as Awaited<R>;
  }

  private waitForLoad(tabId: number, timeoutMs = 20000): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(done, timeoutMs);
      function done() {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
      function listener(id: number, info: { status?: string }) {
        if (id === tabId && info.status === "complete") setTimeout(done, 500);
      }
      chrome.tabs.onUpdated.addListener(listener);
    });
  }

  async tabLine() {
    if (this.tabId == null) return "No tab";
    const tab = await chrome.tabs.get(this.tabId);
    return `${tab.title ?? ""} (${tab.url ?? ""})`;
  }

  private async snapshotText(maxText: number) {
    const s = await this.inPage(snapshotPage, [250, maxText]);
    return [
      `URL: ${s.url}`,
      `Title: ${s.title}`,
      `Scroll: ${s.scrollY}/${s.scrollHeight}`,
      "",
      "Interactive elements:",
      ...s.elements,
      ...(maxText ? ["", "Page text:", s.text] : []),
    ].join("\n");
  }

  /** Labelled screenshot of the current tab as a JPEG data URL, plus the element list it labels. */
  async screenshot(): Promise<{ text: string; image?: string }> {
    try {
      const tabId = this.requireTab();
      const tab = await chrome.tabs.get(tabId);
      // captureVisibleTab only sees the active tab of a window.
      if (!tab.active) {
        await chrome.tabs.update(tabId, { active: true });
        await new Promise((r) => setTimeout(r, 300));
      }
      const text = await this.snapshotText(0);
      await this.inPage(showLabels, []);
      let image: string;
      try {
        image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 });
      } finally {
        await this.inPage(hideLabels, []).catch(() => {});
      }
      return { text: `${text}\n\n(The labelled screenshot follows in the next message.)`, image };
    } catch (e) {
      return { text: `Error: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  async run(name: string, args: Record<string, any>): Promise<string> {
    try {
      switch (name) {
        case "get_page":
          return await this.snapshotText(5000);
        case "click":
          return JSON.stringify(await this.inPage(clickElement, [Number(args.id)]));
        case "type":
          return JSON.stringify(
            await this.inPage(typeIntoElement, [Number(args.id), String(args.text), !!args.submit, !args.append]),
          );
        case "select_option":
          return JSON.stringify(await this.inPage(selectOption, [Number(args.id), String(args.value)]));
        case "press_key":
          return JSON.stringify(await this.inPage(pressKeyOnPage, [String(args.key)]));
        case "scroll":
          return JSON.stringify(await this.inPage(scrollPage, [String(args.direction)]));
        case "read_text":
          return JSON.stringify(await this.inPage(readText, [String(args.selector ?? ""), 15000]));
        case "navigate": {
          const id = this.requireTab();
          const loaded = this.waitForLoad(id);
          await chrome.tabs.update(id, { url: String(args.url) });
          await loaded;
          return `Navigated. Now at ${await this.tabLine()}`;
        }
        case "new_tab": {
          const tab = await chrome.tabs.create({ url: String(args.url) });
          this.tabId = tab.id!;
          await this.waitForLoad(tab.id!);
          return `Opened tab ${tab.id}. Now at ${await this.tabLine()}`;
        }
        case "list_tabs": {
          const tabs = await chrome.tabs.query({ currentWindow: true });
          return tabs.map((t) => `${t.id}${t.id === this.tabId ? " (current)" : ""}: ${t.title} — ${t.url}`).join("\n");
        }
        case "switch_tab": {
          await chrome.tabs.update(Number(args.tab_id), { active: true });
          this.tabId = Number(args.tab_id);
          return `Switched. Now at ${await this.tabLine()}`;
        }
        case "close_tab": {
          await chrome.tabs.remove(Number(args.tab_id));
          if (this.tabId === Number(args.tab_id)) await this.init();
          return `Closed. Current tab: ${await this.tabLine()}`;
        }
        case "run_js":
          return JSON.stringify(await this.inPage(runScript, [String(args.code)]));
        case "list_files": {
          const list: { name: string; size: number; type: string; note: string }[] = await (await fetchFile("/list")).json();
          if (!list.length) return "The user's file folder is empty.";
          return list.map((f) => `${f.name} (${f.type}, ${Math.round(f.size / 1024)} KB)${f.note ? ` — ${f.note}` : ""}`).join("\n");
        }
        case "upload_file": {
          const file = String(args.file);
          const res = await fetchFile(`/file/${encodeURIComponent(file)}`);
          const mime = res.headers.get("Content-Type") ?? "application/octet-stream";
          const b64 = await toBase64(await res.blob());
          const id = args.id == null ? -1 : Number(args.id);
          return JSON.stringify(await this.inPage(attachFile, [id, file, mime, b64]));
        }
        case "wait":
          await new Promise((r) => setTimeout(r, Math.min(Number(args.seconds) || 1, 15) * 1000));
          return "Waited.";
        default:
          return `Unknown tool ${name}`;
      }
    } catch (e) {
      return `Error: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
}
