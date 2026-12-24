import { around, shared, shift, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import { opacityOf, staysPut, survey } from "./survey";

interface Bar {
  element: Element;
  isFixed: boolean; // and not sticky
  at: DOMRect;
  ink?: Box[]; // what can be covered of it, relative to its corner
}

interface Ink extends Box {
  // Also a "header": a button, a dialog.
  kind: "sidebar" | "header" | "ours" | "panel";
}

/**
 * What stays in the window while the page scrolls: headers, sidebars, chat
 * buttons. The page's sentences pass under them, and so do the creatures.
 */
export class Bars {
  /** What of ours stays there too: the keeper and its bubble. */
  own: Box[] = [];
  /** Our panel, while it is open. It lies over everything. */
  panel?: Box;

  private bars: Bar[] = [];

  /** Looks for them again. Reads a style per element of the page. */
  find(): void {
    this.bars = [];
    for (const element of elementsIn(document.body)) {
      const style = getComputedStyle(element);
      if (!staysPut(style)) continue;
      const isFixed = style.position === "fixed";
      this.bars.push({ element, isFixed, at: new DOMRect() });
    }
    this.read();
  }

  /** After scrolling: where they are now. */
  read(): void {
    for (const bar of this.bars) bar.at = bar.element.getBoundingClientRect();
  }

  /** After something scrolled in one of them, or the window has a new size. */
  forgetInk(scrolled?: Node): void {
    for (const bar of this.bars) {
      if (!scrolled || bar.element.contains(scrolled)) bar.ink = undefined;
    }
  }

  /**
   * What they show in this part of the window. Not of one that the asker's own
   * sentence is in.
   */
  inkIn(part: Box, asker: Element | null): Ink[] {
    const ink = this.bars.flatMap((bar) => {
      if (!touch(bar.at, part) || bar.element.contains(asker)) return [];
      const { left, top } = bar.at;
      const kind: Ink["kind"] = isColumn(bar) ? "sidebar" : "header";
      return inkOf(bar).map((box) => ({ ...shift(box, left, top), kind }));
    });
    const own = this.own.map((box): Ink => ({ ...box, kind: "ours" }));
    if (this.panel) own.push({ ...this.panel, kind: "panel" });
    return [...ink, ...own].filter((box) => touch(box, part));
  }

  /** All the way that sidebars take through this part while the page scrolls. */
  columnsIn(part: Box, asker: Element | null): Box[] {
    return this.bars.flatMap((bar) => {
      const { element, at } = bar;
      if (!isColumn(bar) || element.contains(asker)) return [];
      if (!touch(at, theWindow()) || inkOf(bar).length === 0) return [];
      const { left, right } = shift(inkOf(bar)[0], at.left, 0);
      // One that is sticky does not leave the element around it.
      const { top, bottom } =
        bar.isFixed || !element.parentElement
          ? part
          : element.parentElement.getBoundingClientRect();
      const way = { left, top, right, bottom };
      return touch(way, part) ? [way] : [];
    });
  }

  /** What there is to read or to use of them in this part right now. */
  wordsIn(part: Box): Box[] {
    return this.bars.flatMap(({ element, at }) => {
      if (!touch(at, part) || !isInFront(element, at)) return [];
      const { words, controls } = survey(element, part, true);
      return [...words, ...controls];
    });
  }

  /** Whether a part of the page that is on top there belongs to one of them. */
  isAt(x: number, y: number): boolean {
    const point = { left: x, top: y, right: x, bottom: y };
    return this.bars.some(
      ({ element, at }) => touch(at, point) && holds(element, pageAt(x, y))
    );
  }
}

/** A sidebar, and not a header, a dialog or a button. */
function isColumn({ at: { width, height } }: Bar): boolean {
  return height > width && width < window.innerWidth / 2;
}

function* elementsIn(root: Element | ShadowRoot): Generator<Element> {
  for (const element of root.querySelectorAll("*")) {
    yield element;
    if (element.shadowRoot) yield* elementsIn(element.shadowRoot);
  }
}

export function theWindow(): Box {
  return new DOMRect(0, 0, window.innerWidth, window.innerHeight);
}

function inkOf(bar: Bar): Box[] {
  const { at, isFixed } = bar;
  if (!touch(at, theWindow())) {
    // Nothing can be found out about it there. What is fixed stays away, and
    // what is sticky comes along with the page.
    return isFixed ? [] : [shift(at, -at.left, -at.top)];
  }
  return (bar.ink ??= lookAt(bar));
}

function lookAt(bar: Bar): Box[] {
  const { element, at } = bar;
  if (!isInFront(element, at)) return [];
  const { words, controls, pictures, frames } = survey(element, at);
  const ink = [...words, ...controls, ...pictures, ...frames];
  if (opacityOf(getComputedStyle(element).backgroundColor) > 0.1) ink.push(at);
  // Nobody stands between the words of a sidebar.
  const boxes = isColumn(bar) && ink.length > 0 ? [around(ink)] : ink;
  return boxes.map((box) => shift(box, -at.left, -at.top));
}

/** False for a backdrop, which is as large as the window, behind the text. */
function isInFront(element: Element, at: Box): boolean {
  const { left, top, right, bottom } = shared(at, theWindow());
  const shares = [0.1, 0.5, 0.9];
  return shares.some((x) =>
    shares.some((y) =>
      holds(
        element,
        pageAt(left + (right - left) * x, top + (bottom - top) * y)
      )
    )
  );
}

/**
 * What of the page is on top there, also in a web component. Our own is on top
 * of everything, but not in <body>.
 */
export function pageAt(x: number, y: number): Element | undefined {
  let hit = document
    .elementsFromPoint(x, y)
    .find((element) => document.body.contains(element));
  for (let root = hit?.shadowRoot; root; root = hit?.shadowRoot) {
    const inside = root
      .elementsFromPoint(x, y)
      .find((element) => element.getRootNode() === root);
    if (!inside) break;
    hit = inside;
  }
  return hit;
}

/** Like contains(), but also for what is in a web component in there. */
export function holds(outer: Element, inner: Node | null | undefined): boolean {
  while (inner && !outer.contains(inner)) {
    inner = (inner.getRootNode() as ShadowRoot).host;
  }
  return !!inner;
}
