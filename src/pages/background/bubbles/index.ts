import {
  isOnFor,
  readSettings,
} from "@pages/content/components/bubbles/settings";
import { toPageUrl } from "@pages/content/components/iframe/pageUrl";
import {
  type BubbleComment,
  type BubblesConfig,
  type PageListResponse,
  fetchBubbles,
  fetchPageList,
} from "./api";
import { pageHash } from "./pageHash";
import { pageId } from "./pageId";

const LIST_KEY = "commentarium.bubbles.list";
const MINUTE_MS = 60_000;
const RETRY_MINUTES = 10;

interface PageList extends PageListResponse {
  fetchedAt: number;
  attemptedAt: number; // also set by a download that failed
}

type FailedDownload = Pick<PageList, "attemptedAt">; // no list so far

/**
 * The answer to `commentarium.bubbles.get`. `config` is the newest one this
 * worker has: the page response's if there was one, else the list's.
 */
export type BubblesAnswer =
  | { status: "hit"; config: BubblesConfig; comments: BubbleComment[] }
  | { status: "miss" | "off"; config: BubblesConfig }
  | { status: "error"; config?: BubblesConfig };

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

    // Again, although the content script asks only while they are on: waiting
    // for the first list can take seconds, and they may be off since.
    const settings = await readSettings();
    if (!isOnFor(settings, new URL(pageUrl).hostname)) {
      return { status: "off", config };
    }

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
  const list = stored[LIST_KEY] as PageList | FailedDownload | undefined;
  const mayTry =
    Date.now() >= (list?.attemptedAt ?? 0) + RETRY_MINUTES * MINUTE_MS;

  if (!list || !("hashes" in list)) {
    if (!mayTry) throw new Error("bubbles: no page list yet");
    return downloadPageList();
  }
  const dueAt = list.fetchedAt + list.config.listRefreshMinutes * MINUTE_MS;
  if (mayTry && Date.now() >= dueAt) {
    downloadPageList(list).catch((error) => {
      if (__DEV__) console.log("bubbles: list refresh failed", error);
    });
  }
  return list;
}

// Shared, so pages opened together cause one download.
let download: Promise<PageList> | undefined;

function downloadPageList(old?: PageList): Promise<PageList> {
  download ??= fetchPageList()
    .then(
      async (response) => {
        const now = Date.now();
        const list = { ...response, fetchedAt: now, attemptedAt: now };
        await chrome.storage.local.set({ [LIST_KEY]: list });
        return list;
      },
      async (error) => {
        // Without an old list too: every page view would try again, and the
        // server would see when each of them was.
        await chrome.storage.local.set({
          [LIST_KEY]: { ...old, attemptedAt: Date.now() },
        });
        throw error;
      }
    )
    .finally(() => {
      download = undefined;
    });
  return download;
}
