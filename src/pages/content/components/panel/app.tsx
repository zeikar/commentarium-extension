import { useState, useEffect, useCallback, useRef } from "react";
import type { PostedMessage } from "@pages/background/bubbles";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import BubbleLayer, { type FocusAnchor } from "../bubbles/layer";
import { isOnFor, useBubbleSettings } from "../bubbles/settings";
import IFrame from "../iframe";
import { toPageUrl } from "../iframe/pageUrl";
import { postToFrame, readFrameMessage } from "./bridge";
import Header from "./header";
import { usePointerDrag } from "./usePointerDrag";
import {
  type PanelRect,
  clampRect,
  defaultRect,
  rectToTransform,
  rectsEqual,
  readStoredRect,
  writeRect,
  writeRectDebounced,
} from "./geometry";

// One array, because the layer looks for the quotes again on every new one.
const NO_ANCHORS: CommentAnchor[] = [];

export default function App() {
  const [pageUrl, setPageUrl] = useState(() => toPageUrl(location.href));
  const pageUrlRef = useRef(pageUrl);

  const [iframeRendered, setIframeRendered] = useState(false);
  const [shown, setShown] = useState(false);
  const [url, setUrl] = useState("");

  const [rect, setRect] = useState<PanelRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const [restored, setRestored] = useState(false);

  const bubbleSettings = useBubbleSettings();
  const on = isOnFor(bubbleSettings, location.hostname);
  const onRef = useRef(on);
  const focusRef = useRef<FocusAnchor>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  // The iframe whose web app is listening. Another page's iframe is another
  // element, so there is nothing to reset when the page changes.
  const [readyIframe, setReadyIframe] = useState<HTMLIFrameElement | null>(
    null
  );
  const [pendingAnchor, setPendingAnchor] = useState<CommentAnchor | null>(
    null
  );
  const [postedAnchors, setPostedAnchors] = useState(NO_ANCHORS);

  // latestRectRef is the synchronous source of truth for geometry — handlers
  // and effects read it instead of the (possibly stale) rect state.
  const latestRectRef = useRef<PanelRect | null>(null);
  const dragStartRectRef = useRef<PanelRect | null>(null);

  // Track current state with ref to prevent unnecessary function recreations
  const shownRef = useRef(shown);

  // Update ref whenever shown state changes
  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  // Every geometry mutation goes through applyRect so latestRectRef stays current.
  const applyRect = useCallback((next: PanelRect) => {
    const clamped = clampRect(next, window.innerWidth, window.innerHeight);
    latestRectRef.current = clamped;
    setRect(clamped);
  }, []);

  // Keep stable reference to updatePage function with empty deps
  const updatePage = useCallback((newUrl: string) => {
    if (!iframeRendered) {
      setIframeRendered(true);
    }
    setShown((prevShown) => !prevShown);
    setUrl(newUrl);
  }, []);

  const openPanel = useCallback((anchor?: CommentAnchor) => {
    setIframeRendered(true);
    setShown(true);
    setUrl(location.href);
    if (anchor) setPendingAnchor(anchor);
  }, []);

  // Hands the quote to the comment form. In an effect, because opening the
  // panel may have replaced the iframe that was ready, and the quote must not
  // end up on the page that one shows.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!pendingAnchor || !shown) return;
    if (!iframe?.contentWindow || iframe !== readyIframe) return;
    // The form's editor can take the keyboard focus only if the iframe already
    // has it. The panel may still be sliding in, and scrolling it into view
    // would move the page.
    iframe.focus({ preventScroll: true });
    postToFrame(iframe.contentWindow, {
      type: "commentarium.host.compose",
      anchor: pendingAnchor,
    });
    setPendingAnchor(null);
  }, [pendingAnchor, shown, readyIframe]);

  useEffect(() => {
    const onFrameMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe?.contentWindow) return;
      const message = readFrameMessage(event, iframe.contentWindow);
      if (message?.type === "commentarium.frame.ready") {
        setReadyIframe(iframe);
      } else if (message?.type === "commentarium.frame.focusAnchor") {
        if (focusRef.current?.(message.anchor)) return;
        postToFrame(iframe.contentWindow, {
          type: "commentarium.host.anchorMissing",
        });
      }
    };
    window.addEventListener("message", onFrameMessage);
    return () => window.removeEventListener("message", onFrameMessage);
  }, []);

  useEffect(() => {
    onRef.current = on;
    // The layer only hides them, so they would be back when it is on again.
    if (!on) setPostedAnchors(NO_ANCHORS);
  }, [on]);

  // The only place where the content script notices navigation. Sites that
  // replace the page without loading a new one don't start it again.
  useEffect(() => {
    const onNavigate = () => {
      const newPageUrl = toPageUrl(location.href);
      if (newPageUrl === pageUrlRef.current) return;
      pageUrlRef.current = newPageUrl;
      setPageUrl(newPageUrl);
      setPendingAnchor(null);
      setPostedAnchors(NO_ANCHORS);
      // A closed panel follows when it is opened: until then nobody asked for
      // this page's comments.
      if (shownRef.current) setUrl(location.href);
    };
    window.navigation.addEventListener("currententrychange", onNavigate);
    return () => {
      window.navigation.removeEventListener("currententrychange", onNavigate);
    };
  }, []);

  // Message listener always references latest state through ref
  const messageListener = useCallback((msg: any, sender: any) => {
    if (__DEV__) console.log("content view message received", msg, sender);
    if (msg.type === "toggle") {
      updatePage(msg.url);
    } else if (msg.type === "commentarium.bubbles.posted") {
      const { pageUrl, anchor }: PostedMessage = msg;
      // It may be late: the user can have moved on or switched off since.
      if (pageUrl === pageUrlRef.current && onRef.current) {
        setPostedAnchors((posted) => [...posted, anchor]);
      }
    }
  }, []); // Empty dependency array

  useEffect(() => {
    if (__DEV__) console.log("content view loaded");

    // Register the event listener only once
    chrome.runtime.onMessage.addListener(messageListener);

    // Cleanup function
    return () => {
      chrome.runtime.onMessage.removeListener(messageListener);
    };
  }, []); // Empty dependency array - only runs on mount/unmount

  // Restore persisted rect (or fall back to default) on mount.
  useEffect(() => {
    const restore = async () => {
      const stored = await readStoredRect();
      applyRect(stored ?? defaultRect(window.innerWidth, window.innerHeight));
      setRestored(true);
      // Persist only when a stored rect existed AND clamping changed it.
      if (
        stored &&
        latestRectRef.current &&
        !rectsEqual(stored, latestRectRef.current)
      ) {
        writeRect(latestRectRef.current);
      }
    };
    restore();
  }, [applyRect]);

  // Re-clamp on viewport change; reads the ref, never state.
  useEffect(() => {
    const onResize = () => {
      const latest = latestRectRef.current;
      if (!latest) return;
      applyRect(latest);
      const corrected = latestRectRef.current;
      if (corrected) writeRectDebounced(corrected);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [applyRect]);

  const headerDrag = usePointerDrag({
    onStart: () => {
      setDragging(true);
      dragStartRectRef.current = latestRectRef.current;
    },
    onMove: ({ dx, dy }) => {
      const start = dragStartRectRef.current;
      if (!start) return;
      applyRect({ ...start, x: start.x + dx, y: start.y + dy });
    },
    onEnd: () => {
      setDragging(false);
      const latest = latestRectRef.current;
      if (latest) writeRect(latest);
    },
  });

  const resizeDrag = usePointerDrag({
    onStart: () => {
      setDragging(true);
      dragStartRectRef.current = latestRectRef.current;
    },
    onMove: ({ dx, dy }) => {
      const start = dragStartRectRef.current;
      if (!start) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const startRight = start.x + start.w;
      // Clamp size for the current viewport, then anchor the right edge so
      // clamping at min/max width never moves the right side.
      const sized = clampRect(
        { x: start.x, y: start.y, w: start.w - dx, h: start.h + dy },
        vw,
        vh,
      );
      const w = sized.w;
      // Anchor the TOP edge: cap height to space below start.y so applyRect's
      // internal clampRect cannot shift y upward. Only the bottom edge moves.
      const h = Math.min(sized.h, vh - start.y);
      applyRect({ x: startRight - w, y: start.y, w, h });
    },
    onEnd: () => {
      setDragging(false);
      const latest = latestRectRef.current;
      if (latest) writeRect(latest);
    },
  });

  const className =
    "commentarium-view" +
    (shown ? " open" : "") +
    (dragging ? " dragging" : "") +
    (!restored ? " restoring" : "");

  const style = rect
    ? {
        width: rect.w,
        height: rect.h,
        transform: rectToTransform(rect, shown, window.innerWidth),
      }
    : undefined;

  return (
    <>
      <div className={className} style={style}>
        <Header
          settings={bubbleSettings}
          shown={shown}
          onClick={() => setShown(false)}
          onDragPointerDown={headerDrag.onPointerDown}
        />
        {iframeRendered && <IFrame url={url} iframeRef={iframeRef} />}
        <div className="commentarium-resize-handle" {...resizeDrag} />
      </div>
      <BubbleLayer
        pageUrl={pageUrl}
        on={on}
        onOpenPanel={openPanel}
        postedAnchors={postedAnchors}
        focusRef={focusRef}
      />
    </>
  );
}
