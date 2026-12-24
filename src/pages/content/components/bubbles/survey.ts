import { shared, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import type { Sentence, Surroundings } from "./placement";

/** Reads the page for placement.ts. All boxes are relative to the window. */

/** What a creature can look over: the top of a box, or a line under a heading. */
export interface Ledge {
  element: Element;
  isBottom: boolean; // of the element. Its top otherwise
}

interface Surveyed extends Surroundings {
  ledges: Ledge[];
}

const CONTROLS = [
  "button, input, select, textarea, [role='button']",
  "[contenteditable]:not([contenteditable='false' i])",
  "video, audio, iframe, object, embed, canvas",
].join();
const PICTURES = "img, svg";
const ICON_SIZE = 80; // px. Smaller pictures are mostly buttons or links
const SHORTEST_RULE = 320; // px, for a ledge
const MOST_LINES_AFTER = 6; // for the marker to run on under all of them
const BULLET = { width: 30, height: 24 }; // px, beside an item of a list

/**
 * What there is to cover in a part of the page. Leaves out what does not
 * scroll with it (bars.ts). An element that scrolls by itself is covered as a
 * whole, unless only what shows in it right now is of interest.
 */
export function survey(root: Element, region: Box, isNow = false): Surveyed {
  const found: Surveyed = {
    words: [],
    controls: [],
    pictures: [],
    frames: [],
    rules: [],
    ledges: [],
  };
  const range = document.createRange();
  const painted: Painted[] = [];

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
        if (!isNow && scrolls(element, style)) {
          // Another part of it may be there in a moment.
          found.controls.push(clip);
          return;
        }
      }
      const seen = shared(rect, clip);
      if (isBox(seen, 3) && style.visibility === "visible") {
        const thing = { element, rect, clip };
        if (addThing(found, thing, seen)) return;
        addFrame(found, thing, style, paper, painted);
        addBullet(found, rect, style);
      }
      if (opacityOf(style.backgroundColor) > 0.1) {
        paper = style.backgroundColor;
        painted.push({ box: rect, color: paper });
      }
    }
    if (element.shadowRoot) visitAll(element.shadowRoot, clip, paper);
    visitAll(element, clip, paper);
  };

  visitAll(root, region, getComputedStyle(root).backgroundColor);
  return found;
}

/** A part of the page that has a color of its own, in the order of the page. */
interface Painted {
  box: Box;
  color: string;
}

interface Thing {
  element: Element;
  rect: Box;
  clip: Box; // the part of it that shows is in there
}

/** Buttons, pictures and the like, which are covered as a whole. */
function addThing(found: Surveyed, thing: Thing, box: Box): boolean {
  const { element } = thing;
  if (element.matches(CONTROLS)) {
    found.controls.push(box);
    return true;
  }
  if (element.matches(PICTURES)) {
    const size = Math.min(box.right - box.left, box.bottom - box.top);
    if (size < ICON_SIZE) found.controls.push(box);
    else {
      found.pictures.push({ ...box, isLink: !!element.closest("a") });
      if (isRoomy(thing.rect)) addLedge(found, thing, false);
    }
    return true;
  }
  if (element.localName === "a" && !element.firstElementChild) {
    // Its icon is in a style sheet.
    if (!/\S/.test(element.textContent!)) found.controls.push(box);
  }
  return false;
}

function addFrame(
  found: Surveyed,
  thing: Thing,
  style: CSSStyleDeclaration,
  paper: string,
  painted: Painted[]
): void {
  const rect = belowCaption(thing.element, thing.rect);
  const box = shared(rect, thing.clip);
  const hasLine = (side: "top" | "right" | "bottom" | "left") =>
    style.getPropertyValue(`border-${side}-width`) !== "0px" &&
    opacityOf(style.getPropertyValue(`border-${side}-color`)) > 0.1;
  const { backgroundColor } = style;
  const isPainted =
    backgroundColor !== paper && opacityOf(backgroundColor) > 0.1;
  const [top, bottom] = [hasLine("top"), hasLine("bottom")];
  if (isPainted || (top && bottom && hasLine("left"))) {
    found.frames.push(box);
    // A white page under a white header has no edge to look over.
    const hasEdge = top || colorAbove(rect, painted, paper) !== backgroundColor;
    if (hasEdge && isRoomy(rect)) addLedge(found, thing, false);
    return;
  }
  const isLong = rect.right - rect.left >= SHORTEST_RULE;
  if (top) {
    found.rules.push({ ...box, bottom: box.top + 1 });
    if (isLong) addLedge(found, thing, false);
  }
  if (bottom) {
    found.rules.push({ ...box, top: box.bottom - 1 });
    if (isLong) addLedge(found, thing, true);
  }
}

function colorAbove(
  { left, top, right }: Box,
  painted: Painted[],
  paper: string
): string {
  const x = (left + right) / 2;
  const above = { left: x, top: top - 2, right: x, bottom: top - 2 };
  return painted.findLast(({ box }) => touch(above, box))?.color ?? paper;
}

/** The number or the dot of a list. It is no text, but no less of a word. */
function addBullet({ words }: Surveyed, box: Box, style: CSSStyleDeclaration) {
  const { display, listStyleType, listStyleImage, direction } = style;
  if (display !== "list-item") return;
  if (listStyleType === "none" && listStyleImage === "none") return;
  const { left, top, right } = box;
  const bottom = Math.min(box.bottom, top + BULLET.height);
  words.push(
    direction === "rtl"
      ? { left: right, top, right: right + BULLET.width, bottom }
      : { left: left - BULLET.width, top, right: left, bottom }
  );
}

/** Not a badge, and not a part of the page that is as wide as all of it. */
function isRoomy({ left, top, right, bottom }: Box): boolean {
  const width = right - left;
  return width >= 180 && width < 760 && bottom - top >= 110;
}

/** Only where both its ends show. */
function addLedge(
  { ledges }: Surveyed,
  { element, clip }: Thing,
  isBottom: boolean
): void {
  const ledge = { element, isBottom };
  const { left, top, right } = ledgeLine(ledge);
  const isWhole =
    left >= clip.left - 1 &&
    right <= clip.right + 1 &&
    top >= clip.top - 1 &&
    top <= clip.bottom;
  if (isWhole) ledges.push(ledge);
}

/** Where it is now, as a box without any height. */
export function ledgeLine({ element, isBottom }: Ledge): Box {
  const rect = belowCaption(element, element.getBoundingClientRect());
  const y = isBottom ? rect.bottom - 1 : rect.top;
  return { left: rect.left, top: y, right: rect.right, bottom: y };
}

/** The frame of a table begins under its caption. */
function belowCaption(element: Element, rect: Box): Box {
  const { left, top, right, bottom } = rect;
  const caption = element instanceof HTMLTableElement && element.caption;
  if (!caption || getComputedStyle(caption).captionSide === "bottom") {
    return { left, top, right, bottom };
  }
  return { left, top: caption.getBoundingClientRect().bottom, right, bottom };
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

/**
 * Null when it is out of sight, as in a text that is folded away. The line it
 * ends in goes on to the end of the block, or that of the whole row in a table.
 */
export function measureSentence(
  range: Range,
  isInRow = false
): Sentence | null {
  const lines = linesOf(range);
  const last = lines[lines.length - 1];
  if (!last || isCutOff(range, last)) return null;
  const block = blockAround(range.commonAncestorContainer);
  const root = isInRow ? document.body : block;
  const before = restOfLine(lines[0], textBefore(range, root));
  const after = restOfLine(last, textAfter(range, root));
  const [first, end] = [0, lines.length - 1];
  const rest = { lines, after: linesAfter(range, block) };
  return getComputedStyle(block).direction === "rtl"
    ? {
        ...rest,
        side: "left",
        ends: {
          left: { at: end, x: after.left, endsBlock: after.endsBlock },
          right: { at: first, x: before.right, endsBlock: false },
        },
      }
    : {
        ...rest,
        side: "right",
        ends: {
          left: { at: first, x: before.left, endsBlock: false },
          right: { at: end, x: after.right, endsBlock: after.endsBlock },
        },
      };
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
    for (const rect of part.getClientRects()) addToLines(lines, rect);
    if (node === range.endContainer) break;
  }
  return lines;
}

function linesAfter(range: Range, block: Element): Box[] | undefined {
  const lines: Box[] = [];
  for (const rect of textAfter(range, block)) {
    addToLines(lines, rect);
    if (lines.length > MOST_LINES_AFTER) return undefined;
  }
  return lines;
}

function addToLines(lines: Box[], rect: Box): void {
  const { left, top, right, bottom } = rect;
  if (right - left < 0.5) return;
  const line = lines[lines.length - 1];
  if (line && top < line.bottom - 6 && bottom > line.top + 6) {
    line.left = Math.min(line.left, left);
    line.top = Math.min(line.top, top);
    line.right = Math.max(line.right, right);
    line.bottom = Math.max(line.bottom, bottom);
  } else lines.push({ left, top, right, bottom });
}

/** The text nodes in there from this one on, or back from it. */
function* textFrom(
  start: Node,
  root: Element,
  isBackwards = false
): Generator<Text> {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  walker.currentNode = start;
  if (start instanceof Text) yield start;
  while (isBackwards ? walker.previousNode() : walker.nextNode()) {
    yield walker.currentNode as Text;
  }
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

/** Where the text after it in there is, one piece of a line after the other. */
function* textAfter(
  { endContainer, endOffset }: Range,
  root: Element
): Generator<DOMRect> {
  const part = document.createRange();
  for (const node of textFrom(endContainer, root)) {
    part.selectNodeContents(node);
    if (node === endContainer) part.setStart(node, endOffset);
    yield* part.getClientRects();
  }
}

/** And before it, beginning with what is closest. */
function* textBefore(
  { startContainer, startOffset }: Range,
  root: Element
): Generator<DOMRect> {
  const part = document.createRange();
  for (const node of textFrom(startContainer, root, true)) {
    part.selectNodeContents(node);
    if (node === startContainer) part.setEnd(node, startOffset);
    yield* [...part.getClientRects()].reverse();
  }
}

/** How far a line goes on with this text, up to the first in another line. */
function restOfLine(line: Box, text: Iterable<DOMRect>) {
  let { left, right } = line;
  for (const rect of text) {
    if (rect.width <= 0.5) continue;
    if (rect.top >= line.bottom - 2 || rect.bottom <= line.top + 2) {
      const gap = rect.top - line.bottom;
      const endsBlock = gap > (line.bottom - line.top) * 0.6;
      return { left, right, endsBlock };
    }
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  }
  return { left, right, endsBlock: true };
}

function isCutOff(range: Range, line: Box): boolean {
  let element = blockAround(range.endContainer);
  for (; element !== document.body; element = element.parentElement!) {
    const style = getComputedStyle(element);
    // What scrolls has a clip of its own (scrollFrame.ts).
    if (scrolls(element, style) || staysPut(style)) return false;
    if (!clips(style)) continue;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    if (line.right > right + 2 || line.bottom > bottom + 6) return true;
    // One that has slid away, as in a carousel.
    if (line.right <= left || line.bottom <= top) return true;
  }
  return false;
}

/** The color a bubble that lies on text clears its surroundings with. */
export function paperUnder(start: Element): string {
  let element: Element | null = start;
  for (; element; element = element.parentElement) {
    const { backgroundColor } = getComputedStyle(element);
    if (opacityOf(backgroundColor) === 1) return backgroundColor;
  }
  return "#fff";
}

function isBox({ left, top, right, bottom }: Box, size = 0.5): boolean {
  return right - left >= size && bottom - top >= size;
}
