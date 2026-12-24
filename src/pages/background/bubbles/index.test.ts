import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dispatchChromeMessage,
  dispatchExternalMessage,
} from "../../../../test-utils/vitest.setup";
import type { BubblesConfig } from "./api";
import { pageHash } from "./pageHash";

vi.mock("../firebase", () => ({ auth: {} }));

const LIST_URL = "https://commentarium.app/api/bubbles/pages";
const LIST_KEY = "commentarium.bubbles.list";
const MINUTE = 60_000;
const START = Date.parse("2026-01-01T00:00:00Z");

// Everything in it that toPageUrl drops would be private.
const LISTED =
  "https://user:pass@www.listed.example/article?token=secret&id=7#section";
const LISTED_REQUEST =
  "https://commentarium.app/api/bubbles?url=" +
  encodeURIComponent("https://www.listed.example/article?id=7");
const LISTED_HASH = await pageHash("listed.example%2Farticle?id=7");
const UNLISTED = "https://unlisted.example/private?id=8";

const CONFIG: BubblesConfig = {
  enabled: true,
  selectionEnabled: true,
  openCount: 2,
  cornerCount: 5,
  listRefreshMinutes: 360,
  quoteMaxLength: 300,
};
const OFF = { ...CONFIG, enabled: false };
const LIST = { config: CONFIG, hashes: [LISTED_HASH] };

const ANCHOR = {
  exact: "a sentence",
  prefix: "before ",
  suffix: " after",
  path: "body>p:1",
};
const COMMENTS = [
  { id: "c1", text: "On a sentence", anchor: ANCHOR },
  { id: "c2", text: "On the page", anchor: null },
];
const PAGE = { config: CONFIG, comments: COMMENTS };

/** Answers the two endpoints. An Error stands for a fetch that rejects. */
function serve({ list = LIST as unknown, page = PAGE as unknown } = {}) {
  vi.mocked(fetch).mockImplementation(async (url) => {
    const body = url === LIST_URL ? list : page;
    if (body instanceof Error) throw body;
    return body instanceof Response ? body : Response.json(body);
  });
}

const requests = () => vi.mocked(fetch).mock.calls.map(([url]) => url);

const storedList = async () =>
  (await chrome.storage.local.get(LIST_KEY))[LIST_KEY];

const ask = (url: string, sender: unknown = { id: chrome.runtime.id }) =>
  dispatchChromeMessage({ type: "commentarium.bubbles.get", url }, sender);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.resetModules();
  await import(".");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("what is sent", () => {
  it("sends nothing until a page asks, however old the list is", async () => {
    vi.useFakeTimers({ now: START });
    await chrome.storage.local.set({
      [LIST_KEY]: { ...LIST, fetchedAt: 0, attemptedAt: 0 },
    });
    vi.resetModules();
    await import(".");

    await vi.advanceTimersByTimeAsync(48 * 60 * MINUTE);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("downloads only the list for a page that is not on it", async () => {
    serve();

    expect(await ask(UNLISTED)).toEqual({ status: "miss", config: CONFIG });
    expect(requests()).toEqual([LIST_URL]);
  });

  it("asks once about a listed page, by its trimmed address", async () => {
    serve();

    expect(await ask(LISTED)).toEqual({
      status: "hit",
      config: CONFIG,
      comments: COMMENTS,
    });
    expect(requests()).toEqual([LIST_URL, LISTED_REQUEST]);
  });

  it("sends no cookies, headers or body with either request", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    serve();
    await ask(LISTED);

    const inits = vi.mocked(fetch).mock.calls.map(([, init]) => init);
    expect(inits).toHaveLength(2);
    for (const init of inits) {
      expect(init).toEqual({
        credentials: "omit",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      });
    }
    expect(timeout.mock.calls).toEqual([[10_000], [10_000]]);
  });

  it("answers miss for an address that names no page", async () => {
    serve();

    // Not valid percent-encoding, which the web app rejects too.
    expect(await ask("https://listed.example/%E0%A4%A")).toMatchObject({
      status: "miss",
    });
    expect(await ask("not a url")).toMatchObject({ status: "miss" });
    expect(requests()).toEqual([LIST_URL]);
  });

  it("ignores another sender and other messages", async () => {
    serve();

    expect(await ask(LISTED, { id: "another-extension" })).toBeUndefined();
    expect(await ask(LISTED, {})).toBeUndefined();
    expect(
      await dispatchChromeMessage(
        { type: "toggle", url: LISTED },
        { id: chrome.runtime.id }
      )
    ).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("kill switch", () => {
  it("asks about no page while the list's config is off", async () => {
    serve({ list: { config: OFF, hashes: [LISTED_HASH] } });

    expect(await ask(LISTED)).toEqual({ status: "off", config: OFF });
    expect(requests()).toEqual([LIST_URL]);
  });

  it("shows nothing when the page's config is off", async () => {
    serve({ page: { config: OFF, comments: COMMENTS } });

    expect(await ask(LISTED)).toEqual({ status: "off", config: OFF });
  });
});

describe("page list", () => {
  it("is downloaded once for pages opened together, then reused", async () => {
    serve();

    await Promise.all([ask(UNLISTED), ask(UNLISTED)]);
    vi.setSystemTime(START + 359 * MINUTE);
    await ask(UNLISTED);

    expect(requests()).toEqual([LIST_URL]);
    expect(await storedList()).toEqual({
      ...LIST,
      fetchedAt: START,
      attemptedAt: START,
    });
  });

  it("is used as it is while a refresh runs, then replaced", async () => {
    serve();
    await ask(UNLISTED);

    vi.setSystemTime(START + 360 * MINUTE);
    const newList = { config: { ...CONFIG, openCount: 4 }, hashes: [] };
    serve({ list: newList });
    expect(await ask(LISTED)).toMatchObject({ status: "hit" });

    await vi.waitFor(async () =>
      expect(await storedList()).toMatchObject(newList)
    );
    expect(await ask(LISTED)).toEqual({
      status: "miss",
      config: newList.config,
    });
  });

  it("stays in use when the refresh fails, which is tried again after 10 minutes", async () => {
    serve();
    await ask(UNLISTED);
    const listRequests = () => requests().filter((url) => url === LIST_URL);

    const failedAt = START + 360 * MINUTE;
    vi.setSystemTime(failedAt);
    serve({ list: new TypeError("Failed to fetch") });
    expect(await ask(LISTED)).toMatchObject({ status: "hit" });
    await vi.waitFor(async () =>
      expect(await storedList()).toEqual({
        ...LIST,
        fetchedAt: START,
        attemptedAt: failedAt,
      })
    );

    vi.setSystemTime(failedAt + 9 * MINUTE);
    expect(await ask(LISTED)).toMatchObject({ status: "hit" });
    expect(listRequests()).toHaveLength(2);

    vi.setSystemTime(failedAt + 10 * MINUTE);
    expect(await ask(LISTED)).toMatchObject({ status: "hit" });
    expect(listRequests()).toHaveLength(3);
  });

  it("answers error, and asks about no page, without any list", async () => {
    serve({ list: new TypeError("Failed to fetch") });

    expect(await ask(LISTED)).toEqual({ status: "error" });
    expect(requests()).toEqual([LIST_URL]);
    expect(await storedList()).toBeUndefined();
  });
});

describe("responses", () => {
  it("answers with the page's config, which is newer than the list's", async () => {
    const newer = { ...CONFIG, openCount: 5 };
    serve({ page: { config: newer, comments: [] } });

    expect(await ask(LISTED)).toEqual({
      status: "hit",
      config: newer,
      comments: [],
    });
  });

  it("clamps the config", async () => {
    const answerFor = async (value: number) => {
      const config = {
        ...CONFIG,
        openCount: value,
        cornerCount: value,
        listRefreshMinutes: value,
        quoteMaxLength: value,
      };
      serve({ page: { config, comments: [] } });
      return ask(LISTED);
    };

    expect(await answerFor(-1)).toMatchObject({
      config: {
        openCount: 0,
        cornerCount: 0,
        listRefreshMinutes: 60,
        quoteMaxLength: 0,
      },
    });
    expect(await answerFor(1e6)).toMatchObject({
      config: {
        openCount: 5,
        cornerCount: 10,
        listRefreshMinutes: 1440,
        quoteMaxLength: 300,
      },
    });
  });

  const withComment = (comment: object) => ({
    config: CONFIG,
    comments: [COMMENTS[0], { ...COMMENTS[1], ...comment }],
  });
  const failures: [string, unknown][] = [
    // How a 400 or 500 arrives: those have no CORS header.
    ["a rejected fetch", new TypeError("Failed to fetch")],
    ["an error status", Response.json(PAGE, { status: 404 })],
    ["a body that is not JSON", new Response("<html>")],
    ["no config", { comments: COMMENTS }],
    ["a wrong config value", { ...PAGE, config: { ...CONFIG, enabled: "no" } }],
    ["no comments", { config: CONFIG }],
    ["101 comments", { ...PAGE, comments: Array(101).fill(COMMENTS[1]) }],
    ["a text of 281 characters", withComment({ text: "x".repeat(281) })],
    ["a comment without an ID", withComment({ id: undefined })],
    [
      "a quote that is too long",
      withComment({
        anchor: { ...ANCHOR, exact: "x".repeat(301) },
      }),
    ],
    [
      "a quote with a field missing",
      withComment({
        anchor: { ...ANCHOR, path: undefined },
      }),
    ],
  ];

  it.each(failures)(
    "answers error for %s, without retrying",
    async (_, page) => {
      serve({ page });

      expect(await ask(LISTED)).toEqual({ status: "error", config: CONFIG });
      expect(requests()).toEqual([LIST_URL, LISTED_REQUEST]);
    }
  );

  it("does not store a bad list", async () => {
    serve({ list: { config: CONFIG, hashes: [LISTED_HASH, 5] } });

    expect(await ask(LISTED)).toEqual({ status: "error" });
    expect(await storedList()).toBeUndefined();
  });
});

describe("posted relay", () => {
  // The iframe surface showing https://example.com/ in tab 42, as the setup's
  // default sender.
  const post = (
    sender: Partial<chrome.runtime.MessageSender> = {},
    message: object = { anchor: ANCHOR }
  ) =>
    dispatchExternalMessage(
      { type: "commentarium.bubbles.posted", ...message },
      sender
    );

  it("goes to the sender's tab, with the page from the sender's URL", async () => {
    serve();
    await ask(UNLISTED);
    const before = await storedList();

    await post(
      {},
      {
        anchor: { ...ANCHOR, author: "me" },
        pageUrl: "https://forged.example/",
        tabId: 1,
      }
    );

    expect(vi.mocked(chrome.tabs.sendMessage).mock.calls).toEqual([
      [
        42,
        {
          type: "commentarium.bubbles.posted",
          pageUrl: "https://example.com/",
          anchor: ANCHOR,
        },
      ],
    ]);
    expect(await storedList()).toEqual(before);
    expect(requests()).toEqual([LIST_URL]);
  });

  const badSenders: [string, Partial<chrome.runtime.MessageSender>][] = [
    ["another origin", { origin: "https://evil.example" }],
    [
      "the web site",
      { url: "https://commentarium.app/comments?url=https://a.example/" },
    ],
    [
      "another page",
      {
        url: "https://commentarium.app/feed?surface=extension&url=https://a.example/",
      },
    ],
    [
      "another site's URL",
      {
        url: "https://evil.example/comments?surface=extension&url=https://a.example/",
      },
    ],
    [
      "an iframe without a page",
      { url: "https://commentarium.app/comments?surface=extension" },
    ],
    ["no URL", { url: undefined }],
    ["no tab", { tab: undefined }],
  ];

  it.each(badSenders)("is refused from %s", async (_, sender) => {
    expect(await post(sender)).toBeUndefined();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["no quote", {}],
    ["null", { anchor: null }],
    ["an empty quote", { anchor: { ...ANCHOR, exact: " " } }],
    [
      "a quote that is too long",
      { anchor: { ...ANCHOR, exact: "x".repeat(301) } },
    ],
    [
      "nearby text that is too long",
      { anchor: { ...ANCHOR, prefix: "x".repeat(33) } },
    ],
    [
      "a path that is too long",
      { anchor: { ...ANCHOR, path: "x".repeat(513) } },
    ],
  ])("is refused with %s", async (_, message) => {
    expect(await post({}, message)).toBeUndefined();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it("ignores a tab that is gone", async () => {
    vi.mocked(chrome.tabs.sendMessage).mockRejectedValueOnce(
      new Error("Receiving end does not exist")
    );

    // An unhandled rejection would fail the run.
    await post();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledOnce();
  });
});
