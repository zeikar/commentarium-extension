import type { CommentAnchor } from "@pages/background/bubbles/api";

// Same limits as the web app's src/common/lib/validation/anchor.ts.
const CONTEXT_LENGTH = 32;
const MAX_PATH_LENGTH = 512;
// Of the places with the same words. A page can have the same letter half a
// million times, and it would stand still while all of them are compared.
const MOST_LOOKED_AT = 5000;
// Of the quote. V8 is quick only with less than 250 characters: a crafted one
// took a tenth of a second on such a page, and there can be a hundred of them.
const SEARCHED_LENGTH = 200;

/** One text node's share of the index. */
interface Run {
  start: number; // offset in the index of its first character
  node: Text;
  from: number; // offset of that character in the node
}

/**
 * The page's visible text with every stretch of whitespace as one space, and
 * one between blocks that have none. Build it, use it and drop it: it is wrong
 * as soon as the page changes. A quote is found again only in a text put
 * together by the same rules, so they can't change once quotes are stored.
 */
export interface TextIndex {
  text: string;
  // In text order, which is document order. A space that is not in the page
  // belongs to none, so a quote must not begin or end with one.
  runs: Run[];
}

/** What the reader types. */
export const FIELDS =
  "input, textarea, select, [contenteditable]:not([contenteditable='false' i])";

// Never part of a quote or of the public text around it: code, what the reader
// types, and fallback text that is not shown although its element is visible.
// The extension's own roots need no entry, they sit on <html>.
const SKIPPED = [
  "script, style, noscript, template",
  FIELDS,
  "audio, canvas, iframe, meter, progress, video",
].join();

// They count as visible themselves, but text directly in them is not shown.
const HIDES_OWN_TEXT = "details:not([open]), [hidden='until-found' i]";

const collapse = (text: string) => text.replace(/\s+/g, " ");

export function buildTextIndex(): TextIndex {
  const runs: Run[] = [];
  // Joined at the end. Reading a string while it grows would copy it for every
  // text node.
  const parts: string[] = [];
  let length = 0;
  let afterSpace = true;
  const rendered = new Map<Element, boolean>();
  // The elements that begin or end between the last indexed text and here.
  let edges: Element[] = [];

  const add = (node: Text) => {
    // Leading whitespace adds nothing after text that already ended in a space.
    const from = afterSpace ? node.data.search(/\S/) : 0;
    if (from === -1 || node.data === "") return;

    const parent = node.parentElement!;
    let isShown = rendered.get(parent);
    if (isShown === undefined) {
      isShown = isTextRendered(parent);
      rendered.set(parent, isShown);
    }
    if (!isShown) return;

    if (!afterSpace && /^\S/.test(node.data) && edges.some(separatesText)) {
      parts.push(" ");
      length++;
    }
    edges = [];

    const part = collapse(node.data.slice(from));
    runs.push({ start: length, node, from });
    parts.push(part);
    length += part.length;
    afterSpace = part.endsWith(" ");
  };

  const walk = (parent: Element) => {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node.nodeType === Node.TEXT_NODE) add(node as Text);
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const element = node as Element;
      edges.push(element);
      if (!element.matches(SKIPPED)) walk(element);
      edges.push(element);
    }
  };
  walk(document.body);
  // Pages that cut text by length leave half emoji behind, and Firestore
  // refuses to store half a surrogate pair. The replacement is as long.
  return { text: parts.join("").toWellFormed(), runs };
}

/** Whether the reader sees the text on the two sides of an edge apart. */
function separatesText(element: Element): boolean {
  if (!element.checkVisibility()) return false; // no box, so no edge
  if (element.localName === "br") return true;
  const { display, float } = getComputedStyle(element);
  // A drop cap floats next to the rest of its word. The parts of a formula are
  // boxes ("block math") in one line.
  return float === "none" && !/inline|ruby|math/.test(display);
}

/** Whether text directly inside the element is visible. */
function isTextRendered(element: Element): boolean {
  if (element.matches(HIDES_OWN_TEXT)) return false;
  // The names Chrome 114 knows; the newer ones it would ignore.
  if (element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
    return true;

  // `display: contents` has no box, which reads as hidden, but shows its text.
  const { display, visibility } = getComputedStyle(element);
  if (display !== "contents" || visibility !== "visible") return false;
  let box = element.parentElement;
  while (box && getComputedStyle(box).display === "contents")
    box = box.parentElement;
  return box !== null && box.checkVisibility({ checkOpacity: true });
}

/**
 * Describes a range by the text the reader sees, or returns null when it holds
 * no indexed text. `exact` is as long as the range: the caller checks the
 * limit.
 */
export function describeRange(
  range: Range,
  index: TextIndex
): CommentAnchor | null {
  const { text } = index;
  const span = spanOf(range, index);
  if (!span) return null;
  const [start, end] = span;
  return {
    exact: cut(text, start, end),
    prefix: cut(text, Math.max(0, start - CONTEXT_LENGTH), start),
    suffix: cut(text, end, end + CONTEXT_LENGTH),
    path: pathTo(runAt(index, start).node.parentElement!),
  };
}

/**
 * The last character that describeRange would quote. The range itself can end
 * anywhere after it, even in the next paragraph.
 */
export function lastCharacter(range: Range, index: TextIndex): Range | null {
  const span = spanOf(range, index);
  return span && rangeOf(index, span[1] - 1, span[1]);
}

/** Where its text begins and ends in the index, or null when it has none. */
function spanOf(
  range: Range,
  index: TextIndex
): [start: number, end: number] | null {
  const { text } = index;
  let start = offsetOf(index, range.startContainer, range.startOffset);
  let end = offsetOf(index, range.endContainer, range.endOffset);
  // The server trims `exact`. Trimmed here, the space stays in the text around
  // it, where resolveAnchor looks for it.
  if (text[start] === " ") start++;
  if (text[end - 1] === " ") end--;
  return start < end ? [start, end] : null;
}

/** Finds the described text on the page as it is now, or null. */
export function resolveAnchor(
  anchor: CommentAnchor,
  index: TextIndex
): Range | null {
  const { text } = index;
  const { exact, path } = anchor;
  let best: number[] = [];
  let bestScore = -1;
  const searched = exact.slice(0, SEARCHED_LENGTH);
  for (
    let start = text.indexOf(searched), i = 0;
    start !== -1 && i < MOST_LOOKED_AT;
    start = text.indexOf(searched, start + 1), i++
  ) {
    if (!text.startsWith(exact, start)) continue;
    const score = contextScore(text, start, anchor);
    if (score > bestScore) {
      best = [];
      bestScore = score;
    }
    if (score === bestScore) best.push(start);
  }
  if (best.length === 0) return null;

  // Looked up once, instead of comparing the path of every occurrence: a short
  // quote can have thousands.
  const hinted = best.length > 1 ? elementAt(path) : null;
  const hintedStart =
    hinted &&
    best.find((start) => runAt(index, start).node.parentElement === hinted);
  const start = hintedStart ?? best[0];
  return rangeOf(index, start, start + exact.length);
}

function rangeOf(index: TextIndex, start: number, end: number): Range {
  const first = locate(index, start);
  const last = locate(index, end - 1);
  const range = document.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

/** How many characters around the occurrence match, counted outwards. */
function contextScore(
  text: string,
  start: number,
  { exact, prefix, suffix }: CommentAnchor
): number {
  const end = start + exact.length;
  let before = 0;
  while (
    before < prefix.length &&
    prefix[prefix.length - 1 - before] === text[start - 1 - before]
  )
    before++;
  let after = 0;
  while (after < suffix.length && suffix[after] === text[end + after]) after++;
  return before + after;
}

/** `text.slice` without the surrogate pairs that either end would split. */
function cut(text: string, start: number, end: number): string {
  const splitsPair = (at: number) => (text.codePointAt(at - 1) ?? 0) > 0xffff;
  return text.slice(
    splitsPair(start) ? start + 1 : start,
    splitsPair(end) ? end - 1 : end
  );
}

/** How much of the index comes before a DOM position. */
function offsetOf(
  { text, runs }: TextIndex,
  container: Node,
  offset: number
): number {
  const position = document.createRange();
  position.setStart(container, offset);
  const i = lastRun(
    runs,
    (run) => position.comparePoint(run.node, run.from) <= 0
  );
  if (i === -1) return 0;
  const { start, node, from } = runs[i];
  if (node !== container) return runs[i + 1]?.start ?? text.length;
  return start + collapse(node.data.slice(from, offset)).length;
}

/** The DOM position of the character at an index offset. */
function locate(index: TextIndex, at: number): { node: Text; offset: number } {
  const { start, node, from } = runAt(index, at);
  let offset = from + at - start;
  const gaps = /\s{2,}/g; // a single whitespace character shifts nothing
  gaps.lastIndex = from;
  for (const gap of node.data.matchAll(gaps)) {
    if (gap.index >= offset) break;
    offset += gap[0].length - 1;
  }
  return { node, offset };
}

function runAt({ runs }: TextIndex, at: number): Run {
  return runs[lastRun(runs, (run) => run.start <= at)];
}

/** The last run that starts at or before a position, or -1. */
function lastRun(runs: Run[], startsBefore: (run: Run) => boolean): number {
  let low = 0;
  let high = runs.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (startsBefore(runs[middle])) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/**
 * Tags and positions from the body down, like `body>div:2>p:1`. Empty when too
 * long: part of a chain would point at another element.
 */
function pathTo(element: Element): string {
  let path = "";
  for (let el = element; el !== document.body; el = el.parentElement!) {
    let position = 1;
    for (
      let sibling = el.previousElementSibling;
      sibling;
      sibling = sibling.previousElementSibling
    ) {
      if (sibling.localName === el.localName) position++;
    }
    path = `>${el.localName}:${position}${path}`;
  }
  path = `body${path}`;
  return path.length <= MAX_PATH_LENGTH ? path : "";
}

function elementAt(path: string): Element | null {
  const [root, ...steps] = path.split(">");
  if (root !== "body") return null;
  let element: Element = document.body;
  for (const step of steps) {
    const colon = step.lastIndexOf(":"); // `<o:p>` has one in its name
    const tag = step.slice(0, colon);
    const position = Number(step.slice(colon + 1));
    const next = [...element.children].filter((el) => el.localName === tag)[
      position - 1
    ];
    if (!next) return null;
    element = next;
  }
  return element;
}
