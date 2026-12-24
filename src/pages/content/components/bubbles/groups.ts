import type { BubbleComment } from "@pages/background/bubbles/api";
import { buildTextIndex, resolveAnchor } from "./anchor";

/** The comments on one sentence, or one on the page as a whole. */
export interface Crowd {
  id: string; // of the first comment
  comments: BubbleComment[]; // as the server sorts them
  range: Range | null; // null for the whole page
}

/**
 * Finds the sentences on the page as it is now, in the order of their first
 * comments. A comment whose sentence is not there is left out. After them come
 * the first few about the whole page.
 */
export function findCrowds(
  comments: BubbleComment[],
  cornerCount: number
): Crowd[] {
  const onThePage = comments.filter(({ anchor }) => !anchor);
  return [
    ...findSentences(comments.filter(({ anchor }) => anchor)),
    ...onThePage
      .slice(0, cornerCount)
      .map((comment) => ({ id: comment.id, comments: [comment], range: null })),
  ];
}

function findSentences(comments: BubbleComment[]): Crowd[] {
  // The page's text is only read if there is something to find in it.
  if (comments.length === 0) return [];
  const index = buildTextIndex();
  const crowds: (Crowd & { range: Range })[] = [];
  for (const comment of comments) {
    const range = resolveAnchor(comment.anchor!, index);
    if (!range) continue;
    const crowd = crowds.find((other) => isSame(other.range, range));
    if (crowd) crowd.comments.push(comment);
    else crowds.push({ id: comment.id, comments: [comment], range });
  }
  return crowds;
}

function isSame(a: Range, b: Range): boolean {
  return (
    a.startContainer === b.startContainer &&
    a.startOffset === b.startOffset &&
    a.endContainer === b.endContainer &&
    a.endOffset === b.endOffset
  );
}
