import { useRef } from "react";
import {
  type BubbleContent,
  outline,
  type Point,
  splitShouts,
} from "./bubbleShape";
import type { BubblePlace } from "./bubblePlacement";
import type { BubbleSize } from "./bubbleSize";
import { Drawing } from "./creature";
import { creatureFor, FACE_SCALE } from "./creatureShapes";
import { INERT } from "./inert";

export interface BubbleProps {
  content: BubbleContent;
  place: BubblePlace;
  steps?: Steps; // to the other comments on the same sentence
  isCovered?: boolean; // by something it must not be seen on
  isSettled?: boolean; // it popped up before
  isInert?: boolean; // the words, not the controls
  onShow: () => void; // the reader asked to see what "…" or "more" stands for
  onClose: () => void;
  onOpenPanel: () => void;
}

interface Steps {
  at: number; // this comment, counted from 1
  count: number;
  onStep: (by: 1 | -1) => void;
}

/** What a creature says. It pops up when it is mounted. */
export default function Bubble({
  content,
  place,
  steps,
  isCovered,
  isSettled,
  isInert,
  onShow,
  onClose,
  onOpenPanel,
}: BubbleProps) {
  const { size, box, tip, tools, covers } = place;
  const { left, top } = box;
  const { kind, width, height } = size;
  const tail = { x: tip.x - left, y: tip.y - top };
  const hush = "hush" in content;
  return (
    <div
      className={
        `bubble ${kind}` +
        (covers ? " over-words" : "") +
        (isCovered ? " covered" : "") +
        (isSettled ? " settled" : "")
      }
      role="group"
      aria-label="Comment"
      style={{
        left,
        top,
        width,
        height,
        transformOrigin: `${tail.x}px ${tail.y}px`,
      }}
    >
      <Outline size={size} tail={tail} />
      <div className="slot" {...(isInert && INERT)}>
        {hush ? (
          <button
            className="text"
            aria-label="Show this comment"
            onClick={onShow}
          >
            …
          </button>
        ) : "list" in content ? (
          <List comments={content.list} size={size} />
        ) : (
          <Words {...content} size={size} onShow={onShow} />
        )}
      </div>
      {!hush && (
        <div
          className="tools"
          style={{
            left: tools.left - left,
            top: tools.top - top,
            width: tools.right - tools.left,
          }}
        >
          {steps && <StepButtons {...steps} />}
          <button className="open-panel" onClick={() => onOpenPanel()}>
            Open in panel
          </button>
          <button className="close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

/** The bubble without its words. The tip of its tail may be anywhere. */
export function Outline({ size, tail }: { size: BubbleSize; tail: Point }) {
  const d = outline(size.width, size.height, tail, size.kind);
  return (
    <svg className="outline" aria-hidden="true">
      <path className="halo" d={d} />
      <path className="line" d={d} />
    </svg>
  );
}

function StepButtons({ at, count, onStep }: Steps) {
  return (
    <div className="steps">
      <button aria-label="Previous comment" onClick={() => onStep(-1)}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M6.5 1.5L3 5l3.5 3.5" />
        </svg>
      </button>
      <span {...INERT}>
        {at}/{count}
      </span>
      <button aria-label="Next comment" onClick={() => onStep(1)}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3.5 1.5L7 5 3.5 8.5" />
        </svg>
      </button>
    </div>
  );
}

interface WordsProps {
  text: string;
  label?: string;
  size: BubbleSize;
  onShow: () => void;
}

function Words({ text, label, size, onShow }: WordsProps) {
  const { innerWidth, cut } = size;
  return (
    <div className="text" dir="auto" style={{ width: innerWidth }}>
      {splitShouts(cut ?? text).map((part, i) =>
        i % 2 ? (
          <b key={i} className="loud">
            {part}
          </b>
        ) : (
          part
        )
      )}
      {cut && (
        <>
          {" "}
          <button className="more" aria-label="Show more" onClick={onShow}>
            more
          </button>
        </>
      )}
      {label && <small>{label}</small>}
    </div>
  );
}

interface ListProps {
  comments: Extract<BubbleContent, { list: unknown }>["list"];
  size: BubbleSize;
}

function List({ comments, size: { innerWidth, further = 0 } }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const toTheEnd = () => list.current?.scrollTo(0, list.current.scrollHeight);
  return (
    <>
      <ul
        ref={list}
        className="list"
        tabIndex={0} // so that the arrow keys scroll it
        aria-label={`${comments.length} comments`}
        style={{ width: innerWidth }}
      >
        {comments.map(({ id, text, isPosted }) => (
          <li key={id} {...(isPosted && INERT)}>
            <span className="face">
              <Drawing {...creatureFor(id)} scale={FACE_SCALE} />
            </span>
            <span dir="auto">{text}</span>
          </li>
        ))}
      </ul>
      {further > 0 && (
        <button className="more further" onClick={toTheEnd}>
          {further} more below
        </button>
      )}
    </>
  );
}
