import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import {
  button,
  click,
  fakeLayout,
  openPage,
  post,
  posted,
  removePage,
  scrollTo,
  select,
  settle,
  wait,
} from "./fakePage";
import { setOnEverywhere } from "./settings";
import { shadowRoot } from "./shadowHost";
import { isTrustedEvent } from "./trusted";

// The real guard unless a test replaces it.
vi.mock("./trusted", { spy: true });

const NO_COMMENTS = { comments: {}, html: "<p>It rains today.</p>" };
const ORIGIN = "https://commentarium.app";

const asker = () => button("Comment on the selected text");
const dialog = () => shadowRoot.querySelector<HTMLElement>("[role=dialog]");
const iframe = () => shadowRoot.querySelector("iframe")!;
const bubble = () => dialog()!.querySelector<HTMLElement>(".bubble")!;

let sentence: DOMRect;

beforeEach(() => {
  fakeLayout();
  sentence = new DOMRect(200, 300, 8, 20);
  vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(
    () => sentence
  );
});
afterEach(() => {
  vi.mocked(isTrustedEvent).mockReset();
  removePage();
});

async function openComposer(options: Parameters<typeof openPage>[0] = {}) {
  const page = await openPage({ ...NO_COMMENTS, ...options });
  await select("rains");
  await click(asker());
  return page;
}

/** What comes from a window that says it is the web app. */
function send(data: unknown, { origin = ORIGIN, source = iframe() } = {}) {
  const event = new MessageEvent("message", {
    data,
    origin,
    source: source.contentWindow,
  });
  act(() => void window.dispatchEvent(event));
}
const READY = { type: "commentarium.frame.ready" };

it("opens the web app's form in the bubble, and not the panel", async () => {
  const { onOpenPanel } = await openComposer();
  expect(iframe().src).toBe(
    `${ORIGIN}/comments?url=https%3A%2F%2Fexample.com%2Farticle` +
      "&surface=extension&anchors=1&compose=1"
  );
  expect(iframe()).toHaveAttribute("referrerpolicy", "strict-origin");
  expect(onOpenPanel).not.toHaveBeenCalled();
  expect(asker()).toBeUndefined();
});

describe("the quote", () => {
  const compose = () => vi.spyOn(iframe().contentWindow!, "postMessage");

  it("goes to the form when that is ready, with the keyboard focus", async () => {
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    await openComposer();
    const postMessage = compose();
    send(READY);
    expect(postMessage.mock.calls).toEqual([
      [
        {
          type: "commentarium.host.compose",
          anchor: {
            exact: "rains",
            prefix: "It ",
            suffix: " today.",
            path: "body>p:1",
          },
        },
        ORIGIN,
      ],
    ]);
    expect(shadowRoot.activeElement).toBe(iframe());
  });

  it("goes to nobody else", async () => {
    await openComposer();
    const postMessage = compose();
    send(READY); // made by a script
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    send(READY, { origin: "https://example.com" });
    const other = document.body.appendChild(document.createElement("iframe"));
    send(READY, { source: other });
    send({ type: "something else" });
    expect(postMessage).not.toHaveBeenCalled();
  });
});

describe("a draft", () => {
  it("stays until the reader closes it", async () => {
    await openComposer();
    const before = iframe();
    document.getSelection()!.removeAllRanges();
    await settle();
    await scrollTo(400);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerDown(document.body);
    fireEvent.pointerUp(document.body);
    fireEvent(window, new Event("resize"));
    await wait(1000);
    expect(iframe()).toBe(before);

    await click(button("Close"));
    expect(dialog()).toBeNull();
  });

  it("is not in the way of a selection, and nobody asks about that", async () => {
    await openComposer();
    await select("today");
    expect(asker()).toBeUndefined();
    await click(button("Close"));
    await select("rains");
    expect(asker()).toBeInTheDocument();
  });

  it("outlives a new address, and stays with the page it is about", async () => {
    const { update } = await openComposer();
    const before = iframe();
    const { src } = before;
    update({ pageUrl: "https://example.com/next" });
    await wait(1000);
    expect(iframe()).toBe(before);
    expect(iframe().src).toBe(src);
  });

  it("is kept beside a panel that opens, which takes the next quote", async () => {
    sentence = new DOMRect(500, 300, 8, 20);
    const { update, onOpenPanel } = await openComposer();
    const before = iframe();
    update({ panel: new DOMRect(600, 16, 400, 700) });
    await wait(0);
    expect(iframe()).toBe(before);
    const { left, width } = bubble().style;
    expect(parseFloat(left) + parseFloat(width)).toBeLessThanOrEqual(600);

    await select("today");
    await click(asker());
    expect(onOpenPanel).toHaveBeenCalledOnce();
    expect(iframe()).toBe(before);
  });

  it("goes when on-page comments are switched off", async () => {
    await openComposer();
    await act(() => setOnEverywhere(false));
    await wait(0);
    expect(dialog()).toBeNull();
  });
});

it("gives the page no sign that the comment was posted", async () => {
  await openComposer();
  // The stage is there before the comment is, as with the panel.
  expect(shadowRoot.querySelector(".page")).toBeInTheDocument();
  const before = iframe();
  const { style } = bubble();
  const place = style.cssText;

  await post("Every day.", "rains");
  expect(posted()).toHaveLength(1);
  expect(iframe()).toBe(before);
  expect(style.cssText).toBe(place);
});

describe("the bubble", () => {
  const boxOfBubble = () => {
    const { left, top, width, height } = bubble().style;
    const [x, y, w, h] = [left, top, width, height].map(parseFloat);
    return { left: x, top: y, right: x + w, bottom: y + h };
  };

  // The fake window is 1024 by 768.
  it.each([
    ["in the middle", 300, 300],
    ["at the right edge", 1010, 300],
    ["at the top", 300, 0],
    ["at the bottom", 300, 745],
    ["out of sight", 300, 3000],
  ])("is all in the window for a sentence %s", async (_, x, y) => {
    sentence = new DOMRect(x, y, 8, 20);
    await openComposer();
    const { left, top, right, bottom } = boxOfBubble();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(12); // and its close button
    expect(right).toBeLessThanOrEqual(1024);
    expect(bottom).toBeLessThanOrEqual(768);
  });

  it("gets smaller and moves with the window", async () => {
    await openComposer();
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(320);
    vi.stubGlobal("innerHeight", 260);
    fireEvent(window, new Event("resize"));
    const { left, top, right, bottom } = boxOfBubble();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(12);
    expect(right).toBeLessThanOrEqual(320);
    expect(bottom).toBeLessThanOrEqual(260);
    vi.unstubAllGlobals();
  });
});
