import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { BubblePlace } from "./bubblePlacement";
import { Outline } from "./bubble";
import Creature from "./creature";
import type { Slot } from "./crew";
import type { Director } from "./director";
import { isOnDark } from "./highlights";
import { KEEPER_ID } from "./perch";
import SeenButton from "./seenButton";
import { setOnEverywhere, setOnSite, setQuiet, siteOf } from "./settings";
import { shadowRoot } from "./shadowHost";
import { paperUnder } from "./survey";
import { type Mode, useKeeperMode } from "./useKeeperMode";

const WIDTH = 236; // px, of its bubble
const PADDING = [16, 12]; // px, left and right of the words, and above and below
const STARTLED_MS = 500;
const FAREWELL_MS = 6000;

interface KeeperProps {
  slot: Slot;
  commentCount: number;
  introduced: boolean;
  director: Director;
  onOpenPanel: () => void;
  onFarewell: (farewell: ReactNode) => void;
}

/**
 * The one creature that belongs to no comment. It says how many there are on
 * the page, and has the switches for all of them.
 */
export default function Keeper(props: KeeperProps) {
  const { slot, commentCount, introduced, director } = props;
  const element = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const { mode, toggle, onPlaced, handlers } = useKeeperMode(
    element,
    introduced
  );
  const [isStartled, startle] = useStartle();
  const { pose, scale, box, fromLeft } = slot;
  const count = `${commentCount} comment${commentCount === 1 ? "" : "s"}`;

  return createPortal(
    <div
      ref={element}
      className={isOnDark(document.body) ? "keeper dark" : "keeper"}
      style={{ "--paper": paperUnder(document.body) } as CSSProperties}
      {...handlers}
    >
      <Creature
        key={pose} // it climbs up again on the other side
        commentId={KEEPER_ID}
        label={`Commentarium: ${count} on this page`}
        pose={pose}
        scale={scale}
        fromLeft={fromLeft}
        left={box.left}
        top={box.top}
        state={
          isStartled ? "startled" : mode === "silent" ? "listening" : "speaking"
        }
        isExpanded={mode === "controls"}
        onClick={() => {
          if (toggle()) startle();
        }}
      />
      {mode !== "silent" && (
        <KeeperBubble
          frontRef={front}
          slot={slot}
          mode={mode}
          director={director}
          onPlaced={onPlaced}
        >
          <p className="voice">
            {commentCount === 1
              ? "A stranger left a comment on this page."
              : `Strangers left ${count} on this page.`}
          </p>
          {mode === "controls" && (
            <Controls {...props} front={front} onWake={startle} />
          )}
          <p className="product">
            Commentarium
            {mode === "controls" && (
              <button onClick={() => props.onOpenPanel()}>Open panel</button>
            )}
          </p>
        </KeeperBubble>
      )}
    </div>,
    shadowRoot
  );
}

/** What it is startled by is over after a moment. */
function useStartle(): [boolean, () => void] {
  const [startledAt, setStartledAt] = useState(0);
  useEffect(() => {
    if (!startledAt) return;
    const timer = window.setTimeout(() => setStartledAt(0), STARTLED_MS);
    return () => window.clearTimeout(timer);
  }, [startledAt]);
  return [startledAt > 0, () => setStartledAt(performance.now())];
}

interface KeeperBubbleProps {
  frontRef: RefObject<HTMLDivElement>; // nothing, but right in front of all of it
  slot: Slot;
  mode: Mode;
  director: Director;
  onPlaced: (hasRoom: boolean) => void;
  children: ReactNode;
}

/** Unseen until its size is known, and with that its place. */
function KeeperBubble({
  frontRef,
  slot,
  mode,
  director,
  onPlaced,
  children,
}: KeeperBubbleProps) {
  const words = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<BubblePlace | null>(null);
  const isAsked = mode === "controls";

  useLayoutEffect(() => {
    const size = {
      kind: "block",
      width: WIDTH,
      height: words.current!.offsetHeight + 2 * PADDING[1],
      innerWidth: WIDTH - 2 * PADDING[0],
    } as const;
    const found = director.openKeeper(size, isAsked);
    setPlace(found);
    onPlaced(!!found);
  }, [slot, isAsked, director, onPlaced]);
  useLayoutEffect(() => () => director.closeKeeper(), [director]);

  const box = place?.box ?? { left: 0, top: 0 };
  const tail = place && { x: place.tip.x - box.left, y: place.tip.y - box.top };
  const area = {
    left: box.left,
    top: box.top,
    width: WIDTH,
    height: place?.size.height,
  };
  return (
    <>
      <div
        className={
          "bubble block" +
          (place ? "" : " measured") +
          (place?.covers ? " over-words" : "")
        }
        role="group"
        aria-label="Commentarium on this page"
        style={{
          ...area,
          transformOrigin: tail ? `${tail.x}px ${tail.y}px` : undefined,
        }}
      >
        {place && <Outline size={place.size} tail={tail!} />}
        <div
          ref={words}
          className="keeper-words"
          style={{ left: PADDING[0], top: PADDING[1], right: PADDING[0] }}
        >
          {children}
        </div>
      </div>
      {/* For useSight.ts, which must not take the pop-up for the page moving
          the bubble. */}
      <div ref={frontRef} className="keeper-front" style={area} />
    </>
  );
}

type ControlsProps = Pick<KeeperProps, "director" | "onFarewell"> & {
  front: RefObject<HTMLElement>; // of the bubble
  onWake: () => void;
};

function Controls({ front, director, onWake, onFarewell }: ControlsProps) {
  const hide = async (where: string, setOn: (on: boolean) => Promise<void>) => {
    const hadFocus = !!shadowRoot.activeElement;
    await setOn(false);
    onFarewell(
      <Farewell
        where={where}
        hadFocus={hadFocus}
        onUndo={() => setOn(true)}
        onDone={() => onFarewell(null)}
      />
    );
  };
  const { hostname } = location;
  const here = `on ${siteOf(hostname)}`;
  return (
    <>
      <div className="keys">
        <SeenButton
          context={front}
          question="Wake everyone, also on other pages?"
          onClick={() => {
            onWake();
            director.wakeAll();
            return setQuiet(false);
          }}
        >
          Wake everyone
        </SeenButton>
        <SeenButton
          context={front}
          question="Keep everyone quiet, also on other pages?"
          onClick={() => {
            director.quietAll();
            return setQuiet(true);
          }}
        >
          Quiet, please
        </SeenButton>
      </div>
      <p className="gone">
        <span>Want us gone?</span>
        <SeenButton
          context={front}
          question={`Hide on-page comments ${here}?`}
          aria-label="Hide on this site"
          onClick={() => hide(here, (on) => setOnSite(hostname, on))}
        >
          On this site
        </SeenButton>
        {" · "}
        <SeenButton
          context={front}
          question="Hide on-page comments everywhere?"
          aria-label="Hide everywhere"
          onClick={() => hide("everywhere", setOnEverywhere)}
        >
          Everywhere
        </SeenButton>
      </p>
    </>
  );
}

interface FarewellProps {
  where: string;
  hadFocus: boolean;
  onUndo: () => Promise<void>;
  onDone: () => void;
}

/** The last of us on the page: what has happened, and the way back. */
function Farewell(props: FarewellProps) {
  const { where, hadFocus, onUndo, onDone } = props;
  const element = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: number;
    const wait = () => {
      timer = window.setTimeout(() => {
        // Not from under the pointer that is on its way to the button.
        if (element.current!.matches(":hover")) wait();
        else onDone();
      }, FAREWELL_MS);
    };
    wait();
    return () => window.clearTimeout(timer);
  }, []);

  return createPortal(
    <div ref={element} className="farewell" role="status">
      <p>
        Hidden {where}.{" "}
        <SeenButton
          context={element}
          question={`Show on-page comments ${where}?`}
          hasFocus={hadFocus} // for the one that had it is gone
          onClick={onUndo}
        >
          Undo
        </SeenButton>
      </p>
      <small>The menu in the panel brings us back.</small>
    </div>,
    shadowRoot
  );
}
