import {
  type CSSProperties,
  type HTMLAttributes,
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";
import Bubble from "./bubble";
import type { Box, Point } from "./bubbleShape";
import Creature, { type CreatureState } from "./creature";
import { creatureFor } from "./creatureShapes";
import type { Director } from "./director";
import { FRONT, headOf, type Slot } from "./crew";
import { isNew } from "./groups";
import { shadowRoot } from "./shadowHost";
import {
  crewFor,
  heard,
  NO_CREW,
  type Say,
  speakerOf,
  type Spot,
} from "./spots";
import type { Stroke } from "./stroke";

const OPENS_AFTER_MS = 190; // the words come right after the fright
const STARTLED_MS = 500;
const ENTRANCE_MS = 1000; // at most, for a crowd or a bubble
const QUOTE_LENGTH = 60; // of a name for screen readers

/**
 * For what the reader has just posted. A page finds text in a closed root with
 * window.find(), and whatever a click can hit with elementsFromPoint(), but
 * nothing that is inert. This React has no such prop yet.
 */
const INERT = { inert: "" } as HTMLAttributes<HTMLElement>;

interface CrowdViewProps {
  spot: Spot;
  director: Director;
  onOpenPanel: () => void;
}

/** The creatures of one sentence, and what they say. */
export default memo(function CrowdView({
  spot,
  director,
  onOpenPanel,
}: CrowdViewProps) {
  const { crowd, say, covered, isDark, paper } = spot;
  const { id, comments } = crowd;
  const { speech } = director;
  const { stroke, slots } = spot.crew ? crewFor(spot, say?.who ?? 0) : NO_CREW;
  // Who has no place, or steps aside for a sidebar.
  const there = slots.filter((_, i) => !covered.slots[i]);
  const missing = comments.length - there.length;
  const last = there.findLast(({ pose }) => pose !== "crowd");
  const isCounted = slots.length <= FRONT || there.length < slots.length;
  const speaker = speakerOf(spot);
  const { isStartled, isOpen } = useFright(say);

  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    director.attach(id, element.current);
    return () => director.attach(id, null);
  }, [director, id]);

  const act = (change: () => void) => {
    change();
    director.emit();
  };
  const close = () => {
    const hadFocus = !!shadowRoot.activeElement?.closest(".bubble");
    act(() => speech.sleep(id));
    // Its button is gone, and the focus would be back at the top of the page.
    if (!hadFocus) return;
    const buttons = element.current!.querySelectorAll<HTMLElement>(".creature");
    buttons[speaker]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={element}
      className={
        "spot" +
        (isDark ? " dark" : "") +
        (say && !say.place && !say.isAsked ? " roused" : "") +
        (isOver(spot.since) ? " settled" : "")
      }
      style={{ "--paper": paper } as CSSProperties}
      role="group"
      aria-label={
        crowd.range
          ? `Comments on “${quoteOf(crowd.range)}”`
          : "Comment about this page"
      }
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !say) return;
        event.preventDefault();
        close();
      }}
      {...(isNew(crowd) && INERT)}
    >
      <MarksDrawing spot={spot} />
      {stroke && <StrokeDrawing stroke={stroke} isCovered={covered.stroke} />}
      {slots.map((slot, i) => {
        // One for whom there is no slot speaks in the last.
        const who = i === speaker && say?.who !== "all" ? Number(say?.who) : i;
        const isBehind = i >= FRONT;
        const { shape: _, box, ...drawn } = slot;
        return (
          <Creature
            key={comments[who].id}
            commentId={comments[who].id}
            label={
              isBehind
                ? `Show all ${comments.length} comments`
                : `Comment ${who + 1} of ${comments.length}`
            }
            {...drawn}
            left={box.left}
            top={box.top}
            state={stateOf(i, speaker, spot, isStartled)}
            isExpanded={isBehind ? say?.who === "all" : undefined}
            isCovered={covered.slots[i]}
            look={lookAt(slots[i], slots[speaker])}
            snore={spot.snore?.slot === i ? spot.snore : undefined}
            onClick={() => director.poke(id, isBehind ? "all" : who)}
          />
        );
      })}
      {missing > 0 && last && isCounted && (
        <Others
          count={missing}
          slot={last}
          edge={spot.edge}
          label={`Show all ${comments.length} comments`}
          isExpanded={say?.who === "all"}
          onClick={() => director.poke(id, "all")}
        />
      )}
      {say?.place && isOpen && (
        <Bubble
          key={say.turn}
          isSettled={isOver(say.since)}
          content={say.content}
          place={say.place}
          isCovered={covered.bubble}
          steps={
            typeof say.who === "number" && comments.length > 1
              ? {
                  at: say.who + 1,
                  count: comments.length,
                  onStep: (by) => act(() => speech.step(id, by)),
                }
              : undefined
          }
          onShow={() => act(() => speech.show(id))}
          onClose={close}
          onOpenPanel={onOpenPanel}
        />
      )}
    </div>
  );
});

function stateOf(
  i: number,
  speaker: number,
  { say, covered }: Spot,
  isStartled: boolean
): CreatureState {
  if (!say) return "asleep";
  // An open mouth without any words looks like a mistake.
  if (covered.bubble) return "listening";
  if (say.who === "all" || "hush" in say.content || i !== speaker) {
    return "listening";
  }
  return isStartled ? "startled" : "speaking";
}

/** Nobody makes an entrance again who was only out of sight for a while. */
function isOver(since = 0): boolean {
  return performance.now() - since > ENTRANCE_MS;
}

/** The others look at the one who speaks. */
function lookAt(slot: Slot, speaker?: Slot): Point | undefined {
  if (!speaker || slot === speaker) return undefined;
  const [from, to] = [headOf(slot), headOf(speaker)];
  const [x, y] = [to.x - from.x, to.y - from.y];
  const distance = Math.hypot(x, y) || 1;
  return { x: x / distance, y: y / distance };
}

/** Whoever the reader pokes gets a fright before it speaks. */
function useFright(say: Say | null) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const passed =
    say?.isAsked && !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? performance.now() - say.since
      : Infinity;

  useEffect(() => {
    const timers = [OPENS_AFTER_MS, STARTLED_MS]
      .filter((ms) => passed < ms)
      .map((ms) => window.setTimeout(refresh, ms - passed + 1));
    return () => timers.forEach(clearTimeout);
  }, [say?.turn]);

  return {
    isStartled: passed < STARTLED_MS,
    isOpen: passed >= OPENS_AFTER_MS || say?.who === "all",
  };
}

interface OthersProps {
  count: number;
  slot: Slot; // the last one there is
  edge: number;
  label: string; // for screen readers
  isExpanded: boolean;
  onClick: () => void;
}

/** How many more there are, where nobody in the back shows it. */
function Others(props: OthersProps) {
  const { count, slot, edge, label, isExpanded, onClick } = props;
  const { left, right, bottom } = slot.box;
  return (
    <button
      className={slot.fromLeft ? "others from-left" : "others"}
      style={
        {
          left: slot.fromLeft ? left : right,
          top: bottom,
          "--room": `${edge - right}px`,
        } as CSSProperties
      }
      aria-label={label}
      aria-expanded={isExpanded}
      onClick={onClick}
    >
      +{count}
    </button>
  );
}

// Red, green and blue of what is behind the words, and none of it for the words.
const ON_LIGHT = "1 0 0 0 0  0 .88 0 0 0  0 0 .3 0 0  0 0 0 1 0"; // #ffe14d
const ON_DARK = ".51 0 0 0 .49  0 .65 0 0 .35  0 0 1 0 0  0 0 0 1 0"; // #7d5800

/**
 * The marker on the words where highlights.ts does not draw it: the underlines,
 * and all of it for a comment that the page must not know of. That lies over
 * the words, so it changes the color of what it is on.
 */
function MarksDrawing({ spot }: { spot: Spot }) {
  const { crowd, crew, marks, covered, isDark } = spot;
  const marker = useId();
  const comment = heard(spot);
  const isMarked = isNew(crowd);
  const says = comment && creatureFor(comment.id).color;
  const draw = (className: string, line: Box, key: number) => {
    const { left, top, right, bottom } = line;
    const size = { width: right - left, height: bottom - top };
    const backdropFilter =
      isMarked && className === "quoted" ? `url("#${marker}")` : undefined;
    const style = { left, top, ...size, backdropFilter };
    return <i key={key} className={className} style={style} />;
  };
  return (
    <div className={`marks says-${says}${covered.stroke ? " covered" : ""}`}>
      {isMarked && (
        <svg width="0" height="0" aria-hidden="true">
          <filter id={marker} colorInterpolationFilters="sRGB">
            <feColorMatrix values={isDark ? ON_DARK : ON_LIGHT} />
          </filter>
        </svg>
      )}
      {(isMarked || comment) && marks.map((line, i) => draw("quoted", line, i))}
      {crew?.trail.map((line, i) => draw("trail", line, i))}
    </div>
  );
}

function StrokeDrawing({
  stroke: { path, box, bend, isMirrored },
  isCovered,
}: {
  stroke: Stroke;
  isCovered: boolean;
}) {
  const gradient = useId();
  const { left, top, right, bottom } = box;
  return (
    <svg
      className={isCovered ? "stroke covered" : "stroke"}
      aria-hidden="true"
      style={{
        left,
        top,
        width: right - left,
        height: bottom - top,
        transform: isMirrored ? "scaleX(-1)" : undefined,
      }}
    >
      <linearGradient
        id={gradient}
        gradientUnits="userSpaceOnUse"
        x1="0"
        x2={bend * 1.2}
      >
        <stop className="near" />
        <stop className="far" offset="1" />
      </linearGradient>
      <path d={path} fill={`url(#${gradient})`} />
    </svg>
  );
}

function quoteOf(range: Range): string {
  const quote = String(range).replace(/\s+/g, " ");
  return quote.length > QUOTE_LENGTH
    ? `${quote.slice(0, QUOTE_LENGTH).toWellFormed()}…`
    : quote;
}
