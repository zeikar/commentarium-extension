import { vi } from "vitest";
import { createRef } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { BubblesAnswer } from "@pages/background/bubbles";
import type {
  BubbleComment,
  CommentAnchor,
} from "@pages/background/bubbles/api";
import type { Box } from "./bubbleShape";
import BubbleLayer from "./layer";
import type { AddPosted } from "./usePageBubbles";
import { type BubbleSettings, isOnFor, SETTINGS_KEY } from "./settings";
import { shadowRoot } from "./shadowHost";
import { useBubbleSettings } from "./useBubbleSettings";

/** A page with creatures on it, for the tests of what they do. */

// jsdom has no layout. In this one every paragraph is one line, 100px below the
// one before, every character is 8px wide, and all words of a bubble fit into
// 120px by 20px. Any other element says itself where it is, "left top right
// bottom" on the page.
export const LINE = 100;
const WIDTH = 1024; // of the window, which is 768 high

function boxOf(node: Node, from = 0, to = 0): DOMRect {
  const element = node instanceof Element ? node : node.parentElement!;
  if (element.closest(".measured")) return new DOMRect(0, 0, 120, 20);
  const { scrollY } = window;
  const at = element.getAttribute("at")?.split(" ").map(Number);
  if (at) {
    const [left, top, right, bottom] = at;
    return new DOMRect(left, top - scrollY, right - left, bottom - top);
  }
  const paragraph = element.closest("p");
  if (!paragraph) return new DOMRect(0, -scrollY, WIDTH, 5000);
  const line = [...document.querySelectorAll("p")].indexOf(paragraph);
  const [left, width] = [40 + from * 8, (to - from) * 8];
  return new DOMRect(left, 100 + line * LINE - scrollY, width, 20);
}

export function fakeLayout() {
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
  // What comes later on the page is on top.
  const elementsAt = (root: ParentNode, x: number, y: number) =>
    [...root.querySelectorAll("[at], p")]
      .filter((element) => {
        const { left, top, right, bottom } = boxOf(element, 0, 60);
        const isThere = x >= left && x <= right && y >= top && y <= bottom;
        return isThere && getComputedStyle(element).visibility === "visible";
      })
      .reverse();
  vi.spyOn(document, "elementsFromPoint").mockImplementation((x, y) =>
    elementsAt(document, x, y)
  );
  ShadowRoot.prototype.elementsFromPoint = function (x, y) {
    return elementsAt(this, x, y);
  };
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(768);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(5000);
  window.scrollY = 0;
}

export function removePage() {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
}

/** In steps, for React renders only at the end of an act(). */
export async function wait(ms: number) {
  for (let left = ms; left >= 0; left -= 100) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(left, 100)));
  }
}

export async function scrollTo(y: number) {
  window.scrollY = y;
  fireEvent.scroll(document);
  await wait(500);
}

interface PageOptions {
  comments?: { [quote: string]: string[] }; // the texts of those on it
  onAll?: string[]; // and of those on the whole page
  html?: string; // after the sentences that are not in it
  openCount?: number;
  cornerCount?: number;
  selectionEnabled?: boolean;
  settings?: Partial<BubbleSettings>;
}

const PAGE = "https://example.com/article";

const postedRef = createRef<AddPosted>();

interface PageProps {
  pageUrl?: string;
  panel?: Box;
  onOpenPanel?: (anchor?: CommentAnchor) => void;
}

/** With the settings as they are stored, like in the panel's app. */
function Page({ pageUrl = PAGE, ...props }: PageProps) {
  const settings = useBubbleSettings();
  return (
    <BubbleLayer
      pageUrl={pageUrl}
      on={isOnFor(settings, location.hostname)}
      quiet={settings.quiet}
      introduced={settings.introduced}
      selectionOff={settings.selectionOff}
      onOpenPanel={() => {}}
      focusRef={{ current: null }}
      postedRef={postedRef}
      {...props}
    />
  );
}

export const storedSettings = async () =>
  (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];

/** A page where every sentence has comments, also one that is not there. */
export async function openPage({
  comments = { "One.": ["First!"], "Two.": ["Same."], "Three.": ["Hm."] },
  onAll = [],
  html = "",
  openCount = 0,
  cornerCount = 0,
  selectionEnabled = true,
  settings,
}: PageOptions = {}) {
  document.body.innerHTML =
    Object.keys(comments)
      .filter((quote) => quote !== "Gone." && !html.includes(quote))
      .map((quote) => `<p>${quote}</p>`)
      .join("") + html;
  const list = Object.entries(comments).flatMap(([exact, texts]) =>
    texts.map(
      (text): BubbleComment => ({
        id: `${exact} ${text}`,
        text,
        anchor: quote(exact),
      })
    )
  );
  list.push(...onAll.map((text) => ({ id: text, text, anchor: null })));
  const config = {
    enabled: true,
    selectionEnabled,
    openCount,
    cornerCount,
    listRefreshMinutes: 360,
    quoteMaxLength: 300,
  };
  const answer: BubblesAnswer =
    list.length > 0
      ? { status: "hit", config, comments: list }
      : { status: "miss", config };
  vi.mocked(chrome.runtime.sendMessage).mockImplementation(async () => answer);
  await chrome.storage.local.set({
    [SETTINGS_KEY]: { introduced: true, ...settings },
  });

  const onOpenPanel = vi.fn<(anchor?: CommentAnchor) => void>();
  const view = render(<Page onOpenPanel={onOpenPanel} />);
  await wait(1000);
  await act(() => vi.dynamicImportSettled());
  await wait(3000);
  return {
    onOpenPanel,
    update: (props: PageProps) =>
      view.rerender(<Page onOpenPanel={onOpenPanel} {...props} />),
  };
}

const quote = (exact: string): CommentAnchor => ({
  exact,
  prefix: "",
  suffix: "",
  path: "",
});

/** What the reader wrote in the panel, once the worker has passed it on. */
export async function post(text: string, on?: string, pageUrl = PAGE) {
  const anchor = on === undefined ? null : quote(on);
  const comment = { id: `mine: ${text}`, text, anchor };
  await act(async () =>
    postedRef.current!({
      type: "commentarium.bubbles.posted",
      pageUrl,
      comment,
    })
  );
  await act(() => vi.dynamicImportSettled());
  await wait(3000);
}

export const crowds = () => [
  ...shadowRoot.querySelectorAll<HTMLElement>(".spot"),
];
export const creatures = () => [
  ...shadowRoot.querySelectorAll<HTMLElement>(".spot .creature"),
];
const isPosted = (crowd: Element) => crowd.hasAttribute("inert");
export const crowdOn = (quote: string) =>
  crowds().find((c) => c.ariaLabel?.includes(quote) && !isPosted(c))!;
/** What the reader has just posted. */
export const posted = () => crowds().filter(isPosted);

/** Those of them that are not hidden under something of the page. */
export const visible = (list: Element[]) =>
  list.filter((element) => !element.matches(".covered"));

/** Everything that is being said about the page. */
export const said = () =>
  [...shadowRoot.querySelectorAll(".bubble .text")].map((t) => t.textContent);

export async function click(element: Element) {
  fireEvent.click(element);
  await wait(1000);
}

export const button = (name: string) =>
  [...shadowRoot.querySelectorAll("button")].find(
    (b) => b.ariaLabel === name || b.textContent === name
  )!;

/** Selects a text of the page, as a script or the keyboard would. */
export async function select(text: string) {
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

export async function settle() {
  fireEvent(document, new Event("selectionchange"));
  await wait(300);
  await act(() => vi.dynamicImportSettled());
  await wait(0);
}
