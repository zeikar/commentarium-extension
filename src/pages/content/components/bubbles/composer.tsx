import {
  type CSSProperties,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import { frameAddress } from "../iframe/pageUrl";
import { postToFrame, readFrameMessage } from "../panel/bridge";
import { Outline } from "./bubble";
import type { Box, Point } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import Creature from "./creature";
import { followPointer } from "./gaze";
import { isOnDark } from "./highlights";
import { EDGE, NOBODY, SCALE, standAt } from "./selectionButton";
import { shadowRoot } from "./shadowHost";
import { paperUnder } from "./survey";

const WIDTH = 360; // px
const HEIGHT = 300;
const NARROWEST = 260;
const PADDING = 14; // px, from the outline to the iframe
const APART = 20; // px, from the creature to its bubble
const TOOLS = 12; // px that the close button sticks out at the top

export interface ComposerProps {
  pageUrl: string;
  anchor: CommentAnchor;
  end: Range; // the last character of the sentence
  panel?: Box; // where it is, while it is open. It is over everything here
  onClose: () => void;
}

/**
 * The one who asked for a comment listens to it. The form is the web app's, in
 * an iframe, as in the panel: the page could read every key that is pressed in
 * a field of ours.
 *
 * It only closes when the reader closes it, not when the comment is posted. The
 * page would see that, and learn that its visitor wrote the new one.
 */
export default function Composer({
  pageUrl,
  anchor,
  end,
  panel,
  onClose,
}: ComposerProps) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  // Where the sentence was. It stays there, so that a draft never scrolls away.
  const [sentence] = useState(() => end.getBoundingClientRect());
  const { isDark, paper } = useMemo(() => {
    const words = end.startContainer.parentElement!;
    return { isDark: isOnDark(words), paper: paperUnder(words) };
  }, [end]);
  useRenderOnResize();
  useEffect(() => followPointer(shadowRoot), []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const contentWindow = iframe.current?.contentWindow;
      if (!contentWindow) return;
      const message = readFrameMessage(event, contentWindow);
      if (message?.type !== "commentarium.frame.ready") return;
      // Its editor can take the focus only if the iframe already has it.
      iframe.current!.focus({ preventScroll: true });
      postToFrame(contentWindow, { type: "commentarium.host.compose", anchor });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [anchor]);

  const { pose, box } = standAt(sentence);
  const { size, left, top, tail } = placeBubble(box, panel);
  return createPortal(
    <div
      className={isDark ? "composer settled dark" : "composer settled"}
      role="dialog"
      aria-label="Comment on the selected text"
      style={{ "--paper": paper } as CSSProperties}
    >
      <Creature
        commentId={NOBODY}
        isBlank
        label="Write a comment"
        pose={pose}
        scale={SCALE}
        left={box.left}
        top={box.top}
        state="listening"
        onClick={() => iframe.current!.focus({ preventScroll: true })}
      />
      <div
        className="bubble block over-words"
        style={{
          left,
          top,
          width: size.width,
          height: size.height,
          transformOrigin: `${tail.x}px ${tail.y}px`,
        }}
      >
        <Outline size={size} tail={tail} />
        {!isLoaded && <span className="slot">…</span>}
        <iframe
          ref={iframe}
          title="Comment"
          src={frameAddress(pageUrl, { compose: true })}
          // The page's own policy could otherwise put its full URL in Referer.
          referrerPolicy="strict-origin"
          style={{
            left: PADDING,
            top: PADDING,
            width: size.innerWidth,
            height: size.height - 2 * PADDING,
          }}
          onLoad={() => setIsLoaded(true)}
        />
        <div className="tools">
          <button className="close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>,
    shadowRoot
  );
}

interface Place {
  size: BubbleSize;
  left: number;
  top: number;
  tail: Point; // its tip, from the corner of the bubble
}

/**
 * Beside the creature, or else over or under it, and always all of it in the
 * window, beside the panel: without its close button nobody could get rid of it.
 */
function placeBubble(creature: Box, panel?: Box): Place {
  const { innerHeight } = window;
  const view = besidePanel(panel);
  const width = Math.min(WIDTH, view.right - view.left - 2 * EDGE);
  const height = Math.min(HEIGHT, innerHeight - 2 * EDGE - TOOLS);
  const size: BubbleSize = {
    kind: "block",
    width,
    height,
    innerWidth: width - 2 * PADDING,
  };
  const inWindow = (left: number, top: number) => ({
    left: clamp(left, view.left + EDGE, view.right - EDGE - width),
    top: clamp(top, EDGE + TOOLS, innerHeight - EDGE - height),
  });
  const middle = {
    x: (creature.left + creature.right) / 2,
    y: (creature.top + creature.bottom) / 2,
  };

  const onRight = creature.right + APART;
  const onLeft = creature.left - APART - width;
  const fitsRight = onRight + width + EDGE <= view.right;
  const isBeside = fitsRight || onLeft - EDGE >= view.left;
  if (isBeside) {
    const at = inWindow(fitsRight ? onRight : onLeft, creature.top - TOOLS);
    const x = fitsRight ? -APART / 2 : width + APART / 2;
    return { size, ...at, tail: { x, y: middle.y - at.top } };
  }
  const isUnder = creature.bottom + APART + height + EDGE <= innerHeight;
  const at = inWindow(
    middle.x - width / 2,
    isUnder ? creature.bottom + APART : creature.top - APART - height
  );
  const y = isUnder ? -APART / 2 : height + APART / 2;
  return { size, ...at, tail: { x: middle.x - at.left, y } };
}

/** The wider side of the panel, unless both are too narrow to write in. */
function besidePanel(panel?: Box): { left: number; right: number } {
  const { clientWidth } = document.documentElement;
  const all = { left: 0, right: clientWidth };
  if (!panel) return all;
  const before = { left: 0, right: panel.left };
  const after = { left: panel.right, right: clientWidth };
  const wider = panel.left >= clientWidth - panel.right ? before : after;
  return wider.right - wider.left >= NARROWEST ? wider : all;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function useRenderOnResize(): void {
  const [, render] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    window.addEventListener("resize", render);
    return () => window.removeEventListener("resize", render);
  }, []);
}
