import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { createRef } from "react";
import { createPortal } from "react-dom";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { BubblesAnswer } from "@pages/background/bubbles";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import { buildTextIndex } from "./anchor";
import BubbleLayer, { type FocusAnchor } from "./layer";
import { shadowRoot } from "./shadowHost";
import type { StageProps } from "./stage";
import type { AddPosted } from "./usePageBubbles";

// Real, but countable.
vi.mock("./anchor", { spy: true });

// The creatures (stage.test.tsx), which this only has to load in time.
const loadStage = vi.hoisted(() => vi.fn());
const onCrowds = vi.hoisted(() => vi.fn()); // what they do after a pass
vi.mock("./stage", async () => {
  loadStage();
  const { useEffect } = await import("react");
  return {
    default: ({ crowds }: StageProps) => {
      useEffect(() => void onCrowds(), [crowds]);
      return null;
    },
  };
});

const PAGE = "https://example.com/article";
const OTHER_PAGE = "https://example.com/other";

const CONFIG = {
  enabled: true,
  selectionEnabled: true,
  openCount: 2,
  cornerCount: 5,
  listRefreshMinutes: 360,
  quoteMaxLength: 300,
};

const quote = (exact: string): CommentAnchor => ({
  exact,
  prefix: "",
  suffix: "",
  path: "",
});

/** A page with one comment per quote, and one on the page as a whole. */
const hit = (...quotes: string[]): BubblesAnswer => ({
  status: "hit",
  config: CONFIG,
  comments: [
    { id: "whole-page", text: "On the page", anchor: null },
    ...quotes.map((exact) => ({
      id: exact,
      text: `On ${exact}`,
      anchor: quote(exact),
    })),
  ],
});

const sendMessage = chrome.runtime.sendMessage as unknown as Mock<
  (msg: { type: string; url: string }) => Promise<BubblesAnswer>
>;

const focusRef = createRef<FocusAnchor>();
const postedRef = createRef<AddPosted>();

const layer = (props: Partial<Parameters<typeof BubbleLayer>[0]>) => (
  <BubbleLayer
    pageUrl={PAGE}
    on
    quiet={false}
    introduced
    selectionOff={false}
    onOpenPanel={() => {}}
    focusRef={focusRef}
    postedRef={postedRef}
    {...props}
  />
);

async function mountLayer(
  props: Partial<Parameters<typeof BubbleLayer>[0]> = {}
) {
  const view = render(layer(props));
  await wait(0);
  return async (next: typeof props) => {
    view.rerender(layer(next));
    await wait(0);
  };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const marked = (name = "commentarium-quote") =>
  [...(CSS.highlights.get(name) ?? [])].map(String);

const connect = vi.spyOn(MutationObserver.prototype, "observe");
const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
const consoleError = vi.spyOn(console, "error");

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML =
    "<p>It rains today.</p><p>The sun shines.</p><aside>0</aside>";
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  // React reports hook-order mistakes and the like only here.
  expect(consoleError).not.toHaveBeenCalled();
  vi.clearAllMocks();
});

describe("loading", () => {
  it("asks for nothing while switched off", async () => {
    await mountLayer({ on: false });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("shows nothing on a page without comments", async () => {
    sendMessage.mockResolvedValue({ status: "miss", config: CONFIG });
    await mountLayer();
    await wait(5000);
    expect(CSS.highlights.size).toBe(0);
    expect(shadowRoot.childNodes).toHaveLength(0);
  });

  // In this order, for a module is loaded once.
  it("loads the creatures only for a page with comments", async () => {
    sendMessage.mockResolvedValueOnce({ status: "miss", config: CONFIG });
    const update = await mountLayer();
    await wait(5000);
    expect(loadStage).not.toHaveBeenCalled();

    sendMessage.mockResolvedValueOnce(hit());
    await update({ pageUrl: OTHER_PAGE });
    await act(() => vi.dynamicImportSettled());
    expect(loadStage).toHaveBeenCalledOnce();
  });

  it("marks the quoted sentences that are on the page", async () => {
    sendMessage.mockResolvedValue(hit("It rains", "gone", "sun shines"));
    await mountLayer();
    await wait(1000);
    expect(marked()).toEqual(["It rains", "sun shines"]);
  });

  it("ignores an answer for the previous page", async () => {
    let answerFirst!: (answer: BubblesAnswer) => void;
    sendMessage
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce({ status: "miss", config: CONFIG });
    const update = await mountLayer();
    await update({ pageUrl: OTHER_PAGE });
    answerFirst(hit("It rains"));
    await wait(5000);
    expect(marked()).toEqual([]);
  });

  it("clears the marks when switched off and loads again when on", async () => {
    sendMessage.mockResolvedValue(hit("It rains"));
    const update = await mountLayer();
    await wait(1000);
    expect(marked()).toEqual(["It rains"]);

    await update({ on: false });
    expect(marked()).toEqual([]);
    await wait(5000);
    expect(marked()).toEqual([]);

    await update({ on: true });
    await wait(1000);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(marked()).toEqual(["It rains"]);
  });

  it("loads the new page after a navigation", async () => {
    sendMessage
      .mockResolvedValueOnce(hit("It rains"))
      .mockResolvedValueOnce(hit("sun shines"));
    const update = await mountLayer();
    await wait(1000);
    await update({ pageUrl: OTHER_PAGE });
    expect(marked()).toEqual([]);

    await wait(1000);
    expect(sendMessage.mock.calls.map(([{ url }]) => url)).toEqual([
      PAGE,
      OTHER_PAGE,
    ]);
    expect(marked()).toEqual(["sun shines"]);
  });
});

describe("watching", () => {
  const clock = () => document.querySelector("aside")!.firstChild as Text;

  it("does not watch a page without comments", async () => {
    sendMessage.mockResolvedValue({ status: "miss", config: CONFIG });
    await mountLayer();
    await wait(5000);
    expect(connect).not.toHaveBeenCalled();
  });

  it("does not read the text of a page without quotes", async () => {
    sendMessage.mockResolvedValue(hit());
    await mountLayer();
    document.body.append("New text");
    window.dispatchEvent(new Event("resize"));
    await wait(5000);
    expect(buildTextIndex).not.toHaveBeenCalled();
  });

  it("marks a sentence that arrives later on a page that never rests", async () => {
    sendMessage.mockResolvedValue(hit("It rains", "arrives late"));
    await mountLayer();
    await wait(1000);
    expect(marked()).toEqual(["It rains"]);

    const late = document.createElement("p");
    late.textContent = "This arrives late.";
    document.body.append(late);
    for (let i = 1; i <= 4; i++) {
      clock().data = String(i);
      await wait(500);
    }
    expect(marked()).toEqual(["It rains", "arrives late"]);
    // One for the first marks, then at most one a second.
    expect(vi.mocked(buildTextIndex).mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("leaves a page alone for 20 times as long as the last pass took", async () => {
    sendMessage.mockResolvedValue(hit("It rains"));
    vi.mocked(buildTextIndex).mockImplementationOnce(() => {
      vi.advanceTimersByTime(300);
      return { text: "", runs: [] };
    });
    await mountLayer();
    await wait(1000);
    expect(buildTextIndex).toHaveBeenCalledTimes(1);

    clock().data = "1";
    await wait(5900);
    expect(buildTextIndex).toHaveBeenCalledTimes(1);
    await wait(100);
    expect(buildTextIndex).toHaveBeenCalledTimes(2);
    expect(marked()).toEqual(["It rains"]);

    onCrowds.mockImplementationOnce(() => vi.advanceTimersByTime(100));
    clock().data = "2";
    await wait(1000);
    expect(buildTextIndex).toHaveBeenCalledTimes(3);
    clock().data = "3"; // the creatures took their time as well
    await wait(1900);
    expect(buildTextIndex).toHaveBeenCalledTimes(3);
    await wait(100);
    expect(buildTextIndex).toHaveBeenCalledTimes(4);
  });

  it("follows edits, class changes and resizes", async () => {
    sendMessage.mockResolvedValue(hit("It rains", "sun shines"));
    await mountLayer();
    await wait(1000);
    const [rain, sun] = document.querySelectorAll("p");

    (rain.firstChild as Text).data = "It snows today.";
    await wait(1000);
    expect(marked()).toEqual(["sun shines"]);

    sun.style.display = "none";
    await wait(1000);
    expect(marked()).toEqual([]);

    vi.mocked(buildTextIndex).mockClear();
    window.dispatchEvent(new Event("resize"));
    await wait(1000);
    expect(buildTextIndex).toHaveBeenCalledTimes(1);
  });

  it("ignores what the extension itself changes", async () => {
    const panelRoot = document.createElement("div");
    panelRoot.id = "commentarium-content-view-root";
    panelRoot.innerHTML = "<div>Loading</div>";
    document.documentElement.append(panelRoot);
    sendMessage.mockResolvedValue(hit("It rains"));
    await mountLayer();
    await wait(1000);
    vi.mocked(buildTextIndex).mockClear();

    const panel = panelRoot.firstElementChild as HTMLElement;
    panel.style.transform = "translate(1px, 1px)";
    (panel.firstChild as Text).data = "Loaded";
    panel.append(document.createElement("iframe"));
    (shadowRoot.host as HTMLElement).dataset.dark = "";
    await wait(5000);
    expect(buildTextIndex).not.toHaveBeenCalled();
    panelRoot.remove();
  });

  it("stops watching and cancels the pass when the last quote goes", async () => {
    sendMessage.mockResolvedValue(hit("It rains"));
    const update = await mountLayer();
    expect(connect).toHaveBeenCalledTimes(1);

    await update({ on: false });
    expect(disconnect).toHaveBeenCalled();
    document.body.append("New text");
    window.dispatchEvent(new Event("resize"));
    await wait(5000);
    expect(buildTextIndex).not.toHaveBeenCalled();
  });
});

describe("focusAnchor", () => {
  const rangeBox = vi.spyOn(Range.prototype, "getBoundingClientRect");

  it("scrolls to the sentence and flashes it, switched off as well", async () => {
    rangeBox.mockReturnValue(new DOMRect(0, 3000, 100, 20));
    await mountLayer({ on: false });

    expect(focusRef.current!(quote("sun shines"))).toBe(true);
    expect(marked("commentarium-quote-focus")).toEqual(["sun shines"]);
    const { scrollIntoView } = Element.prototype;
    expect(vi.mocked(scrollIntoView).mock.contexts).toEqual([
      document.querySelectorAll("p")[1],
    ]);
    expect(window.scrollBy).toHaveBeenCalledWith({
      behavior: "instant",
      top: 3010 - window.innerHeight / 2,
    });

    // Asked again, it stays for two seconds from then.
    await wait(1500);
    expect(focusRef.current!(quote("It rains"))).toBe(true);
    await wait(1500);
    expect(marked("commentarium-quote-focus")).toEqual(["It rains"]);
    await wait(500);
    expect(marked("commentarium-quote-focus")).toEqual([]);
  });

  it("also centers it in a part of the page that scrolls by itself", async () => {
    document.body.innerHTML =
      "<main><pre>A long log. The sentence.</pre></main>";
    const main = document.querySelector("main")!;
    main.getBoundingClientRect = () => new DOMRect(0, 100, 500, 400);
    let top = 5000;
    main.scrollBy = (options?: number | ScrollToOptions) => {
      top -= (options as ScrollToOptions).top!;
    };
    rangeBox.mockImplementation(() => new DOMRect(0, top, 100, 20));
    await mountLayer();

    expect(focusRef.current!(quote("The sentence"))).toBe(true);
    expect(top + 10).toBe(100 + 400 / 2);
    expect(window.scrollBy).toHaveBeenCalledWith({
      behavior: "instant",
      top: 300 - window.innerHeight / 2,
    });
  });

  it("says so when the sentence is not on the page", async () => {
    await mountLayer();
    expect(focusRef.current!(quote("gone"))).toBe(false);
    expect(CSS.highlights.size).toBe(0);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });
});

describe("the shadow root", () => {
  it("is closed to the page, and clicks inside it reach React", () => {
    expect(shadowRoot.host.shadowRoot).toBeNull();
    expect(shadowRoot.host.parentNode).toBe(document.documentElement);

    const onClick = vi.fn();
    render(createPortal(<button onClick={onClick} />, shadowRoot));
    fireEvent.click(shadowRoot.querySelector("button")!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
