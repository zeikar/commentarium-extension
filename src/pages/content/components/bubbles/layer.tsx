import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import { buildTextIndex, resolveAnchor } from "./anchor";
import { setHighlight } from "./highlights";
import { shadowRoot } from "./shadowHost";
import { usePageBubbles } from "./usePageBubbles";

const PASS_DELAY_MS = 1000;
const FLASH_MS = 2000;

const OWN_ROOTS = "#commentarium-content-view-root, #commentarium-bubbles-root";

/** Scrolls to a quoted sentence. False when it is not on the page. */
export type FocusAnchor = (anchor: CommentAnchor) => boolean;

interface BubbleLayerProps {
  pageUrl: string;
  on: boolean; // the settings, for this site
  onOpenPanel: (anchor?: CommentAnchor) => void;
  postedAnchors: CommentAnchor[]; // what the user quoted since the page loaded
  focusRef: React.Ref<FocusAnchor>;
}

/**
 * What the extension shows on the page itself. Also the only writer of
 * highlights, so that a mark always belongs to something it knows.
 */
export default function BubbleLayer({
  pageUrl,
  on,
  postedAnchors,
  focusRef,
}: BubbleLayerProps) {
  const { comments } = usePageBubbles(pageUrl, on);

  const anchors = useMemo(() => {
    if (!on) return [];
    return [
      ...comments.flatMap(({ anchor }) => anchor ?? []),
      ...postedAnchors,
    ];
  }, [on, comments, postedAnchors]);
  useSentenceMarks(anchors);

  useImperativeHandle(focusRef, () => focusAnchor, []);

  return createPortal(null, shadowRoot);
}

/** Keeps the quoted sentences marked while the page changes under them. */
function useSentenceMarks(anchors: CommentAnchor[]) {
  const latest = useRef(anchors);
  const pendingPass = useRef<number>();

  // The first request sets the time and later ones don't move it. A page that
  // never stops changing would otherwise put the pass off for good.
  const requestPass = useCallback(() => {
    pendingPass.current ??= window.setTimeout(() => {
      pendingPass.current = undefined;
      const index = buildTextIndex();
      const ranges = latest.current.map((a) => resolveAnchor(a, index));
      setHighlight(
        "commentarium-quote",
        ranges.filter((range) => range !== null)
      );
    }, PASS_DELAY_MS);
  }, []);

  useEffect(() => {
    latest.current = anchors;
    if (anchors.length > 0) requestPass();
  }, [anchors, requestPass]);

  // Most pages have nothing to mark. They are not watched and never scanned.
  const hasAnchors = anchors.length > 0;
  useEffect(() => {
    if (!hasAnchors) return;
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
      setHighlight("commentarium-quote", []);
    };
  }, [hasAnchors, requestPass]);
}

function isOwnChange({ target }: MutationRecord): boolean {
  const element = target instanceof Element ? target : target.parentElement;
  return !!element?.closest(OWN_ROOTS);
}

let flash: number | undefined;

const focusAnchor: FocusAnchor = (anchor) => {
  const range = resolveAnchor(anchor, buildTextIndex());
  if (!range) return false;

  // Only elements can be scrolled to through every scroller around them. The
  // sentence may be far from the middle of a long one, hence the second step.
  // Instant, or the second would measure before the first has moved.
  range.startContainer.parentElement?.scrollIntoView({
    behavior: "instant",
    block: "center",
  });
  const { top, height } = range.getBoundingClientRect();
  window.scrollBy({
    behavior: "instant",
    top: top + height / 2 - window.innerHeight / 2,
  });

  window.clearTimeout(flash);
  setHighlight("commentarium-quote-focus", [range]);
  flash = window.setTimeout(
    () => setHighlight("commentarium-quote-focus", []),
    FLASH_MS
  );
  return true;
};
