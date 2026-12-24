import { useCallback, useEffect, useState } from "react";
import type { BubblesAnswer, PostedMessage } from "@pages/background/bubbles";
import type {
  BubbleComment,
  BubblesConfig,
} from "@pages/background/bubbles/api";

export interface PageComment extends BubbleComment {
  /**
   * The reader has written it since the page was loaded. The page's scripts
   * must not find out: for them it only exists from the next load on, when it
   * comes with everyone else's.
   */
  isPosted?: true;
}

export type AddPosted = (posted: PostedMessage) => void;

export interface PageBubbles {
  comments: PageComment[]; // with the reader's new ones at the end
  config?: BubblesConfig; // also there when the page has no comments
}

const NOTHING: PageBubbles = { comments: [] };

/**
 * What the service worker has for this page, asked for once per page view and
 * only while on-page comments are on.
 */
export function usePageBubbles(
  pageUrl: string,
  on: boolean
): PageBubbles & { addPosted: AddPosted } {
  const wanted = on ? pageUrl : "";
  const [loaded, setLoaded] = useState({ page: wanted, bubbles: NOTHING });
  // Dropped while rendering: from an effect it would be one render too late,
  // and that render would show another page's comments, or some after "off".
  if (loaded.page !== wanted) setLoaded({ page: wanted, bubbles: NOTHING });

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    // A tab opened in the background may never be looked at, and then its
    // address has no reason to be sent.
    const load = async () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", load);
      const bubbles = await askWorker(wanted);
      if (current) setLoaded({ page: wanted, bubbles });
    };
    document.addEventListener("visibilitychange", load);
    void load();
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [wanted]);

  const addPosted = useCallback<AddPosted>((posted) => {
    setLoaded((loaded) => {
      const { page, bubbles } = loaded;
      const { comments } = bubbles;
      if (page !== posted.pageUrl) return loaded; // no longer here, or off
      if (comments.some(({ id }) => id === posted.comment.id)) return loaded;
      const comment: PageComment = { ...posted.comment, isPosted: true };
      return {
        page,
        bubbles: { ...bubbles, comments: [...comments, comment] },
      };
    });
  }, []);

  return { ...loaded.bubbles, addPosted };
}

async function askWorker(url: string): Promise<PageBubbles> {
  try {
    const answer: BubblesAnswer = await chrome.runtime.sendMessage({
      type: "commentarium.bubbles.get",
      url,
    });
    const comments = answer.status === "hit" ? answer.comments : [];
    return { comments, config: answer.config };
  } catch (e) {
    // No worker to ask, as after an update of the extension under an open page.
    if (__DEV__) console.log("[bubbles] lookup failed", e);
    return NOTHING;
  }
}
