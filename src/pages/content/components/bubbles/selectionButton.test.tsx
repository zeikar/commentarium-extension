import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { buildTextIndex } from "./anchor";
import {
  button,
  click,
  fakeLayout,
  openPage,
  removePage,
  scrollTo,
  wait,
} from "./fakePage";
import { setOnEverywhere } from "./settings";
import { shadowRoot } from "./shadowHost";

// Real, but countable.
vi.mock("./anchor", { spy: true });

beforeEach(() => {
  fakeLayout();
  vi.spyOn(Range.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(200, 300, 8, 20)
  );
});
afterEach(removePage);

const NAME = "Comment on the selected text";
const asker = () => button(NAME);

/** Selects a text of the page, as a script or the keyboard would. */
async function select(text: string) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const start = node.data.indexOf(text);
    if (start === -1) continue;
    document
      .getSelection()!
      .setBaseAndExtent(node, start, node, start + text.length);
    return settle();
  }
  throw new Error(`no "${text}"`);
}

async function settle() {
  fireEvent(document, new Event("selectionchange"));
  await wait(300);
  await act(() => vi.dynamicImportSettled());
  await wait(0);
}

const NO_COMMENTS = { comments: {}, html: "<p>It rains today.</p>" };

describe("the button", () => {
  it("appears for a selected sentence", async () => {
    await openPage();
    expect(asker()).toBeUndefined();
    await select("Two.");
    expect(asker()).toBeInTheDocument();
    expect(asker().textContent).toContain("Comment");
  });

  it("appears on a page without comments, and opens the panel there", async () => {
    const { onOpenPanel } = await openPage(NO_COMMENTS);
    await select(" rains ");
    vi.mocked(chrome.runtime.sendMessage).mockClear();
    await click(asker());

    expect(onOpenPanel).toHaveBeenCalledExactlyOnceWith({
      exact: "rains",
      prefix: "It ",
      suffix: " today.",
      path: "body>p:1",
    });
    expect(asker()).toBeUndefined();
    // The panel's iframe does the rest.
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it("does not take the selection away when it is pressed", async () => {
    await openPage();
    await select("Two.");
    // False if the default was prevented.
    expect(fireEvent.mouseDown(asker())).toBe(false);
    expect(String(document.getSelection())).toBe("Two.");
  });

  it("hangs under the words, or stands on them at the bottom", async () => {
    await openPage();
    await select("Two.");
    expect(asker()).toHaveClass("hang");
    vi.mocked(Range.prototype.getBoundingClientRect).mockReturnValue(
      new DOMRect(1000, 740, 8, 20)
    );
    await select("One.");
    expect(asker()).toHaveClass("stand");
    const { left, top } = asker().closest<HTMLElement>(".asker")!.style;
    expect(parseFloat(top)).toBeLessThan(740);
    // No room for its bubble on the right.
    const bubble = asker().querySelector<HTMLElement>(".bubble")!;
    expect(parseFloat(bubble.style.left)).toBeLessThan(0);
    expect(parseFloat(left)).toBeLessThan(1000);
  });
});

describe("the button is not there", () => {
  it.each([
    ["for 2 characters", 2, false],
    ["for 3 characters it is", 3, true],
    ["for 300 characters it is", 300, true],
    ["for 301 characters", 301, false],
  ])("%s", async (_, length, isThere) => {
    await openPage({ html: `<p>${"x".repeat(400)}</p>` });
    await select("x".repeat(length));
    expect(!!asker()).toBe(isThere);
  });

  it("for spaces that nobody sees", async () => {
    await openPage({ html: "<p>ab      cd</p>" });
    await select("b      ");
    expect(asker()).toBeUndefined();
  });

  it.each([
    "<textarea>It rains today.</textarea>",
    "<div contenteditable>It <b>rains today.</b></div>",
    '<div id="commentarium-content-view-root">It rains today.</div>',
  ])("in %s", async (html) => {
    await openPage({ html });
    await select("rains");
    expect(asker()).toBeUndefined();
  });

  it("with selectionEnabled false", async () => {
    await openPage({ ...NO_COMMENTS, selectionEnabled: false });
    await select("rains");
    expect(asker()).toBeUndefined();
  });

  it("when switched off, before or after the selection", async () => {
    await openPage(NO_COMMENTS);
    await select("rains");
    expect(asker()).toBeInTheDocument();
    await act(() => setOnEverywhere(false));
    await wait(0);
    expect(asker()).toBeUndefined();
    await select("today");
    expect(asker()).toBeUndefined();
  });

  it("while the reader is still selecting", async () => {
    await openPage();
    fireEvent.pointerDown(document.body);
    await select("Two.");
    expect(asker()).toBeUndefined();
    fireEvent.pointerUp(document.body);
    await wait(300);
    expect(asker()).toBeInTheDocument();

    // The page gets no event for that over a frame, like the panel.
    fireEvent.pointerDown(document.body);
    await select("Three.");
    fireEvent.pointerMove(document.body, { buttons: 1 });
    await wait(300);
    expect(asker()).toBeUndefined();
    fireEvent.pointerMove(document.body);
    await wait(300);
    expect(asker()).toBeInTheDocument();
  });
});

describe("the button goes", () => {
  beforeEach(async () => {
    await openPage();
    await select("Two.");
    expect(asker()).toBeInTheDocument();
  });

  it("with the selection", async () => {
    document.getSelection()!.removeAllRanges();
    fireEvent(document, new Event("selectionchange"));
    expect(asker()).toBeUndefined();
    await wait(1000);
    expect(asker()).toBeUndefined();
  });

  it("when the page scrolls", async () => {
    await scrollTo(100);
    expect(asker()).toBeUndefined();
  });

  it("with Escape", async () => {
    fireEvent.keyDown(document.body, { key: "Escape" });
    await wait(1000);
    expect(asker()).toBeUndefined();
  });
});

it("reads the page's text only for a selection that can be a quote", async () => {
  await openPage({ comments: {}, html: `<p>ab ${"x".repeat(400)}</p>` });
  vi.mocked(buildTextIndex).mockClear();
  await select("ab");
  await select("x".repeat(400));
  expect(buildTextIndex).not.toHaveBeenCalled();
  await select("xxx");
  expect(buildTextIndex).toHaveBeenCalledOnce();
  expect(shadowRoot.querySelectorAll(".asker")).toHaveLength(1);
});
