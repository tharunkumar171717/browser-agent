#!/usr/bin/env node
// Serves files from a local folder to the browser agent extension, so the agent can
// attach them to upload fields on web pages (a Chrome extension cannot read your disk).
//
//   npm run files -- ~/agent-files        (default folder: ~/agent-files, port 7777)
//
// Optionally add files.json in that folder with a note per file to help the agent choose:
//   { "Report_Q3.pdf": "Quarterly report", "Photo.jpg": "Profile photo" }

import { createServer } from "node:http";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { homedir } from "node:os";

const arg = process.argv[2] ?? join(homedir(), "agent-files");
const dir = resolve(arg.replace(/^~(?=$|\/)/, homedir()));
const port = Number(process.env.PORT ?? 7777);
const MAX_BYTES = 25 * 1024 * 1024;
const TYPES = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".zip": "application/zip",
};
const NOTES = "files.json";
const mimeOf = (name) => TYPES[extname(name).toLowerCase()] ?? "application/octet-stream";

async function listFiles() {
  let notes = {};
  try {
    notes = JSON.parse(await readFile(join(dir, NOTES), "utf8"));
  } catch {}
  const out = [];
  for (const name of (await readdir(dir)).sort()) {
    if (name.startsWith(".") || name === NOTES) continue;
    const st = await stat(join(dir, name));
    if (st.isFile()) out.push({ name, size: st.size, type: mimeOf(name), note: notes[name] ?? "" });
  }
  return out;
}

const server = createServer(async (req, res) => {
  // Only the extension may use this. Browsers send an Origin header on cross-origin
  // requests, so web pages you visit cannot read your files from here.
  const origin = req.headers.origin;
  if (origin && !origin.startsWith("chrome-extension://")) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/list") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(await listFiles()));
      return;
    }
    if (url.pathname.startsWith("/file/")) {
      const name = basename(decodeURIComponent(url.pathname.slice(6)));
      if (name.startsWith(".") || name === NOTES) throw Object.assign(new Error("Not found"), { code: "ENOENT" });
      const path = join(dir, name);
      const st = await stat(path);
      if (!st.isFile()) throw Object.assign(new Error("Not a file"), { code: "ENOENT" });
      if (st.size > MAX_BYTES) throw new Error(`File too large (${st.size} bytes, max ${MAX_BYTES})`);
      res.writeHead(200, { "Content-Type": mimeOf(name) }).end(await readFile(path));
      return;
    }
    res.writeHead(404).end("Not found");
  } catch (e) {
    res.writeHead(e?.code === "ENOENT" ? 404 : 500).end(String(e?.message ?? e));
  }
});

server.listen(port, "127.0.0.1", async () => {
  console.log(`Serving files from ${dir} on http://127.0.0.1:${port}`);
  try {
    const list = await listFiles();
    if (!list.length) console.log("The folder is empty.");
    for (const f of list) console.log(`  - ${f.name}${f.note ? `  (${f.note})` : ""}`);
  } catch (e) {
    console.error(`Cannot read ${dir}: ${e.message}`);
  }
});
