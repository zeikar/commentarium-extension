import { buildTextIndex, resolveAnchor } from "./anchor";
import type { PageComment } from "./usePageBubbles";

/** The comments on one sentence, or one on the page as a whole. */
export interface Crowd {
  id: string; // of the first comment
  comments: PageComment[]; // as the server sorts them
  range: Range | null; // null for the whole page
}

/**
 * Finds the sentences on the page as it is now, in the order of their first
 * comments. A comment whose sentence is not there is left out. After them come
 * the first few about the whole page, and those that the reader just posted.
 */
export function findCrowds(
  comments: PageComment[],
  cornerCount: number
): Crowd[] {
  const onThePage = comments.filter(({ anchor }) => !anchor);
  return [
    ...findSentences(comments.filter(({ anchor }) => anchor)),
    ...onThePage
      .filter(({ isPosted }, i) => isPosted || i < cornerCount)
      .map((comment) => ({ id: comment.id, comments: [comment], range: null })),
  ];
}

function findSentences(comments: PageComment[]): Crowd[] {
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

/** Whether nobody but the reader knows of it. */
export function isNew({ comments }: Crowd): boolean {
  return comments.every(({ isPosted }) => isPosted);
}

function isSame(a: Range, b: Range): boolean {
  return (
    a.startContainer === b.startContainer &&
    a.startOffset === b.startOffset &&
    a.endContainer === b.endContainer &&
    a.endOffset === b.endOffset
  );
}
