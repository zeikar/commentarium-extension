import { shared, shift, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import { opacityOf, staysPut, survey } from "./survey";

interface Bar {
  element: Element;
  at: DOMRect;
  ink?: Box[]; // what can be covered of it, relative to its corner
}

/**
 * What stays in the window while the page scrolls: headers, sidebars, chat
 * buttons. The page's sentences pass under them, and so do the creatures.
 */
export class Bars {
  /** What of ours stays there too: the keeper and its bubble. */
  own: Box[] = [];

  private bars: Bar[] = [];

  /** Looks for them again. Reads a style per element of the page. */
  find(): void {
    const elements: Element[] = [];
    for (const element of document.body.getElementsByTagName("*")) {
      if (!staysPut(getComputedStyle(element))) continue;
      if (elements[elements.length - 1]?.contains(element)) continue;
      elements.push(element);
    }
    this.bars = elements.map((element) => ({ element, at: new DOMRect() }));
    this.read();
  }

  /** After scrolling: where they are now. */
  read(): void {
    for (const bar of this.bars) bar.at = bar.element.getBoundingClientRect();
  }

  /** After something scrolled in one of them. */
  forgetInkOf(scrolled: Node): void {
    for (const bar of this.bars) {
      if (bar.element.contains(scrolled)) bar.ink = undefined;
    }
  }

  /**
   * What they show in this part of the window. Not of one that the asker's own
   * sentence is in.
   */
  inkIn(part: Box, asker: Element | null): Box[] {
    const ink = this.bars.flatMap((bar) => {
      if (!touch(bar.at, part) || bar.element.contains(asker)) return [];
      bar.ink ??= inkOf(bar);
      return bar.ink.map((box) => shift(box, bar.at.left, bar.at.top));
    });
    return [...ink, ...this.own].filter((box) => touch(box, part));
  }

  /** What there is to read or to use of them in this part right now. */
  wordsIn(part: Box): Box[] {
    return this.bars.flatMap(({ element, at }) => {
      if (!touch(at, part) || !isInFront(element, inWindow(at))) return [];
      const { words, controls } = survey(element, part, true);
      return [...words, ...controls];
    });
  }
}

function inWindow(box: Box): Box {
  return shared(box, new DOMRect(0, 0, innerWidth, innerHeight));
}

function inkOf({ element, at }: Bar): Box[] {
  const seen = inWindow(at);
  if (!isInFront(element, seen)) return [];
  const { words, controls, pictures, frames } = survey(element, seen);
  const ink = [...words, ...controls, ...pictures, ...frames];
  if (opacityOf(getComputedStyle(element).backgroundColor) > 0.1) ink.push(at);
  return ink.map((box) => shift(box, -at.left, -at.top));
}

/** False for a backdrop, which is as large as the window, behind the text. */
function isInFront(element: Element, { left, top, right, bottom }: Box) {
  const shares = [0.1, 0.5, 0.9];
  return shares.some((x) =>
    shares.some((y) => {
      const [first] = document
        .elementsFromPoint(left + (right - left) * x, top + (bottom - top) * y)
        // On top of everything are our own creatures.
        .filter((hit) => document.body.contains(hit));
      return element.contains(first);
    })
  );
}
