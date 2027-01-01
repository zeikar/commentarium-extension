import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Outline } from "./bubble";
import type { Box } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import Creature from "./creature";
import { creatureFor } from "./creatureShapes";
import { scaled } from "./crew";
import { followPointer } from "./gaze";
import { isOnDark } from "./highlights";
import { shadowRoot } from "./shadowHost";
import { paperUnder } from "./survey";

export const NOBODY = "nobody yet"; // instead of a comment's ID. It is an "egg"
export const SCALE = 1.1;
export const EDGE = 4; // px, from the edges of the window
const BUBBLE: BubbleSize = {
  kind: "voice",
  width: 92,
  height: 34,
  innerWidth: 70,
};
const APART = 22; // px, from the creature to its bubble
const TAIL = 10; // px of that
const BELOW = 4; // px, for its fists should not be on the letters

export interface SelectionButtonProps {
  end: Range; // the last character of the selection
  onClick: () => void;
}

/**
 * Someone without a color yet, who hangs from the end of the selected words and
 * asks for a comment on them. Under them, for the page's own menu for a
 * selection mostly opens above.
 */
export default function SelectionButton({
  end,
  onClick,
}: SelectionButtonProps) {
  const [isHovered, setIsHovered] = useState(false);
  const { pose, left, top, bubble } = useMemo(
    () => placeAt(end.getBoundingClientRect()),
    [end]
  );
  useEffect(() => followPointer(shadowRoot), []);

  const words = end.startContainer.parentElement!;
  const isLeft = bubble.left < 0;
  return createPortal(
    <div
      className={isOnDark(words) ? "asker dark" : "asker"}
      style={{ left, top, "--paper": paperUnder(words) } as CSSProperties}
      // The selection would be gone, and the reader wants to see what of.
      onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
    >
      <Creature
        commentId={NOBODY}
        isBlank
        label="Comment on the selected text"
        pose={pose}
        scale={SCALE}
        left={0}
        top={0}
        state={isHovered ? "startled" : "listening"}
        onClick={onClick}
      >
        <span
          className="bubble voice over-words"
          style={{
            left: bubble.left,
            top: bubble.top,
            width: BUBBLE.width,
            height: BUBBLE.height,
          }}
        >
          <Outline
            size={BUBBLE}
            tail={{
              x: isLeft ? BUBBLE.width + TAIL : -TAIL,
              y: BUBBLE.height * 0.6,
            }}
          />
          <span className="slot">Comment</span>
        </span>
      </Creature>
    </div>,
    shadowRoot
  );
}

/** Above the words only where there is no room below them. */
export function standAt(end: Box) {
  const { shape } = creatureFor(NOBODY);
  const { innerHeight } = window;
  const { clientWidth } = document.documentElement;
  const hanging = scaled(shape, "hang", SCALE);
  const pose =
    end.bottom + BELOW + hanging.height < innerHeight ? "hang" : "stand";
  const { width, height } = scaled(shape, pose, SCALE);

  const right = Math.min(end.right + 2, clientWidth - EDGE);
  const left = Math.max(EDGE, right - width);
  const top = pose === "hang" ? end.bottom + BELOW : end.top - height;
  // The end of a long selection can be out of sight.
  const inSight = Math.max(EDGE, Math.min(top, innerHeight - height));
  const box: Box = {
    left,
    top: inSight,
    right: left + width,
    bottom: inSight + height,
  };
  return { pose, box } as const;
}

function placeAt(end: Box) {
  const { pose, box } = standAt(end);
  const { clientWidth } = document.documentElement;
  const width = box.right - box.left;
  const hasRoom = box.right + APART + BUBBLE.width + EDGE < clientWidth;
  return {
    pose,
    left: box.left,
    top: box.top,
    bubble: {
      left: hasRoom ? width + APART : -APART - BUBBLE.width,
      top: pose === "hang" ? 14 : 2,
    },
  } as const;
}
