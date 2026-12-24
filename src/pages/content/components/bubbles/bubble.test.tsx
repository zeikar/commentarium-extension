import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Bubble, { type BubbleProps } from "./bubble";
import type { BubblePlace } from "./bubblePlacement";
import type { BubbleContent } from "./bubbleShape";
import { type BubbleSize, measureBubble } from "./bubbleSize";

const LONG =
  "I left mine in the car in July. It climbed out of the jar, crossed the " +
  "passenger seat and got as far as the gearbox. The car still smells like a " +
  "very good bakery. I have not told the new owner.";

const COMMENTS = Array.from({ length: 6 }, (_, i) => ({
  id: `comment-${i}`,
  text: `Comment ${i}`,
}));

const handlers = { onShow: vi.fn(), onClose: vi.fn(), onOpenPanel: vi.fn() };

const placeOf = (size: BubbleSize): BubblePlace => ({
  size,
  box: { left: 0, top: 0, right: size.width, bottom: size.height },
  speaker: 0,
  tip: { x: 20, y: 300 },
  tools: { left: 10, top: -19, right: 126, bottom: 5 },
  covers: false,
  cost: 0,
});

function show(
  content: BubbleContent,
  {
    maxHeight,
    steps,
  }: { maxHeight?: number; steps?: BubbleProps["steps"] } = {}
) {
  return render(
    <Bubble
      content={content}
      place={placeOf(measureBubble(content, 250, document.body, maxHeight))}
      steps={steps}
      {...handlers}
    />
  );
}

// jsdom has no layout. In this one 30 characters make a line of 20px, and the
// rows of a list are 40px high.
const LINE = 20;
document.head.innerHTML = `<style>.text { line-height: ${LINE}px }</style>`;
Object.defineProperties(HTMLElement.prototype, {
  offsetHeight: {
    get(this: HTMLElement) {
      if (this.tagName === "LI") return 40;
      return Math.ceil(this.textContent!.length / 30) * LINE;
    },
  },
  offsetTop: {
    get(this: HTMLElement) {
      return [...this.parentElement!.children].indexOf(this) * 40;
    },
  },
});

const words = () => document.querySelector(".text")!;
const buttons = () =>
  screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("one comment", () => {
  it("can say what it is about", () => {
    show({ text: "Nice.", label: "about this page" });
    expect(words().querySelector("small")).toHaveTextContent("about this page");
  });

  it("shows markup as it was written", () => {
    const text = `<img src=x onerror="alert(1)"> **bold** &amp; <b>hi</b>`;
    show({ text });
    expect(words().childNodes).toHaveLength(1);
    expect(words().firstChild).toHaveProperty("nodeValue", text);
  });

  it.each([
    ["Korean", "우리 집 르방은 이름도 있어요."],
    ["right-to-left", "هذا الخبز أقدم من بلدي."],
    ["shouted", "NEVER put it in the fridge. (ever) NOOOOO!!! never"],
  ])("shows a %s one whole", (_, text) => {
    show({ text });
    expect(words()).toHaveTextContent(text);
    expect(words()).toHaveAttribute("dir", "auto");
  });

  it("can only be closed or opened in the panel", () => {
    show({ text: "Same." });
    expect(buttons()).toEqual(["Open in panel", "Close"]);
    screen.getByRole("button", { name: "Open in panel" }).click();
    // Not with the click event, which would pass for a quote.
    expect(handlers.onOpenPanel.mock.calls).toEqual([[]]);
    screen.getByRole("button", { name: "Close" }).click();
    expect(handlers.onClose).toHaveBeenCalledOnce();
  });

  it("leads to the others on the same sentence", () => {
    const onStep = vi.fn();
    show({ text: "Same." }, { steps: { at: 2, count: 3, onStep } });
    expect(document.querySelector(".steps")).toHaveTextContent("2/3");
    screen.getByRole("button", { name: "Previous comment" }).click();
    screen.getByRole("button", { name: "Next comment" }).click();
    expect(onStep.mock.calls).toEqual([[-1], [1]]);
  });

  it("is only a button while it has no room", () => {
    show({ hush: true });
    expect(buttons()).toEqual(["Show this comment"]);
    screen.getByRole("button").click();
    expect(handlers.onShow).toHaveBeenCalledOnce();
  });
});

describe("a long comment", () => {
  it("is cut between words to four lines, with a button for the rest", () => {
    show({ text: LONG });
    const cut = words().textContent!;
    expect(cut.length).toBeLessThanOrEqual(4 * 30);
    expect(cut.length).toBeGreaterThan(3 * 30);
    expect(cut).toMatch(/\w… more$/);
    expect(LONG).toMatch(new RegExp(`^${cut.split("…")[0]}\\b`));
    screen.getByRole("button", { name: "Show more" }).click();
    expect(handlers.onShow).toHaveBeenCalledOnce();
  });

  it.each([
    ["has no spaces", "十九の言語で書かれているのに".repeat(12)],
    ["is all one word", "ㅋ".repeat(200)],
  ])("is cut when it %s", (_, text) => {
    show({ text });
    expect(words().textContent!.length).toBeLessThanOrEqual(4 * 30);
    expect(words().textContent!.length).toBeGreaterThan(3 * 30);
  });

  it("is shown whole when asked for", () => {
    show({ text: LONG, whole: true });
    expect(words()).toHaveTextContent(LONG);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("several comments", () => {
  it("lists them all, each with its creature", () => {
    show({ list: COMMENTS });
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(
      COMMENTS.map(({ text }) => text)
    );
    for (const row of rows) {
      expect(row.querySelectorAll("svg.drawing")).toHaveLength(1);
    }
    expect(buttons()).toEqual(["Open in panel", "Close"]);
  });

  it("ends between two of them and says how many are further down", () => {
    show({ list: COMMENTS }, { maxHeight: 190 });
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    // Three rows, the padding and the line with the button.
    expect(document.querySelector(".bubble")).toHaveStyle({
      height: `${3 * 40 + 22 + 17}px`,
    });
    screen.getByRole("button", { name: "3 more below" });
  });
});
