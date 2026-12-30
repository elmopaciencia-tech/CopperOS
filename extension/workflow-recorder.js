// Record one demonstrated tab. Only navigation and trusted button/link clicks
// become editable steps. Typed values, query strings and fragments stay out.
const KEY = "workflowRecording";
const MAX_STEPS = 60;
const DURATION_MS = 10 * 60_000;
let queue = Promise.resolve();

function serial(run) {
  const next = queue.then(run);
  queue = next.catch(() => {});
  return next;
}

function pageUrl(raw) {
  try {
    const url = new URL(raw);
    return /^https?:$/.test(url.protocol) ? url.origin + url.pathname : null;
  } catch {
    return null;
  }
}

async function current() {
  return (await chrome.storage.session.get(KEY))[KEY];
}

export async function recording() {
  return serial(async () => Boolean(await current()));
}

function watchClicks(token, expires) {
  const slot = "__copperosWorkflowRecorder";
  globalThis[slot]?.abort();
  const controller = new AbortController();
  globalThis[slot] = controller;
  setTimeout(() => controller.abort(), Math.max(0, expires - Date.now()));
  addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const element = event.composedPath().find((node) => node instanceof Element &&
      node.matches('a[href], button, [role="button"], [role="link"], [role="menuitem"], [role="tab"]') &&
      !node.isContentEditable);
    if (!element) return;
    const label = (element.getAttribute("aria-label") || element.innerText || element.title || "")
      .replace(/\s+/g, " ").trim().slice(0, 120);
    if (label) void chrome.runtime.sendMessage({ type: "workflow_click", token, label }).catch(() => {});
  }, { capture: true, signal: controller.signal });
}

async function inject(record) {
  await chrome.scripting.executeScript({
    target: { tabId: record.tabId },
    func: watchClicks,
    args: [record.token, record.expires],
  });
}

export function start(tab) {
  return serial(async () => {
    if (await current()) throw new Error("Finish the current recording first.");
    const url = pageUrl(tab?.url);
    if (!url || !tab.id) throw new Error("Open the website you want to record first.");
    const record = {
      tabId: tab.id, expires: Date.now() + DURATION_MS, token: crypto.randomUUID(),
      steps: [`Open ${url}.`], url,
    };
    await chrome.storage.session.set({ [KEY]: record });
    try {
      await inject(record);
    } catch {
      await chrome.storage.session.remove(KEY);
      throw new Error("Could not start recording on this tab.");
    }
  });
}

export function stop() {
  return serial(async () => {
    const record = await current();
    if (!record) throw new Error("There is no active recording.");
    await chrome.storage.session.remove(KEY);
    await chrome.scripting.executeScript({
      target: { tabId: record.tabId },
      func: () => globalThis.__copperosWorkflowRecorder?.abort(),
    }).catch(() => {});
    return record.steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  });
}

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!change.url && change.status !== "complete") return;
  void serial(async () => {
    const record = await current();
    if (record?.tabId !== tabId || record.expires <= Date.now()) return;
    const url = pageUrl(tab.url);
    if (!url) return;
    if (url !== record.url && record.steps.length < MAX_STEPS) {
      record.url = url;
      record.steps.push(`Continue at ${url}.`);
      await chrome.storage.session.set({ [KEY]: record });
    }
    if (change.status === "complete") await inject(record);
  }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "workflow_click" || sender.frameId !== 0 ||
      typeof message.label !== "string") return;
  void serial(async () => {
    const record = await current();
    if (!record || record.expires <= Date.now() ||
        record.tabId !== sender.tab?.id || record.token !== message.token ||
        record.steps.length >= MAX_STEPS) return;
    record.steps.push(`Click the control labeled ${JSON.stringify(message.label.slice(0, 120))}.`);
    await chrome.storage.session.set({ [KEY]: record });
  }).catch(() => {});
});
