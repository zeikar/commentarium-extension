import { shared, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import type { Sentence, Surroundings } from "./placement";

/** Reads the page for placement.ts. All boxes are relative to the window. */

const CONTROLS = [
  "button, input, select, textarea, [role='button']",
  "[contenteditable]:not([contenteditable='false' i])",
  "video, audio, iframe, object, embed, canvas",
].join();
const PICTURES = "img, svg";
const ICON_SIZE = 80; // px. Smaller pictures are mostly buttons or links

/**
 * What there is to cover in a part of the page. Leaves out what does not
 * scroll with it (bars.ts).
 */
export function survey(root: Element, region: Box): Surroundings {
  const found: Surroundings = {
    words: [],
    controls: [],
    pictures: [],
    frames: [],
    rules: [],
  };
  const range = document.createRange();

  const addText = (node: Text, clip: Box) => {
    if (!/\S/.test(node.data)) return;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.width < 1 || rect.height < 4) continue;
      const { left, right, bottom } = rect;
      // A line is higher than its letters: there is nothing above the capitals.
      const top = rect.top + rect.height * 0.14;
      const seen = shared({ left, top, right, bottom }, clip);
      if (isBox(seen)) found.words.push(seen);
    }
  };

  const visitAll = (parent: Element | ShadowRoot, clip: Box, paper: string) => {
    const isShown =
      parent instanceof Element &&
      getComputedStyle(parent).visibility === "visible";
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (isShown && node instanceof Text) addText(node, clip);
      else if (node instanceof Element) visit(node, clip, paper);
    }
  };

  const visit = (element: Element, clip: Box, paper: string) => {
    const rect = element.getBoundingClientRect();
    if (!reachesInto(element, rect, clip)) return;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.opacity === "0") return;
    if (staysPut(style)) return;

    if (style.display !== "contents") {
      if (clips(style)) {
        clip = shared(clip, rect);
        // One pixel of a text for screen readers.
        if (!isBox(clip, 3) || style.clip !== "auto") return;
        if (scrolls(element, style)) {
          // Another part of it may be there in a moment.
          found.controls.push(clip);
          return;
        }
      }
      const seen = shared(rect, clip);
      if (isBox(seen, 3) && style.visibility === "visible") {
        if (addThing(found, element, seen)) return;
        addFrame(found, seen, style, paper);
      }
      if (opacityOf(style.backgroundColor) > 0.1) paper = style.backgroundColor;
    }
    if (element.shadowRoot) visitAll(element.shadowRoot, clip, paper);
    visitAll(element, clip, paper);
  };

  visitAll(root, region, getComputedStyle(root).backgroundColor);
  return found;
}

/** Buttons, pictures and the like, which are covered as a whole. */
function addThing(found: Surroundings, element: Element, box: Box): boolean {
  if (element.matches(CONTROLS)) {
    found.controls.push(box);
    return true;
  }
  if (element.matches(PICTURES)) {
    const size = Math.min(box.right - box.left, box.bottom - box.top);
    if (size < ICON_SIZE) found.controls.push(box);
    else found.pictures.push({ ...box, isLink: !!element.closest("a") });
    return true;
  }
  if (element.localName === "a" && !element.firstElementChild) {
    // Its icon is in a style sheet.
    if (!/\S/.test(element.textContent!)) found.controls.push(box);
  }
  return false;
}

function addFrame(
  found: Surroundings,
  box: Box,
  style: CSSStyleDeclaration,
  paper: string
): void {
  const hasLine = (side: "top" | "right" | "bottom" | "left") =>
    style.getPropertyValue(`border-${side}-width`) !== "0px" &&
    opacityOf(style.getPropertyValue(`border-${side}-color`)) > 0.1;
  const { backgroundColor } = style;
  const isPainted =
    backgroundColor !== paper && opacityOf(backgroundColor) > 0.1;
  const [top, bottom] = [hasLine("top"), hasLine("bottom")];
  if (isPainted || (top && bottom && hasLine("left"))) {
    found.frames.push(box);
    return;
  }
  if (top) found.rules.push({ ...box, bottom: box.top + 1 });
  if (bottom) found.rules.push({ ...box, top: box.bottom - 1 });
}

/** Whether any of it may be in that part of the page. */
function reachesInto(element: Element, rect: DOMRect, part: Box): boolean {
  if (touch(rect, part)) return true;
  if (rect.width === 0 && rect.height === 0) {
    return getComputedStyle(element).display === "contents";
  }
  // What floats in it can stick out at the bottom.
  const { left, top, right } = rect;
  if (top >= part.bottom) return false;
  const bottom = top + element.scrollHeight;
  return bottom > rect.bottom + 1 && touch({ left, top, right, bottom }, part);
}

/** Whether it keeps its place in the window while the page scrolls. */
export function staysPut({ position }: CSSStyleDeclaration): boolean {
  return position === "fixed" || position === "sticky";
}

export function clips({ overflowX, overflowY }: CSSStyleDeclaration): boolean {
  return overflowX !== "visible" || overflowY !== "visible";
}

/** Whether the reader can scroll it. */
export function scrolls(
  element: Element,
  { overflowX, overflowY }: CSSStyleDeclaration
): boolean {
  const { scrollWidth, clientWidth, scrollHeight, clientHeight } = element;
  return (
    (/auto|scroll/.test(overflowY) && scrollHeight > clientHeight + 1) ||
    (/auto|scroll/.test(overflowX) && scrollWidth > clientWidth + 1)
  );
}

export function opacityOf(color: string): number {
  if (color === "transparent") return 0;
  // rgba(0, 0, 0, 0.5), or oklch(0.6 0.1 20 / 0.5)
  const alpha = /(?:^rgba.*,|\/)\s*([\d.]+)\)$/.exec(color);
  return alpha ? Number(alpha[1]) : 1;
}

export interface MeasuredSentence extends Sentence {
  rest: Range | null; // the words after it in its last line
}

/**
 * Null when it is out of sight, as in a text that is folded away. Its last
 * line goes on to the end of the block, or that of the whole row in a table.
 */
export function measureSentence(
  range: Range,
  isInRow = false
): MeasuredSentence | null {
  const lines = linesOf(range);
  const last = lines[lines.length - 1];
  if (!last || isCutOff(range, last)) return null;
  const root = isInRow
    ? document.body
    : blockAround(range.commonAncestorContainer);
  return { lines, ...restOfLine(range, last, root) };
}

/** Its text, line by line. */
export function linesOf(range: Range): Box[] {
  const lines: Box[] = [];
  const part = document.createRange();
  const block = blockAround(range.commonAncestorContainer);
  for (const node of textFrom(range.startContainer, block)) {
    part.selectNodeContents(node);
    if (node === range.startContainer) part.setStart(node, range.startOffset);
    if (node === range.endContainer) part.setEnd(node, range.endOffset);
    for (const { left, top, right, bottom } of part.getClientRects()) {
      if (right - left < 0.5) continue;
      const line = lines[lines.length - 1];
      if (line && top < line.bottom - 6 && bottom > line.top + 6) {
        line.left = Math.min(line.left, left);
        line.top = Math.min(line.top, top);
        line.right = Math.max(line.right, right);
        line.bottom = Math.max(line.bottom, bottom);
      } else lines.push({ left, top, right, bottom });
    }
    if (node === range.endContainer) break;
  }
  return lines;
}

/** The text nodes in there from this one on. */
function* textFrom(start: Node, root: Element): Generator<Text> {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  walker.currentNode = start;
  if (start instanceof Text) yield start;
  while (walker.nextNode()) yield walker.currentNode as Text;
}

function blockAround(node: Node): Element {
  let element = node instanceof Element ? node : node.parentElement!;
  while (
    element.parentElement &&
    /inline|contents|ruby/.test(getComputedStyle(element).display)
  ) {
    element = element.parentElement;
  }
  return element;
}

function restOfLine(
  range: Range,
  line: Box,
  root: Element
): Omit<MeasuredSentence, "lines"> {
  const { endContainer, endOffset } = range;
  const rest = document.createRange();
  rest.setStart(endContainer, endOffset);
  let lineEnd = line.right;
  const isOnLine = ({ top, bottom }: DOMRect) =>
    top < line.bottom - 2 && bottom > line.top + 2;
  const done = (endsBlock: boolean) => ({
    lineEnd,
    endsBlock,
    rest: rest.collapsed ? null : rest,
  });

  const part = document.createRange();
  for (const node of textFrom(endContainer, root)) {
    const from = node === endContainer ? endOffset : 0;
    part.setStart(node, from);
    part.setEnd(node, node.length);
    const rects = [...part.getClientRects()].filter(({ width }) => width > 0.5);
    const next = rects.find((rect) => !isOnLine(rect));
    for (const rect of rects) {
      if (isOnLine(rect)) lineEnd = Math.max(lineEnd, rect.right);
    }
    if (next) {
      if (next !== rects[0]) rest.setEnd(node, lineBreak(part, isOnLine));
      return done(next.top - line.bottom > (line.bottom - line.top) * 0.6);
    }
    if (rects.length > 0) rest.setEnd(node, node.length);
  }
  return done(true);
}

/** Where the text of a range goes on in the next line. */
function lineBreak(
  { startContainer, startOffset, endOffset }: Range,
  isOnLine: (rect: DOMRect) => boolean
): number {
  const probe = document.createRange();
  let [onLine, after] = [startOffset, endOffset];
  while (after - onLine > 1) {
    const middle = (onLine + after) >> 1;
    probe.setStart(startContainer, startOffset);
    probe.setEnd(startContainer, middle);
    if ([...probe.getClientRects()].every(isOnLine)) onLine = middle;
    else after = middle;
  }
  return onLine;
}

function isCutOff(range: Range, line: Box): boolean {
  let element = blockAround(range.endContainer);
  for (; element !== document.body; element = element.parentElement!) {
    const style = getComputedStyle(element);
    // What scrolls has a clip of its own (scrollFrame.ts).
    if (scrolls(element, style) || staysPut(style)) return false;
    if (!clips(style)) continue;
    const { right, bottom } = element.getBoundingClientRect();
    if (line.right > right + 2 || line.bottom > bottom + 6) return true;
  }
  return false;
}

/** The color a bubble that lies on text clears its surroundings with. */
export function paperUnder(range: Range): string {
  let element: Element | null = blockAround(range.startContainer);
  for (; element; element = element.parentElement) {
    const { backgroundColor } = getComputedStyle(element);
    if (opacityOf(backgroundColor) === 1) return backgroundColor;
  }
  return "#fff";
}

function isBox({ left, top, right, bottom }: Box, size = 0.5): boolean {
  return right - left >= size && bottom - top >= size;
}
