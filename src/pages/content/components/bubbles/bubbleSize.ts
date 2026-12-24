import {
  type BubbleContent,
  type BubbleKind,
  kindOf,
  sizeAround,
  splitShouts,
} from "./bubbleShape";
import { creatureFor, FACE_SCALE, SHAPES } from "./creatureShapes";

const MAX_LINES = 4; // of a long text, until the reader asks for the rest
// Around a list, and for the line below it that says how many are further down.
const LIST_PADDING = 22;
const FURTHER_HEIGHT = 17;

export interface BubbleSize {
  kind: BubbleKind;
  width: number;
  height: number;
  innerWidth: number; // of the words or the list
  cut?: string; // what is shown of a long text
  further?: number; // how many of a list are out of sight
}

const WIDTHS = [380, 250, 215, 185, 155, 130, 108];
const BLOCK_WIDTHS = [250, 232, 214, 300];
const LIST_WIDTHS = [276, 244, 226];

/** The sizes to choose from for a place with this much height. */
export function bubbleSizes(
  content: BubbleContent,
  root: ParentNode,
  maxHeight: number
): BubbleSize[] {
  if ("list" in content) {
    return [1, 0.75, 0.55, 0.4].flatMap((share) =>
      LIST_WIDTHS.map((width) =>
        measureBubble(content, width, root, maxHeight * share)
      )
    );
  }
  const widths = kindOf(content) === "block" ? BLOCK_WIDTHS : WIDTHS;
  const sizes: BubbleSize[] = [];
  for (const width of "hush" in content ? [60] : widths) {
    const size = measureBubble(content, width, root);
    const isSame = (other: BubbleSize) =>
      Math.abs(other.width - size.width) < 4 && other.height === size.height;
    if (!sizes.some(isSame)) sizes.push(size);
  }
  return sizes;
}

/**
 * How big the bubble is for its content, with lines of up to `maxWidth`. A list
 * also ends between two comments before `maxHeight`. The words are laid out
 * unseen in this root, so the font has to be there already (voice.ts).
 */
export function measureBubble(
  content: BubbleContent,
  maxWidth: number,
  root: ParentNode,
  maxHeight = Infinity
): BubbleSize {
  const kind = kindOf(content);
  const bubble = element("div", `bubble measured ${kind}`);
  root.append(bubble);
  try {
    return "list" in content
      ? { kind, ...measureList(content.list, bubble, maxWidth, maxHeight) }
      : { kind, ...measureText(content, kind, bubble, maxWidth) };
  } finally {
    bubble.remove();
  }
}

type Measured = Omit<BubbleSize, "kind">;

function measureText(
  content: Exclude<BubbleContent, { list: unknown }>,
  kind: BubbleKind,
  bubble: HTMLElement,
  maxWidth: number
): Measured {
  const hush = "hush" in content;
  const words = element(hush ? "button" : "div", "text", "…");
  words.style.maxWidth = `${maxWidth}px`;
  bubble.append(words);
  let cut: string | undefined;
  if (!hush) {
    fill(words, content.text);
    if (kind === "block" && !content.whole) cut = cutToFit(words, content.text);
    if (content.label) words.append(element("small", "", content.label));
  }

  const box = words.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(words);
  // A line's box is taller than its letters.
  const lines = [...range.getClientRects()]
    .filter(({ width }) => width > 1)
    .map(({ left, right, top, bottom }) => ({
      left,
      right,
      top: top + 2,
      bottom: bottom - 2,
    }));
  const left = Math.min(box.right, ...lines.map((line) => line.left));
  const right = Math.max(left, ...lines.map((line) => line.right));
  const { top, bottom } = box;
  return {
    ...sizeAround({ left, top, right, bottom }, lines, kind),
    innerWidth: Math.ceil(right - left) + 1,
    cut,
  };
}

/** As many of the words as fit, or undefined when all of them do. */
function cutToFit(words: HTMLElement, text: string): string | undefined {
  const most = MAX_LINES * parseFloat(getComputedStyle(words).lineHeight);
  if (words.offsetHeight <= most) return undefined;
  // Characters as the reader counts them, so that no emoji is cut in two.
  const characters = [...new Intl.Segmenter().segment(text)];
  const cutTo = (count: number) => {
    const start = text.slice(0, characters[count].index);
    // Back to the end of a word, if the language has spaces and it is near.
    const cut = `${start.replace(/[\s.,…。、،]*(\s\S{0,20})?$/, "")}…`;
    fill(words, cut);
    words.append(" ", element("button", "more", "more"));
    return cut;
  };
  let [fits, tooMany] = [0, characters.length - 1];
  while (tooMany - fits > 1) {
    const count = (fits + tooMany) >> 1;
    cutTo(count);
    if (words.offsetHeight <= most) fits = count;
    else tooMany = count;
  }
  return cutTo(fits);
}

// The same elements as in bubble.tsx.
function fill(words: HTMLElement, text: string): void {
  words.replaceChildren(
    ...splitShouts(text).map((part, i) =>
      i % 2 ? element("b", "loud", part) : part
    )
  );
}

function measureList(
  comments: { id: string; text: string }[],
  bubble: HTMLElement,
  width: number,
  maxHeight: number
): Measured {
  const list = element("ul", "list");
  list.style.width = `${width}px`;
  for (const { id, text } of comments) {
    const face = element("span", "face");
    const { height } = SHAPES[creatureFor(id).shape];
    face.style.height = `${height * FACE_SCALE}px`;
    const row = element("li", "");
    row.append(face, element("span", "", text));
    list.append(row);
  }
  bubble.append(list);

  const bottoms = [...list.children].map(
    (row) => (row as HTMLElement).offsetTop + (row as HTMLElement).offsetHeight
  );
  const heightOf = (rows: number) =>
    bottoms[rows - 1] +
    LIST_PADDING +
    (rows < comments.length ? FURTHER_HEIGHT : 0);
  let rows = comments.length;
  while (rows > 1 && heightOf(rows) > maxHeight) rows--;
  return {
    width: width + LIST_PADDING,
    height: heightOf(rows),
    innerWidth: width,
    further: comments.length - rows,
  };
}

function element(tag: string, className: string, text = ""): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  made.append(text);
  return made;
}
