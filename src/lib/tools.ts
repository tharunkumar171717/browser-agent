import {
  clickElement,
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

export const toOpenAITools = () =>
  TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));

export const isRisky = (name: string) => !!TOOLS.find((t) => t.name === name)?.risky;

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

  async run(name: string, args: Record<string, any>): Promise<string> {
    try {
      switch (name) {
        case "get_page": {
          const s = await this.inPage(snapshotPage, [250, 5000]);
          return [
            `URL: ${s.url}`,
            `Title: ${s.title}`,
            `Scroll: ${s.scrollY}/${s.scrollHeight}`,
            "",
            "Interactive elements:",
            ...s.elements,
            "",
            "Page text:",
            s.text,
          ].join("\n");
        }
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
