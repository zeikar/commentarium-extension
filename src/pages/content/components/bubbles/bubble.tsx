import { type CSSProperties, useRef } from "react";
import {
  type BubbleContent,
  outline,
  type Point,
  splitShouts,
} from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import { Drawing } from "./creature";
import { creatureFor, FACE_SCALE } from "./creatureShapes";

interface BubbleProps {
  content: BubbleContent;
  size: BubbleSize; // of this content, from measureBubble
  left: number;
  top: number;
  tip: Point; // of the tail, by the head of the one who speaks
  onShow: () => void; // the reader asked to see what "…" or "more" stands for
  onClose: () => void;
  onOpenPanel: () => void;
}

/** What a creature says. It pops up when it is mounted. */
export default function Bubble({
  content,
  size,
  left,
  top,
  tip,
  onShow,
  onClose,
  onOpenPanel,
}: BubbleProps) {
  const { kind, width, height } = size;
  const tail = { x: tip.x - left, y: tip.y - top };
  const d = outline(width, height, tail, kind);
  const hush = "hush" in content;
  return (
    <div
      className={`bubble ${kind}`}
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
      <svg className="outline" aria-hidden="true">
        <path className="halo" d={d} />
        <path className="line" d={d} />
      </svg>
      <div className="slot">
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
          <Words text={content.text} size={size} onShow={onShow} />
        )}
      </div>
      {!hush && (
        <div className={tail.y > height ? "tools above" : "tools"}>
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

interface WordsProps {
  text: string;
  size: BubbleSize;
  onShow: () => void;
}

function Words({ text, size: { innerWidth, cut }, onShow }: WordsProps) {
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
    </div>
  );
}

interface ListProps {
  comments: { id: string; text: string }[];
  size: BubbleSize;
}

function List({ comments, size: { innerWidth, rows } }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const further = comments.length - (rows ?? comments.length);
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
        {comments.map(({ id, text }) => (
          <li key={id}>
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
