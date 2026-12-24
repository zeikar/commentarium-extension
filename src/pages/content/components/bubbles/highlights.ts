// Styled in the page-level style.scss.
export type HighlightName = "commentarium-quote" | "commentarium-quote-focus";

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
  const highlight = new Highlight(...ranges);
  // At equal priority the one set last is on top, so marking the quotes again
  // would cover the focused one.
  highlight.priority = name === "commentarium-quote-focus" ? 1 : 0;
  CSS.highlights.set(name, highlight);
}
