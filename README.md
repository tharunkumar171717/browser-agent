# Browser Agent

A Chrome side-panel extension (React + Vite, Manifest V3) that lets an AI model operate your browser.
You type what you want; the model reads pages and clicks, types, navigates and switches tabs until it is done.
It talks to any OpenAI-compatible `chat/completions` API; pick Gemini, OpenAI, OpenRouter, Groq, OpenCode Zen, Ollama or a custom URL in settings.

## Setup

```bash
npm install
npm run build        # or: npm run dev   (rebuilds on save)
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the `dist/` folder.
2. Click the extension icon (or press Alt+A) to open the side panel.
3. In settings (⚙) choose a provider, paste its API key, click **Load list**, pick a model, then Save.

After `npm run dev` rebuilds, click the reload icon on the extension card and reopen the panel.

## Choosing a model

The extension uses `/chat/completions` with tool calling, so pick a model that supports tools.
On Gemini's free tier `gemini-2.5-flash` works well. Each provider keeps its own key, so you can switch freely.
OpenCode Zen serves some GPT models only on `/responses` and some Claude models only on `/messages`; those fail here.

## Tools the model has

`get_page`, `click`, `type`, `select_option`, `press_key`, `scroll`, `read_text`, `navigate`, `new_tab`,
`list_tabs`, `switch_tab`, `close_tab`, `run_js`, `screenshot`, `list_files`, `upload_file`, `load_skill`, `wait`, `done`.

`screenshot` captures the visible tab with every interactive element outlined and numbered (the same
numbers `get_page` uses) and sends the image to the model. It needs a vision model; turn it off in settings
otherwise. Only the latest screenshot is kept in the conversation to save tokens.

## Reliability

On HTTP 429, 5xx and network errors the agent retries with exponential backoff (honouring `Retry-After`),
up to the number of retries set in settings, then switches to the optional fallback model.

## Skills

In settings (⚙) → Skills, save named instructions.
Run one with `/name` in the chat, e.g. `/fill-form https://example.com/form`; typing `/` lists them.
The agent also sees each skill's one-line description and calls `load_skill` when a task matches.

## Uploading files

A Chrome extension cannot read files from your disk, so run the file server in a terminal:

```bash
npm run files -- ~/agent-files      # any folder; default ~/agent-files, port 7777
```

The agent calls `list_files`, picks a file and attaches it to the page's upload field with `upload_file`.
Add `files.json` in that folder to describe files: `{ "Report.pdf": "Q3 report" }`.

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
