// Every function here is serialised by chrome.scripting.executeScript and runs inside
// the target page, so each one must be fully self-contained (no imports, no closures).

export function snapshotPage(maxElements: number, maxText: number) {
  const selector =
    "a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab]," +
    "[role=menuitem],[role=checkbox],[role=switch],[role=option],[role=combobox],[onclick],[contenteditable=''],[contenteditable=true]";
  const visible = (el: Element) => {
    // File inputs are usually hidden behind a styled "Upload" button; keep them so upload_file can target them.
    if ((el as HTMLInputElement).type === "file") return true;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  document.querySelectorAll("[data-agent-id]").forEach((e) => e.removeAttribute("data-agent-id"));
  const nodes = Array.from(document.querySelectorAll(selector)).filter(visible);
  const vh = window.innerHeight;
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < vh;
  };
  const ordered = [...nodes.filter(inView), ...nodes.filter((n) => !inView(n))].slice(0, maxElements);
  const lines = ordered.map((el, i) => {
    el.setAttribute("data-agent-id", String(i));
    const tag = el.tagName.toLowerCase();
    const h = el as HTMLInputElement;
    const label = (
      el.getAttribute("aria-label") ||
      (el as HTMLElement).innerText ||
      h.placeholder ||
      el.getAttribute("title") ||
      el.getAttribute("alt") ||
      h.value ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    const bits = [tag];
    if (tag === "input") bits.push(h.type);
    if (el.getAttribute("role")) bits.push(`role=${el.getAttribute("role")}`);
    if (tag === "a") bits.push(`href=${(el as HTMLAnchorElement).href.slice(0, 100)}`);
    if ((tag === "input" || tag === "textarea" || tag === "select") && h.value && h.type !== "password")
      bits.push(`value="${h.value.slice(0, 60)}"`);
    if (h.checked) bits.push("checked");
    if (h.disabled) bits.push("disabled");
    if (!inView(el)) bits.push("offscreen");
    return `[${i}] ${bits.join(" ")} "${label}"`;
  });
  return {
    url: location.href,
    title: document.title,
    scrollY: Math.round(window.scrollY),
    scrollHeight: document.documentElement.scrollHeight,
    elements: lines,
    text: (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").slice(0, maxText),
  };
}

export function clickElement(id: number) {
  const el = document.querySelector(`[data-agent-id="${id}"]`) as HTMLElement | null;
  if (!el) return { ok: false, error: `No element [${id}]. Call get_page again.` };
  el.scrollIntoView({ block: "center", inline: "center" });
  el.focus?.();
  el.click();
  return { ok: true };
}

export function typeIntoElement(id: number, text: string, submit: boolean, clear: boolean) {
  const el = document.querySelector(`[data-agent-id="${id}"]`) as HTMLInputElement | null;
  if (!el) return { ok: false, error: `No element [${id}]. Call get_page again.` };
  el.scrollIntoView({ block: "center" });
  el.focus();
  if (el.isContentEditable) {
    if (clear) document.execCommand("selectAll");
    document.execCommand("insertText", false, text);
  } else {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    const next = clear ? text : el.value + text;
    setter ? setter.call(el, next) : (el.value = next);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (submit) {
    const opts = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true };
    el.dispatchEvent(new KeyboardEvent("keydown", opts));
    el.dispatchEvent(new KeyboardEvent("keypress", opts));
    el.dispatchEvent(new KeyboardEvent("keyup", opts));
    el.form?.requestSubmit?.();
  }
  return { ok: true };
}

export function selectOption(id: number, value: string) {
  const el = document.querySelector(`[data-agent-id="${id}"]`) as HTMLSelectElement | null;
  if (!el || el.tagName !== "SELECT") return { ok: false, error: `[${id}] is not a select.` };
  const opt = Array.from(el.options).find((o) => o.value === value || o.text.trim() === value);
  if (!opt) return { ok: false, error: `Option not found. Options: ${Array.from(el.options).map((o) => o.text.trim()).join(" | ")}` };
  el.value = opt.value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return { ok: true };
}

export function pressKeyOnPage(key: string) {
  const target = (document.activeElement as HTMLElement) || document.body;
  const opts = { key, bubbles: true, cancelable: true };
  target.dispatchEvent(new KeyboardEvent("keydown", opts));
  target.dispatchEvent(new KeyboardEvent("keyup", opts));
  return { ok: true };
}

export function scrollPage(direction: string) {
  const h = window.innerHeight * 0.85;
  if (direction === "top") window.scrollTo({ top: 0 });
  else if (direction === "bottom") window.scrollTo({ top: document.documentElement.scrollHeight });
  else window.scrollBy({ top: direction === "up" ? -h : h });
  return { ok: true, scrollY: Math.round(window.scrollY), scrollHeight: document.documentElement.scrollHeight };
}

export function readText(selector: string, maxText: number) {
  const el = selector ? document.querySelector(selector) : document.body;
  if (!el) return { ok: false, error: `No element matches ${selector}` };
  return { ok: true, text: ((el as HTMLElement).innerText ?? el.textContent ?? "").slice(0, maxText) };
}

export function runScript(code: string) {
  try {
    const result = new Function(`"use strict"; return (async () => { ${code} })();`)();
    return Promise.resolve(result).then(
      (v) => {
        let out: string;
        try {
          out = typeof v === "string" ? v : JSON.stringify(v) ?? String(v);
        } catch {
          out = String(v);
        }
        return { ok: true, result: out.slice(0, 20000) };
      },
      (e) => ({ ok: false, error: String(e) }),
    );
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export function attachFile(id: number, name: string, mime: string, base64: string) {
  const isFile = (e: Element | null): e is HTMLInputElement =>
    !!e && e.tagName === "INPUT" && (e as HTMLInputElement).type === "file";
  let el: Element | null = id >= 0 ? document.querySelector(`[data-agent-id="${id}"]`) : null;
  let input: HTMLInputElement | null = isFile(el) ? el : null;
  // The model may pass the visible "Upload" button; look for the file input next to it.
  for (let p = el; !input && p; p = p.parentElement) {
    const found = p.querySelector('input[type="file"]');
    if (isFile(found)) input = found;
  }
  if (!input) {
    const all = Array.from(document.querySelectorAll('input[type="file"]')) as HTMLInputElement[];
    if (all.length === 1) input = all[0];
    else if (!all.length) return { ok: false, error: "No file input on this page. Click the upload/attach button first, then get_page." };
    else return { ok: false, error: `${all.length} file inputs on the page; pass the id of the right one from get_page.` };
  }
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], name, { type: mime }));
  input.files = dt.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return { ok: true, attached: name, files: input.files?.length ?? 0 };
}

// Draw numbered boxes over the elements numbered by snapshotPage, for a labelled screenshot.
export function showLabels() {
  document.getElementById("__agent_labels")?.remove();
  const root = document.createElement("div");
  root.id = "__agent_labels";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
  const colors = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2"];
  document.querySelectorAll("[data-agent-id]").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const id = el.getAttribute("data-agent-id")!;
    const c = colors[Number(id) % colors.length];
    const box = document.createElement("div");
    box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;outline:2px solid ${c};`;
    const tag = document.createElement("div");
    tag.textContent = id;
    tag.style.cssText = `position:absolute;left:-2px;top:${r.top > 14 ? -14 : 0}px;background:${c};color:#fff;font:bold 11px/13px monospace;padding:0 3px;`;
    box.appendChild(tag);
    root.appendChild(box);
  });
  document.documentElement.appendChild(root);
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}

export function hideLabels() {
  document.getElementById("__agent_labels")?.remove();
  return true;
}
