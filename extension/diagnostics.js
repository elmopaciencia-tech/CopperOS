// Debug on demand. Keep metadata only and discard it when Chrome detaches.
import { attach, send } from "./cdp.js";

const captures = new Map();
const MAX_ENTRIES = 40;

function safeUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.origin + url.pathname : url.protocol;
  } catch {
    return "";
  }
}

function add(entries, value) {
  entries.push(value);
  if (entries.length > MAX_ENTRIES) entries.shift();
}

export async function start(tabId, chatId) {
  await attach(tabId);
  const existing = captures.get(tabId);
  if (existing && existing.chatId !== chatId) throw new Error("Another chat is capturing this tab.");
  if (existing) return read(tabId, chatId);
  const capture = { chatId, console: [], network: [] };
  captures.set(tabId, capture);
  try {
    await send(tabId, "Log.enable");
    await send(tabId, "Runtime.enable");
    return { capturing: true };
  } catch (error) {
    await stop(tabId, chatId);
    throw error;
  }
}

export function read(tabId, chatId) {
  const capture = captures.get(tabId);
  if (!capture || capture.chatId !== chatId) return { capturing: false };
  return { capturing: true, console: capture.console, network: capture.network };
}

export async function stop(tabId, chatId) {
  const result = read(tabId, chatId);
  if (!result.capturing) return result;
  captures.delete(tabId);
  await Promise.allSettled([send(tabId, "Runtime.disable"), send(tabId, "Log.disable")]);
  return { ...result, capturing: false };
}

chrome.debugger.onDetach.addListener(({ tabId }) => captures.delete(tabId));
chrome.tabs.onRemoved.addListener((tabId) => captures.delete(tabId));

chrome.debugger.onEvent.addListener(({ tabId, sessionId }, method, params) => {
  const capture = captures.get(tabId);
  if (!capture || sessionId) return;
  if (method === "Network.responseReceived") {
    const { url, status } = params.response;
    add(capture.network, { url: safeUrl(url), status, type: params.type });
  } else if (method === "Network.loadingFailed") {
    add(capture.network, { error: params.errorText, type: params.type });
  } else if (method === "Runtime.consoleAPICalled") {
    const text = params.args.map(({ value, type }) => typeof value === "string" ? value : `[${type}]`).join(" ");
    add(capture.console, { level: params.type, text: text.slice(0, 400) });
  } else if (method === "Runtime.exceptionThrown") {
    const details = params.exceptionDetails;
    add(capture.console, {
      level: "error",
      text: (details.exception?.description || details.text).slice(0, 400),
      url: safeUrl(details.url),
      line: details.lineNumber + 1,
    });
  } else if (method === "Log.entryAdded") {
    const { source, level, text, url } = params.entry;
    add(capture.console, { source, level, text: text.slice(0, 400), url: safeUrl(url) });
  }
});
