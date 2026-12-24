import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { BubblesAnswer } from "@pages/background/bubbles";
import type { BubbleComment } from "@pages/background/bubbles/api";
import BubbleLayer from "./layer";
import { shadowRoot } from "./shadowHost";

// jsdom has no layout. In this one every paragraph is one line, 100px below the
// one before, every character is 8px wide, and all words of a bubble fit into
// 120px by 20px.
const LINE = 100;
const WIDTH = 1024; // of the window, which is 768 high

function boxOf(node: Node, from = 0, to = 0): DOMRect {
  const element = node instanceof Element ? node : node.parentElement!;
  if (element.closest(".measured")) return new DOMRect(0, 0, 120, 20);
  const paragraph = element.closest("p");
  if (!paragraph) return new DOMRect(0, -window.scrollY, WIDTH, 5000);
  const line = [...document.querySelectorAll("p")].indexOf(paragraph);
  const [left, width] = [40 + from * 8, (to - from) * 8];
  return new DOMRect(left, 100 + line * LINE - window.scrollY, width, 20);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return boxOf(this, 0, 60);
    }
  );
  vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (
    this: Range
  ) {
    const { startContainer, startOffset, endOffset } = this;
    const box = boxOf(startContainer, startOffset, endOffset);
    return [box] as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(5000);
  window.scrollY = 0;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** In steps, for React renders only at the end of an act(). */
async function wait(ms: number) {
  for (let left = ms; left >= 0; left -= 100) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(left, 100)));
  }
}

interface Comments {
  [quote: string]: string[]; // the texts of the comments on it
}

/** A page where every sentence has comments, also one that is not there. */
async function openPage({
  comments = { "One.": ["First!"], "Two.": ["Same."], "Three.": ["Hm."] },
  openCount = 0,
  quiet = false,
}: { comments?: Comments; openCount?: number; quiet?: boolean } = {}) {
  document.body.innerHTML = Object.keys(comments)
    .filter((quote) => quote !== "Gone.")
    .map((quote) => `<p>${quote}</p>`)
    .join("");
  const list = Object.entries(comments).flatMap(([exact, texts]) =>
    texts.map(
      (text): BubbleComment => ({
        id: `${exact} ${text}`,
        text,
        anchor: { exact, prefix: "", suffix: "", path: "" },
      })
    )
  );
  const config = {
    enabled: true,
    selectionEnabled: true,
    openCount,
    cornerCount: 0,
    listRefreshMinutes: 360,
    quoteMaxLength: 300,
  };
  const answer: BubblesAnswer = { status: "hit", config, comments: list };
  vi.mocked(chrome.runtime.sendMessage).mockImplementation(async () => answer);

  const onOpenPanel = vi.fn();
  const layer = (props = {}) => (
    <BubbleLayer
      pageUrl="https://example.com/article"
      on
      quiet={quiet}
      onOpenPanel={onOpenPanel}
      focusRef={{ current: null }}
      {...props}
    />
  );
  const view = render(layer());
  await wait(1000);
  await act(() => vi.dynamicImportSettled());
  await wait(3000);
  return {
    onOpenPanel,
    update: (props: object) => view.rerender(layer(props)),
  };
}

const crowds = () => [...shadowRoot.querySelectorAll<HTMLElement>(".spot")];
const creatures = () => [
  ...shadowRoot.querySelectorAll<HTMLElement>(".creature"),
];
const crowdOn = (quote: string) =>
  crowds().find((crowd) => crowd.ariaLabel?.includes(quote))!;

/** Everything that is being said on the page. */
const said = () =>
  [...shadowRoot.querySelectorAll(".bubble .text")].map((t) => t.textContent);

async function click(element: Element) {
  fireEvent.click(element);
  await wait(1000);
}
const button = (name: string) =>
  [...shadowRoot.querySelectorAll("button")].find(
    (b) => b.ariaLabel === name || b.textContent === name
  )!;

describe("who is there", () => {
  it("draws a creature for every sentence that is on the page", async () => {
    await openPage({ comments: { "One.": ["Hi"], "Gone.": ["Where?"] } });
    expect(crowds()).toHaveLength(1);
    expect(crowdOn("One.")).toBeDefined();
    expect(creatures()).toHaveLength(1);
  });

  it("draws up to seven for one sentence, with the others behind", async () => {
    const texts = Array.from({ length: 9 }, (_, i) => `Number ${i + 1}`);
    await openPage({ comments: { "One.": texts } });
    expect(creatures()).toHaveLength(7);
    expect(shadowRoot.querySelectorAll(".creature.crowd")).toHaveLength(4);
  });

  it("draws only those in the window, and finds the others in time", async () => {
    const quotes = Array.from({ length: 40 }, (_, i) => `Sentence ${i}!`);
    const comments = Object.fromEntries(quotes.map((q) => [q, [`On ${q}`]]));
    await openPage({ comments });
    expect(crowdOn("Sentence 3!")).toBeDefined();
    expect(crowdOn("Sentence 30!")).toBeUndefined();

    window.scrollY = 2800;
    fireEvent.scroll(document);
    await wait(500);
    expect(crowdOn("Sentence 3!")).toBeUndefined();
    expect(crowdOn("Sentence 30!")).toBeDefined();
  });

  it("follows the sentence when the page changes above it", async () => {
    await openPage();
    const before = crowdOn("Two.").style.top;
    document.body.prepend(document.createElement("p"));
    await wait(1500);
    expect(parseFloat(crowdOn("Two.").style.top)).toBe(
      parseFloat(before) + LINE
    );
  });
});

describe("who speaks without being asked", () => {
  it.each([
    [0, false, []],
    [2, false, ["First!", "Same."]],
    [5, false, ["First!", "Same.", "Hm."]],
    [2, true, []],
  ])("with openCount %i, quiet %s", async (openCount, quiet, expected) => {
    await openPage({ openCount, quiet });
    expect(said()).toEqual(expected);
    expect(shadowRoot.querySelectorAll(".asleep")).toHaveLength(
      3 - expected.length
    );
  });

  it("is only the first of a crowd, and only once", async () => {
    await openPage({
      comments: { "One.": ["First!", "Second."] },
      openCount: 2,
    });
    expect(said()).toEqual(["First!"]);
    await click(button("Close"));
    fireEvent.scroll(document);
    await wait(3000);
    expect(said()).toEqual([]);
  });

  it("is nobody else in their place", async () => {
    await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await wait(3000);
    expect(said()).toEqual([]);
  });
});

describe("asking", () => {
  it("wakes a sleeper, and puts it back to sleep", async () => {
    await openPage();
    const creature = () => crowdOn("Two.").querySelector(".creature")!;
    expect(creature()).toHaveClass("asleep");
    fireEvent.click(creature());
    expect(creature()).toHaveClass("startled");
    expect(said()).toEqual([]);
    await wait(1000);
    expect(creature()).toHaveClass("speaking");
    expect(said()).toEqual(["Same."]);

    await click(creature());
    expect(creature()).toHaveClass("asleep");
    expect(said()).toEqual([]);
  });

  it("steps through a crowd, or lists all of it", async () => {
    const texts = ["Number 1", "Number 2", "Number 3", "Number 4"];
    const { onOpenPanel } = await openPage({ comments: { "One.": texts } });
    await click(creatures()[1]);
    expect(said()).toEqual(["Number 2"]);
    expect(creatures()[0]).toHaveClass("listening");

    await click(button("Next comment"));
    expect(said()).toEqual(["Number 3"]);
    await click(button("Next comment"));
    await click(button("Next comment"));
    expect(said()).toEqual(["Number 1"]);
    await click(button("Previous comment"));
    expect(said()).toEqual(["Number 4"]);

    await click(button("Show all 4 comments"));
    expect(
      [...shadowRoot.querySelectorAll("li")].map((li) => li.textContent)
    ).toEqual(texts);
    button("Open in panel").click();
    expect(onOpenPanel).toHaveBeenCalledOnce();
  });

  it("closes with Escape and leaves the focus with the creature", async () => {
    await openPage();
    await click(crowdOn("One.").querySelector(".creature")!);
    button("Close").focus();
    fireEvent.keyDown(button("Close"), { key: "Escape" });
    await wait(0);
    expect(said()).toEqual([]);
    expect(shadowRoot.activeElement).toBe(
      crowdOn("One.").querySelector(".creature")
    );
  });
});

describe("for one page view", () => {
  it("everyone stays as they are when the page or the panel changes", async () => {
    const { update } = await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(said()).toEqual(["Same."]);

    const late = document.createElement("aside");
    document.body.append(late);
    await wait(3000);
    update({ onOpenPanel: () => {} });
    fireEvent(window, new Event("resize"));
    await wait(3000);
    expect(said()).toEqual(["Same."]);
  });

  it("starts over on the next page", async () => {
    const { update } = await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await click(crowdOn("Two.").querySelector(".creature")!);
    update({ pageUrl: "https://example.com/next" });
    expect(crowds()).toEqual([]);
    await wait(5000);
    expect(said()).toEqual(["First!"]);
  });

  it("leaves nothing behind when switched off", async () => {
    const { update } = await openPage({ openCount: 2 });
    expect(CSS.highlights.size).toBeGreaterThan(1);
    update({ on: false });
    await wait(1000);
    expect(shadowRoot.childNodes).toHaveLength(0);
    expect(CSS.highlights.size).toBe(0);
  });
});
