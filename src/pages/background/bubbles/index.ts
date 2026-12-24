import { toPageUrl } from "@pages/content/components/iframe/pageUrl";
import { ALLOWED_ORIGIN, isIframeSurface } from "../auth";
import {
  type BubbleComment,
  type BubblesConfig,
  type CommentAnchor,
  type PageListResponse,
  fetchBubbles,
  fetchPageList,
  readAnchor,
} from "./api";
import { pageHash } from "./pageHash";
import { pageId } from "./pageId";

const LIST_KEY = "commentarium.bubbles.list";
const MINUTE_MS = 60_000;
const RETRY_MINUTES = 10;

interface PageList extends PageListResponse {
  fetchedAt: number;
  attemptedAt: number; // also set by a refresh that failed
}

/**
 * The answer to `commentarium.bubbles.get`. `config` is the newest one this
 * worker has: the page response's if there was one, else the list's.
 */
export type BubblesAnswer =
  | { status: "hit"; config: BubblesConfig; comments: BubbleComment[] }
  | { status: "miss" | "off"; config: BubblesConfig }
  | { status: "error"; config?: BubblesConfig };

/** What the content script receives after the user posted a quote. */
export interface PostedMessage {
  type: "commentarium.bubbles.posted";
  pageUrl: string;
  anchor: CommentAnchor;
}

// Nothing here runs on worker start-up or on a timer. The content script asks
// only where on-page comments are on, so where they are off everywhere the
// list is never downloaded, as the privacy policy promises.
chrome.runtime.onMessage.addListener(
  (rawMsg, sender, sendResponse): boolean => {
    const msg = rawMsg as { type?: unknown; url?: string } | null;
    if (sender.id !== chrome.runtime.id) return false;
    if (msg?.type !== "commentarium.bubbles.get") return false;
    void getBubbles(msg.url).then(sendResponse);
    return true;
  }
);

async function getBubbles(url: string | undefined): Promise<BubblesAnswer> {
  let config: BubblesConfig | undefined;
  try {
    const list = await getPageList();
    config = list.config;
    if (!config.enabled) return { status: "off", config };

    // Trimmed here as well, so a full address can't leave the browser whatever
    // the content script passes on.
    const pageUrl = toPageUrl(url);
    if (!(await isListed(pageUrl, list))) return { status: "miss", config };

    const page = await fetchBubbles(pageUrl);
    config = page.config;
    if (!config.enabled) return { status: "off", config };
    return { status: "hit", config, comments: page.comments };
  } catch (error) {
    if (__DEV__) console.log("bubbles: lookup failed", error);
    return { status: "error", config };
  }
}

async function isListed(pageUrl: string, list: PageList): Promise<boolean> {
  let id: string;
  try {
    id = pageId(pageUrl);
  } catch {
    return false; // no page ID, so nobody can have commented on it
  }
  return list.hashes.includes(await pageHash(id));
}

async function getPageList(): Promise<PageList> {
  const stored = await chrome.storage.local.get(LIST_KEY);
  const list = stored[LIST_KEY] as PageList | undefined;
  if (!list) return downloadPageList();

  const dueAt = Math.max(
    list.fetchedAt + list.config.listRefreshMinutes * MINUTE_MS,
    list.attemptedAt + RETRY_MINUTES * MINUTE_MS
  );
  if (Date.now() >= dueAt) void refreshPageList(list);
  return list;
}

async function refreshPageList(old: PageList): Promise<void> {
  try {
    await downloadPageList();
  } catch (error) {
    if (__DEV__) console.log("bubbles: list refresh failed", error);
    await chrome.storage.local.set({
      [LIST_KEY]: { ...old, attemptedAt: Date.now() },
    });
  }
}

// Shared, so pages opened together cause one download.
let download: Promise<PageList> | undefined;

function downloadPageList(): Promise<PageList> {
  download ??= fetchPageList()
    .then(async (response) => {
      const now = Date.now();
      const list = { ...response, fetchedAt: now, attemptedAt: now };
      await chrome.storage.local.set({ [LIST_KEY]: list });
      return list;
    })
    .finally(() => {
      download = undefined;
    });
  return download;
}

// The panel's iframe reports a posted quote here and not with postMessage,
// because the host page's scripts could read that and learn which comment
// their visitor wrote. The page the relay names is the one the iframe is
// showing, never one the message claims.
chrome.runtime.onMessageExternal.addListener((rawMsg, sender) => {
  const msg = rawMsg as { type?: unknown; anchor?: unknown } | null;
  if (sender.origin !== ALLOWED_ORIGIN) return;
  if (msg?.type !== "commentarium.bubbles.posted") return;
  if (!sender.url || !isIframeSurface(sender.url)) return;

  const pageUrl = new URL(sender.url).searchParams.get("url");
  const tabId = sender.tab?.id;
  if (!pageUrl || typeof tabId !== "number") return;

  let anchor: CommentAnchor;
  try {
    anchor = readAnchor(msg.anchor);
  } catch {
    return;
  }

  const posted: PostedMessage = {
    type: "commentarium.bubbles.posted",
    pageUrl,
    anchor,
  };
  // The tab may be gone by now, and then there is nothing left to mark.
  chrome.tabs.sendMessage(tabId, posted).catch(() => {});
});
