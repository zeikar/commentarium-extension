import {
  type ComponentType,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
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
  onOpenPanel,
  focusRef,
}: BubbleLayerProps) {
  const { comments, config } = usePageBubbles(pageUrl, on);
  const quoting = useMemo(
    () => comments.filter(({ anchor }) => anchor),
    [comments]
  );
  const crowds = useCrowds(quoting);
  const Stage = useStage(quoting.length > 0);

  useImperativeHandle(focusRef, () => focusAnchor, []);

  if (!Stage || !config || crowds.length === 0) return null;
  return (
    <Stage
      crowds={crowds}
      openCount={config.openCount}
      quiet={quiet}
      onOpenPanel={onOpenPanel}
    />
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

const NOBODY: Crowd[] = [];

/** Finds the quoted sentences and marks them, again whenever the page changes. */
function useCrowds(comments: BubbleComment[]): Crowd[] {
  const [found, setFound] = useState({ comments, crowds: NOBODY });
  const latest = useRef(comments);
  const pendingPass = useRef<number>();
  const lastPassMs = useRef(0);

  // The first request sets the time and later ones don't move it. A page that
  // never stops changing would otherwise put the pass off for good.
  const requestPass = useCallback(() => {
    pendingPass.current ??= window.setTimeout(() => {
      pendingPass.current = undefined;
      const startedAt = performance.now();
      const crowds = findCrowds(latest.current);
      markSentences(crowds);
      setFound({ comments: latest.current, crowds });
      lastPassMs.current = performance.now() - startedAt;
    }, Math.max(PASS_DELAY_MS, PASS_REST_FACTOR * lastPassMs.current));
  }, []);

  useEffect(() => {
    latest.current = comments;
    if (comments.length > 0) requestPass();
  }, [comments, requestPass]);

  // Most pages have nothing to mark. They are not watched and never scanned.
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
  return found.comments === comments ? found.crowds : NOBODY;
}

function markSentences(crowds: Crowd[]): void {
  const dark = new Set(crowds.filter(({ range }) => isOnDark(range)));
  const rangesOf = (some: Crowd[]) => some.map(({ range }) => range);
  setHighlight("commentarium-quote-dark", rangesOf([...dark]));
  setHighlight(
    "commentarium-quote",
    rangesOf(crowds.filter((crowd) => !dark.has(crowd)))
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
