import type { ColorName } from "./creatureShapes";

// Styled in the page-level style.scss.
export type HighlightName =
  | "commentarium-quote"
  | "commentarium-quote-dark"
  | "commentarium-quote-focus"
  | "commentarium-trail"
  | "commentarium-trail-dark"
  | `commentarium-says-${ColorName}`;

/**
 * Marks exactly these ranges and nothing else under that name, without
 * touching the page's DOM. An empty list clears the mark.
 *
 * The page's scripts can read all of it. So a quote that the user just posted
 * is not marked before it comes back from the server with everyone else's: a
 * mark of its own would tell the page which comment its visitor wrote.
 */
export function setHighlight(name: HighlightName, ranges: Range[]): void {
  if (!CSS.highlights) return;
  if (ranges.length === 0) {
    CSS.highlights.delete(name);
    return;
  }
  const old = CSS.highlights.get(name);
  // Setting it again would paint the page again.
  if (old?.size === ranges.length && ranges.every((r) => old.has(r))) return;

  const highlight = new Highlight(...ranges);
  // At equal priority the one set last is on top, so marking the quotes again
  // would cover the focused one.
  highlight.priority = name === "commentarium-quote-focus" ? 1 : 0;
  CSS.highlights.set(name, highlight);
}

/** Whether the text is light there, and so the page behind it dark. */
export function isOnDark({ startContainer }: Range): boolean {
  // Links have colors of their own.
  const text = startContainer.parentElement!.closest(":not(a, a *)")!;
  const { color } = getComputedStyle(text);
  const [a, b, c] = (color.match(/[\d.]+/g) ?? [0, 0, 0]).map(Number);
  if (/^ok/.test(color)) return a > 0.65;
  if (/^l/.test(color)) return a > 60;
  const lightness = 0.21 * a + 0.72 * b + 0.07 * c;
  return lightness > (color.startsWith("rgb") ? 0.55 * 255 : 0.55);
}
