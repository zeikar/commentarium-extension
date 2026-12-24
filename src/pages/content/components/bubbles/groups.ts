import type { BubbleComment } from "@pages/background/bubbles/api";
import { buildTextIndex, resolveAnchor } from "./anchor";

/** The comments on one sentence. */
export interface Crowd {
  id: string; // of the first comment
  comments: BubbleComment[]; // as the server sorts them
  range: Range;
}

/**
 * Finds the sentences on the page as it is now, in the order of their first
 * comments. A comment whose sentence is not there is left out.
 */
export function findCrowds(comments: BubbleComment[]): Crowd[] {
  const index = buildTextIndex();
  const crowds: Crowd[] = [];
  for (const comment of comments) {
    const range = comment.anchor && resolveAnchor(comment.anchor, index);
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
