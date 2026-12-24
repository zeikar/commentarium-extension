import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type {
  BubbleComment,
  CommentAnchor,
} from "@pages/background/bubbles/api";
import { buildTextIndex, resolveAnchor } from "./anchor";
import { type Crowd, findCrowds } from "./groups";
import { isOnDark, setHighlight } from "./highlights";
import type { StageProps } from "./stage";
import { usePageBubbles } from "./usePageBubbles";

const PASS_DELAY_MS = 1000;
// A pass over a very long page blocks it for a while. On one that never rests
// the next pass waits this many times as long, so 5% of the time at most.
const PASS_REST_FACTOR = 20;
const FLASH_MS = 2000;

const OWN_ROOTS = "#commentarium-content-view-root, #commentarium-bubbles-root";

/** Scrolls to a quoted sentence. False when it is not on the page. */
export type FocusAnchor = (anchor: CommentAnchor) => boolean;

interface BubbleLayerProps {
  pageUrl: string;
  on: boolean; // the settings, for this site
  quiet: boolean; // nobody speaks without being asked
  introduced: boolean; // the keeper has said what this is, on some page
  onOpenPanel: (anchor?: CommentAnchor) => void;
  focusRef: React.Ref<FocusAnchor>;
}

/**
 * What the extension shows on the page itself. Also the only writer of
 * highlights, so that a mark always belongs to something it knows.
 */
export default function BubbleLayer({
  pageUrl,
  on,
  quiet,
  introduced,
  onOpenPanel,
  focusRef,
}: BubbleLayerProps) {
  const { comments, config } = usePageBubbles(pageUrl, on);
  const crowds = useCrowds(comments, config?.cornerCount ?? 0);
  const Stage = useStage(comments.length > 0);
  // Stays for a moment when everything else here has gone.
  const [farewell, setFarewell] = useState<ReactNode>(null);
  useEffect(() => {
    if (on) setFarewell(null); // undone, there or in the panel's menu
  }, [on]);

  useImperativeHandle(focusRef, () => focusAnchor, []);

  return (
    <>
      {Stage && config && crowds && (
        <Stage
          crowds={crowds}
          commentCount={comments.length}
          openCount={config.openCount}
          quiet={quiet}
          introduced={introduced}
          onOpenPanel={onOpenPanel}
          onFarewell={setFarewell}
        />
      )}
      {farewell}
    </>
  );
}

/** The part with the creatures. Most pages never need it. */
function useStage(isNeeded: boolean): ComponentType<StageProps> | null {
  const [Stage, setStage] = useState<ComponentType<StageProps> | null>(null);
  useEffect(() => {
    if (!isNeeded) return;
    import("./stage").then(
      (module) => setStage(() => module.default),
      // The extension was updated under an open page, and the file is gone.
      (e) => {
        if (__DEV__) console.log("[bubbles] no stage", e);
      }
    );
  }, [isNeeded]);
  return isNeeded ? Stage : null;
}

/**
 * Finds the quoted sentences and marks them, again whenever the page changes.
 * Null before the first time.
 */
function useCrowds(
  comments: BubbleComment[],
  cornerCount: number
): Crowd[] | null {
  const [found, setFound] = useState<{
    comments: BubbleComment[];
    crowds: Crowd[];
  }>();
  const latest = useRef({ comments, cornerCount });
  const pendingPass = useRef<number>();
  const lastPassMs = useRef(0);

  // The first request sets the time and later ones don't move it. A page that
  // never stops changing would otherwise put the pass off for good.
  const requestPass = useCallback(() => {
    pendingPass.current ??= window.setTimeout(() => {
      pendingPass.current = undefined;
      const startedAt = performance.now();
      const { comments, cornerCount } = latest.current;
      const crowds = findCrowds(comments, cornerCount);
      markSentences(crowds);
      setFound({ comments, crowds });
      lastPassMs.current = performance.now() - startedAt;
    }, Math.max(PASS_DELAY_MS, PASS_REST_FACTOR * lastPassMs.current));
  }, []);

  useEffect(() => {
    latest.current = { comments, cornerCount };
    if (comments.length > 0) requestPass();
  }, [comments, cornerCount, requestPass]);

  // Most pages have no comments. They are not watched and never scanned.
  const hasComments = comments.length > 0;
  useEffect(() => {
    if (!hasComments) return;
    const observer = new MutationObserver((records) => {
      if (!records.every(isOwnChange)) requestPass();
    });
    // Not <body>, which some sites replace (see ../panel/index.tsx).
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    window.addEventListener("resize", requestPass);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", requestPass);
      window.clearTimeout(pendingPass.current);
      pendingPass.current = undefined;
      markSentences([]);
    };
  }, [hasComments, requestPass]);

  // Never those of the page before.
  return found?.comments === comments ? found.crowds : null;
}

function markSentences(crowds: Crowd[]): void {
  const ranges = crowds.flatMap(({ range }) => range ?? []);
  const dark = new Set(
    ranges.filter((range) => isOnDark(range.startContainer.parentElement!))
  );
  setHighlight("commentarium-quote-dark", [...dark]);
  setHighlight(
    "commentarium-quote",
    ranges.filter((range) => !dark.has(range))
  );
}

function isOwnChange({ target }: MutationRecord): boolean {
  const element = target instanceof Element ? target : target.parentElement;
  return !!element?.closest(OWN_ROOTS);
}

let flash: number | undefined;

const focusAnchor: FocusAnchor = (anchor) => {
  const range = resolveAnchor(anchor, buildTextIndex());
  if (!range) return false;

  scrollToMiddle(range);

  window.clearTimeout(flash);
  setHighlight("commentarium-quote-focus", [range]);
  flash = window.setTimeout(
    () => setHighlight("commentarium-quote-focus", []),
    FLASH_MS
  );
  return true;
};

/**
 * Only elements can be scrolled to, and the sentence may be far from the middle
 * of a long one. So after that it is centered in each scroller around it, from
 * the inside out. Instant, or a step would measure before the last has moved.
 */
function scrollToMiddle(range: Range): void {
  const behavior = "instant";
  const parent = range.startContainer.parentElement;
  parent?.scrollIntoView({ behavior, block: "center" });

  const center = (scroller: Element | Window, middle: number) => {
    const { top, height } = range.getBoundingClientRect();
    scroller.scrollBy({ behavior, top: top + height / 2 - middle });
  };
  // Does nothing to the elements that don't scroll. The scrolling element
  // stands for the window, whose middle is not that element's.
  for (
    let element = parent;
    element && element !== document.scrollingElement;
    element = element.parentElement
  ) {
    const { top, height } = element.getBoundingClientRect();
    center(element, top + height / 2);
  }
  center(window, window.innerHeight / 2);
}
