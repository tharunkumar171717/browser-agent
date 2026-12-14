# OpenCode Browser Agent

A Chrome side-panel extension (React + Vite, Manifest V3) that lets an AI model operate your browser.
You type what you want; the model reads pages and clicks, types, navigates and switches tabs until it is done.
It talks to any OpenAI-compatible `chat/completions` API; the default is OpenCode Zen.

## Setup

```bash
npm install
npm run build        # or: npm run dev   (rebuilds on save)
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the `dist/` folder.
2. Click the extension icon (or press Alt+A) to open the side panel.
3. In settings (⚙) paste your OpenCode Zen API key, click **Load list**, pick a model, then Save.

After `npm run dev` rebuilds, click the reload icon on the extension card and reopen the panel.

## Choosing a model

The extension uses `/chat/completions` with tool calling. Pick a Zen model that is served on that
endpoint and supports tools. Zen serves some GPT models only on `/responses` and some Claude models only
on `/messages`, so those return an error here. See https://opencode.ai/docs/zen for which model uses which endpoint.

## Tools the model has

`get_page`, `click`, `type`, `select_option`, `press_key`, `scroll`, `read_text`, `navigate`, `new_tab`,
`list_tabs`, `switch_tab`, `close_tab`, `run_js`, `wait`, `done`.

`get_page` numbers the visible interactive elements; the model acts on those numbers.
`run_js` runs arbitrary JavaScript in the page and asks for your approval first unless you switch that off.

## Layout

- `public/manifest.json`: extension manifest
- `src/background.ts`: opens the side panel on icon click
- `src/sidepanel/`: React UI (chat + settings)
- `src/lib/agent.ts`: the model ↔ tool loop
- `src/lib/tools.ts`: tool definitions and the Chrome-side executor
- `src/lib/pageScripts.ts`: functions injected into pages (must stay self-contained)

## Limits

- Pages Chrome does not allow extensions to script (`chrome://`, the Web Store, PDF viewer) cannot be read or controlled.
- Elements inside iframes and closed shadow roots are not seen.
- `run_js` can be blocked by a site's Content Security Policy.
- The API key is kept in `chrome.storage.local` on this machine.
