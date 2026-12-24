import { vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// Interaction tests drive gestures with synthetic events, which have no active
// pointer, so jsdom's real setPointerCapture throws NotFoundError as specified.
// Stub the capture methods as no-ops.
Element.prototype.setPointerCapture = function () {};
Element.prototype.releasePointerCapture = function () {};
Element.prototype.hasPointerCapture = function () {
  return false;
};

// jsdom has no layout, so no checkVisibility. This one goes by computed style
// and, like Chrome's, reads `display: contents` as hidden and checks visibility
// and opacity only when asked to.
Element.prototype.checkVisibility = function (options = {}) {
  const { display, visibility } = getComputedStyle(this);
  if (display === "contents") return false;
  if (options.checkVisibilityCSS && visibility !== "visible") return false;
  for (let el: Element | null = this; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.display === "none") return false;
    if (options.checkOpacity && style.opacity === "0") return false;
  }
  return true;
};

// The CSS Custom Highlight API, which jsdom lacks as well.
class HighlightStub extends Set<AbstractRange> {
  constructor(...ranges: AbstractRange[]) {
    super(ranges);
  }
}
(globalThis as unknown as { Highlight: unknown }).Highlight = HighlightStub;
(CSS as unknown as { highlights: unknown }).highlights = new Map();

// Nor does it know media queries. None matches unless a test says so.
window.matchMedia = vi.fn();
const matchNothing = (media: string) =>
  ({ media, matches: false } as MediaQueryList);

// Scrolling and measuring need layout too. Everything is at the top left.
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollBy = () => {};
window.scrollBy = vi.fn();
Range.prototype.getBoundingClientRect = () => new DOMRect();
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
document.elementsFromPoint = () => [];

// Nothing changes its size without a layout, and jsdom does not say when it is
// idle.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// Everything that is observed can be seen at once.
globalThis.IntersectionObserver = class {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    const entry = { target, isVisible: true } as IntersectionObserverEntry;
    this.callback([entry], this as unknown as IntersectionObserver);
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;
window.requestIdleCallback = (callback) =>
  window.setTimeout(
    () => callback({ didTimeout: false, timeRemaining: () => 10 }),
    1,
  );
window.cancelIdleCallback = (handle) => window.clearTimeout(handle);

// Loading a font needs a browser.
globalThis.FontFace = class {
  load = async () => this;
} as unknown as typeof FontFace;
(document as unknown as { fonts: unknown }).fonts = new Set();

// chrome.runtime.sendMessage: the content script's question to the worker. A
// failed lookup shows nothing, so a test that wants comments answers it.
const failLookup = async (_msg: unknown): Promise<unknown> => ({
  status: "error",
});
const runtimeSendMessage = vi.fn(failLookup);

// chrome.runtime.onMessage
type ChromeMessageListener = (
  msg: unknown,
  sender: unknown,
  sendResponse: (response?: unknown) => void,
) => boolean | void;
const messageListeners: ChromeMessageListener[] = [];
const onMessageAddListener = vi.fn((cb: ChromeMessageListener) => {
  messageListeners.push(cb);
});
const onMessageRemoveListener = vi.fn((cb: ChromeMessageListener) => {
  const i = messageListeners.indexOf(cb);
  if (i !== -1) messageListeners.splice(i, 1);
});

// chrome.runtime.onMessageExternal (new)
type ChromeExternalListener = (
  msg: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | void;
const externalListeners: ChromeExternalListener[] = [];
const onMessageExternalAddListener = vi.fn((cb: ChromeExternalListener) => {
  externalListeners.push(cb);
});
const onMessageExternalRemoveListener = vi.fn((cb: ChromeExternalListener) => {
  const i = externalListeners.indexOf(cb);
  if (i !== -1) externalListeners.splice(i, 1);
});

// chrome.cookies.* — kept mocked even though the manifest no longer requests
// the `cookies` permission under the CHIPS contract. The mocks exist so
// auth.test.ts's `expect(chrome.cookies.set).not.toHaveBeenCalled()` regression
// guards have something to assert against; if a future change re-introduces a
// chrome.cookies.* callsite in auth.ts, those guards fail loudly. `set` resolves
// to a minimal Cookie-like object so any accidental call returns a plausible
// shape and the test that catches the call gets a useful diff.
const cookiesSet = vi.fn(async (details: chrome.cookies.SetDetails) => ({
  domain: "commentarium.app",
  name: details.name ?? "session",
  value: details.value ?? "",
  path: "/",
  secure: details.secure ?? true,
  httpOnly: details.httpOnly ?? true,
  sameSite: (details.sameSite ?? "no_restriction") as chrome.cookies.SameSiteStatus,
  storeId: "0",
  hostOnly: false,
  session: false,
  expirationDate: details.expirationDate,
  partitionKey: details.partitionKey,
}));
const cookiesRemove = vi.fn(async (_details: unknown) => undefined);
const cookiesGetAll = vi.fn(async (_details: unknown) => [] as unknown[]);
const cookiesGetPartitionKey = vi.fn(
  async (_details: { tabId: number; frameId: number }) => ({
    partitionKey: { topLevelSite: "https://example.com", hasCrossSiteAncestor: true },
  }),
);

// chrome.identity.* — launchWebAuthFlow drives the Google sign-in flow.
// The default mock echoes the inbound `state` query param into the
// redirect URL fragment so auth.ts's state check passes; tests override
// this for state-mismatch / oauth-error / cancel cases.
export const STUB_OAUTH = {
  redirectURI: "https://stub-extension-id.chromiumapp.org/",
  accessToken: "stub-google-access-token",
};
const identityLaunchWebAuthFlow = vi.fn(
  async (details: { url: string; interactive?: boolean }) => {
    const inboundState =
      new URL(details.url).searchParams.get("state") ?? "";
    return `${STUB_OAUTH.redirectURI}#access_token=${STUB_OAUTH.accessToken}&state=${inboundState}&token_type=Bearer&expires_in=3599`;
  },
);
const identityGetRedirectURL = vi.fn(
  (_path?: string) => STUB_OAUTH.redirectURI,
);
const identityClearAllCachedAuthTokens = vi.fn(async () => undefined);

// auth.ts reads VITE_GOOGLE_OAUTH_WEB_CLIENT_ID via import.meta.env at
// signInGoogleOp call time. Stub once for the whole test run.
vi.stubEnv(
  "VITE_GOOGLE_OAUTH_WEB_CLIENT_ID",
  "stub-web-client-id.apps.googleusercontent.com",
);

// chrome.storage.onChanged — fired by `set` below. Chrome tells every context of
// the extension, the one that wrote included.
type StorageChanges = Record<string, chrome.storage.StorageChange>;
type StorageListener = (changes: StorageChanges, areaName: string) => void;
const storageListeners: StorageListener[] = [];
const storageOnChangedAddListener = vi.fn((cb: StorageListener) => {
  storageListeners.push(cb);
});
const storageOnChangedRemoveListener = vi.fn((cb: StorageListener) => {
  const i = storageListeners.indexOf(cb);
  if (i !== -1) storageListeners.splice(i, 1);
});

// chrome.storage.local (new) — backed by an in-memory map so per-key writes
// behave atomically per call (matching real chrome.storage.local semantics).
const storageMap = new Map<string, unknown>();
const storageLocalSet = vi.fn(async (items: Record<string, unknown>) => {
  const changes: StorageChanges = {};
  for (const [k, v] of Object.entries(items)) {
    changes[k] = { oldValue: storageMap.get(k), newValue: v };
    storageMap.set(k, v);
  }
  for (const listener of [...storageListeners]) listener(changes, "local");
});
const storageLocalGet = vi.fn(async (keys: string | string[] | null) => {
  if (keys === null) return Object.fromEntries(storageMap.entries());
  const arr = Array.isArray(keys) ? keys : [keys];
  return Object.fromEntries(arr.filter((k) => storageMap.has(k)).map((k) => [k, storageMap.get(k)]));
});
const storageLocalRemove = vi.fn(async (keys: string | string[]) => {
  const arr = Array.isArray(keys) ? keys : [keys];
  for (const k of arr) storageMap.delete(k);
});

// chrome.runtime.onInstalled, chrome.tabs.create and chrome.windows.create — the
// welcome page.
const onInstalledAddListener = vi.fn();
const getURL = (path: string) => `chrome-extension://stub-extension-id/${path}`;
const tabsCreate = vi.fn(async (_properties: unknown) => ({}));
const windowsCreate = vi.fn(async (_data: unknown) => ({}));

// chrome.tabs.sendMessage — the worker's relays to a content script.
const tabsSendMessage = vi.fn(async (_tabId: number, _msg: unknown) => undefined);

// No test may reach the network: a test that expects a request says what it
// answers with vi.mocked(fetch).
const rejectFetch = async (input: RequestInfo | URL): Promise<Response> => {
  throw new Error(`unexpected fetch: ${input}`);
};
const fetchStub = vi.fn(rejectFetch);

(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    id: "stub-extension-id",
    getURL,
    sendMessage: runtimeSendMessage,
    onInstalled: { addListener: onInstalledAddListener },
    onMessage: { addListener: onMessageAddListener, removeListener: onMessageRemoveListener },
    onMessageExternal: { addListener: onMessageExternalAddListener, removeListener: onMessageExternalRemoveListener },
  },
  cookies: {
    set: cookiesSet,
    remove: cookiesRemove,
    getAll: cookiesGetAll,
    getPartitionKey: cookiesGetPartitionKey,
  },
  identity: {
    launchWebAuthFlow: identityLaunchWebAuthFlow,
    getRedirectURL: identityGetRedirectURL,
    clearAllCachedAuthTokens: identityClearAllCachedAuthTokens,
  },
  storage: {
    local: { set: storageLocalSet, get: storageLocalGet, remove: storageLocalRemove },
    onChanged: { addListener: storageOnChangedAddListener, removeListener: storageOnChangedRemoveListener },
  },
  tabs: { create: tabsCreate, sendMessage: tabsSendMessage },
  windows: { create: windowsCreate },
};

beforeEach(() => {
  onMessageAddListener.mockClear();
  onMessageRemoveListener.mockClear();
  messageListeners.length = 0;

  onMessageExternalAddListener.mockClear();
  onMessageExternalRemoveListener.mockClear();
  externalListeners.length = 0;

  cookiesSet.mockClear();
  cookiesRemove.mockClear();
  cookiesGetAll.mockClear();
  cookiesGetPartitionKey.mockClear();
  cookiesGetPartitionKey.mockResolvedValue({
    partitionKey: { topLevelSite: "https://example.com", hasCrossSiteAncestor: true },
  });

  identityLaunchWebAuthFlow.mockClear();
  identityLaunchWebAuthFlow.mockImplementation(async (details) => {
    const inboundState =
      new URL(details.url).searchParams.get("state") ?? "";
    return `${STUB_OAUTH.redirectURI}#access_token=${STUB_OAUTH.accessToken}&state=${inboundState}&token_type=Bearer&expires_in=3599`;
  });
  identityGetRedirectURL.mockClear();
  identityGetRedirectURL.mockReturnValue(STUB_OAUTH.redirectURI);
  identityClearAllCachedAuthTokens.mockClear();

  storageLocalSet.mockClear();
  storageLocalGet.mockClear();
  storageLocalRemove.mockClear();
  storageMap.clear();
  storageOnChangedAddListener.mockClear();
  storageOnChangedRemoveListener.mockClear();
  storageListeners.length = 0;

  onInstalledAddListener.mockClear();
  tabsCreate.mockClear();
  windowsCreate.mockClear();
  tabsSendMessage.mockClear();

  runtimeSendMessage.mockReset();
  runtimeSendMessage.mockImplementation(failLookup);

  vi.mocked(Element.prototype.scrollIntoView).mockClear();
  vi.mocked(window.scrollBy).mockClear();

  vi.mocked(window.matchMedia).mockReset();
  vi.mocked(window.matchMedia).mockImplementation(matchNothing);

  CSS.highlights.clear();

  // The Navigation API, which jsdom lacks. Tests fire `currententrychange`
  // themselves after changing the address.
  Object.assign(window, { navigation: new EventTarget() });

  // Reassigned, not only reset: some tests replace the global.
  fetchStub.mockReset();
  fetchStub.mockImplementation(rejectFetch);
  globalThis.fetch = fetchStub;
});

// --- helpers exported for test use --------------------------------

/**
 * Dispatch a synthetic onMessage event. Listeners run before this returns; the
 * promise resolves as for dispatchExternalMessage.
 */
export function dispatchChromeMessage(
  msg: unknown,
  sender: unknown = {},
): Promise<unknown> {
  return dispatch((sendResponse) =>
    [...messageListeners].map((l) => l(msg, sender, sendResponse)),
  );
}

/**
 * Dispatch a synthetic onMessageExternal event. Returns the value the handler
 * gave to sendResponse (or undefined if the handler dropped silently / never
 * called sendResponse).
 */
export function dispatchExternalMessage(
  msg: unknown,
  sender: Partial<chrome.runtime.MessageSender> = {},
): Promise<unknown> {
  const fullSender: chrome.runtime.MessageSender = {
    origin: "https://commentarium.app",
    url: "https://commentarium.app/comments?url=https%3A%2F%2Fexample.com%2F&surface=extension",
    tab: { id: 42 } as chrome.tabs.Tab,
    frameId: 0,
    ...sender,
  };
  return dispatch((sendResponse) =>
    [...externalListeners].map((l) => l(msg, fullSender, sendResponse)),
  );
}

function dispatch(
  callListeners: (
    sendResponse: (response?: unknown) => void,
  ) => (boolean | void)[],
): Promise<unknown> {
  return new Promise((resolve) => {
    const kept = callListeners(resolve).includes(true);
    // No handler returned true. Unless one already answered, treat it as a
    // silent drop.
    if (!kept) setTimeout(() => resolve(undefined), 0);
  });
}
