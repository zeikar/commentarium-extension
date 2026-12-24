import {
  type CSSProperties,
  memo,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import type { Point } from "./bubbleShape";
import {
  ARM,
  BOOT,
  COLORS,
  type ColorName,
  creatureFor,
  type Eye,
  type EyePair,
  FIST,
  PAW,
  downToEyes,
  type Pose,
  poseSize,
  SHAPES,
  type ShapeName,
} from "./creatureShapes";
import { INERT } from "./inert";

/**
 * Asleep, it opens one eye for the pointer or the focus. "startled" is over
 * after half a second, and then it speaks. "listening" is awake and silent.
 */
export type CreatureState = "asleep" | "startled" | "speaking" | "listening";

interface CreatureProps {
  commentId: string;
  label: string; // for screen readers
  pose: Pose;
  state: CreatureState;
  scale: number;
  left: number;
  top: number;
  look?: Point; // where it looks, a direction up to 1 long
  snore?: Point; // where its "zz" goes up, if it is one that snores
  isExpanded?: boolean; // if clicking it shows more than what it says itself
  isCovered?: boolean; // by something it must not be seen on
  isBlank?: boolean; // of a comment that nobody has written yet
  fromLeft?: boolean; // where it leans in from, instead of the right
  isInert?: boolean;
  onClick: () => void;
  children?: ReactNode; // what belongs to the button besides the creature
}

/** One comment's creature. Its box ends at the ground, or begins at the bar. */
export default function Creature({
  commentId,
  label,
  pose,
  state,
  scale,
  left,
  top,
  look,
  snore,
  isExpanded = state === "speaking",
  isCovered,
  isBlank,
  fromLeft = false,
  isInert,
  onClick,
  children,
}: CreatureProps) {
  const { shape, color } = creatureFor(commentId);
  const { blinking, glance } = useIdle(state !== "asleep");
  const [lag] = useState(() => Math.random() * -5); // or all breathe as one
  const { width, height } = poseSize(shape, pose);
  const { x, y } = look ?? glance;

  return (
    <button
      className={
        `creature ${pose} ${state}` +
        (fromLeft ? " from-left" : "") +
        (blinking ? " blinking" : "") +
        (isCovered ? " covered" : "")
      }
      style={
        {
          left,
          top,
          width: width * scale,
          height: height * scale,
          "--look-x": x,
          "--look-y": y,
          "--lag": `${lag}s`,
        } as CSSProperties
      }
      aria-label={label}
      aria-expanded={isExpanded}
      onClick={onClick}
      {...(isInert && INERT)}
    >
      {/* One box per kind of movement, or they fight over one transform. */}
      <span
        className="clip"
        style={pose === "lean" ? lyingDown(shape, scale, fromLeft) : undefined}
      >
        <span className="pop">
          <span className="hop">
            <Drawing
              shape={shape}
              color={isBlank ? undefined : color}
              scale={scale}
              pose={pose}
            />
          </span>
        </span>
      </span>
      {pose === "peek" && <Hands shape={shape} color={color} scale={scale} />}
      {snore && (
        <span
          className="snore"
          aria-hidden="true"
          style={{ left: snore.x, top: snore.y }}
        >
          <i>z</i>
          <i>z</i>
        </span>
      )}
      {children}
    </button>
  );
}

/** On its side, with all below its eyes behind the edge of its box. */
function lyingDown(
  shape: ShapeName,
  scale: number,
  fromLeft: boolean
): CSSProperties {
  const { width, height, head } = SHAPES[shape];
  const eyes = downToEyes(shape);
  return {
    position: "absolute",
    left: ((fromLeft ? 0 : eyes) - width / 2) * scale,
    top: ((fromLeft ? -head[0] : head[1]) - eyes) * scale,
    width: width * scale,
    height: height * scale,
    transformOrigin: `50% ${eyes * scale}px`,
    transform: `rotate(${fromLeft ? 84 : -84}deg)`, // not quite flat
  };
}

const AHEAD: Point = { x: 0, y: 0 };

/** Blinks, and now and then a look around. */
function useIdle(awake: boolean): { blinking: boolean; glance: Point } {
  const [blinking, setBlinking] = useState(false);
  const [glance, setGlance] = useState(AHEAD);

  useEffect(() => {
    if (!awake || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    let timer: number;
    const rest = () => {
      setBlinking(false);
      setGlance(AHEAD);
      timer = window.setTimeout(stir, 1500 + Math.random() ** 2 * 8000);
    };
    const stir = () => {
      if (Math.random() < 0.4) {
        const angle = Math.random() * Math.PI * 2;
        setGlance({ x: Math.cos(angle) * 0.8, y: Math.sin(angle) * 0.5 });
        timer = window.setTimeout(rest, 700 + Math.random() * 900);
      } else {
        setBlinking(true);
        timer = window.setTimeout(rest, 230);
      }
    };
    rest();
    return () => window.clearTimeout(timer);
  }, [awake]);

  return { blinking, glance };
}

interface DrawingProps {
  shape: ShapeName;
  color?: ColorName; // white without one
  scale: number;
  pose?: Pose;
}

/** How it moves is up to the classes of the creature around it. */
export const Drawing = memo(function Drawing({
  shape,
  color,
  scale,
  pose = "stand",
}: DrawingProps) {
  const { width, height, hips, mouth } = SHAPES[shape];
  const tall = pose === "hang" ? height + ARM : height;
  const { line, edge } = weight(scale);
  return (
    <svg
      className="drawing"
      aria-hidden="true"
      width={width * scale}
      height={tall * scale}
      viewBox={`0 0 ${width} ${tall}`}
      style={
        {
          "--color": color ? COLORS[color] : "#fff",
          "--line": `${line}px`,
          "--edge": `${edge}px`,
          "--arm": `${line * 2 + 2.6}px`,
          "--base": hips ? "-5.6px" : "0px", // it squashes from its underside
          "--sink": hips ? "0.8px" : "0px",
          "--mouth": `${mouth?.y ?? 0}px`,
        } as CSSProperties
      }
    >
      <g transform={`translate(${width / 2} ${tall})`}>
        <Layer edge shape={shape} pose={pose} line={line} />
        <Layer shape={shape} pose={pose} line={line} />
      </g>
    </svg>
  );
});

/** Never so thin that it loses its shape. */
function weight(scale: number): { line: number; edge: number } {
  return { line: Math.max(1.7, 1.7 / scale), edge: Math.max(1.2, 1 / scale) };
}

interface LayerProps {
  shape: ShapeName;
  pose: Pose;
  line: number;
  edge?: boolean;
}

/**
 * The creature, or the white edge around it like a sticker's: a fat white copy
 * underneath, with the same classes, so that it moves with what it copies.
 */
function Layer({ shape, pose, line, edge }: LayerProps) {
  const s = SHAPES[shape];
  const arms = pose === "hang" ? s.arms : undefined;
  const bar = -(s.height + ARM);
  return (
    <g className={edge ? "edge" : "ink"}>
      {arms?.from.map(([x, y], i) => {
        const side = i ? 1 : -1;
        const hand = side * arms.grip;
        const bow = side * (Math.max(Math.abs(x), arms.grip) + 5); // past the head
        const d =
          `M${x} ${y}C${bow} ${y - 5} ` +
          `${hand + side * 3} ${bar + 14} ${hand} ${bar + 1}`;
        return (
          <g key={side}>
            <path className="arm" d={d} />
            {!edge && <path className="arm sleeve" d={d} />}
          </g>
        );
      })}
      {pose !== "crowd" &&
        s.hips?.map((x, i) => (
          // It turns around the hip, not around the sole.
          <g key={x} transform={`translate(${x} -7)`}>
            <g className={i ? "leg right" : "leg"}>
              <path
                className="skin"
                d={BOOT}
                transform={`translate(0 7) scale(${i ? 1 : -1} 1)`}
              />
            </g>
          </g>
        ))}
      <g className="body">
        <path className="skin" d={s.body} />
        {s.horn && <path className="horn" d={s.horn} />}
        {!edge && s.marks && <path className="marks" d={s.marks} />}
        {(!edge || s.eyesStickOut) && (
          <Eyes shape={shape} line={line} edge={edge} />
        )}
        {!edge && s.mouth && (
          <g className="mouth">
            <path d={s.mouth.d} />
            {s.mouth.tooth && <path className="tooth" d={s.mouth.tooth} />}
          </g>
        )}
      </g>
      {arms &&
        [-1, 1].map((side) => (
          <path
            key={side}
            className="skin"
            d={FIST}
            transform={`translate(${side * arms.grip} ${bar})`}
          />
        ))}
    </g>
  );
}

function Eyes({
  shape,
  line,
  edge,
}: Pick<LayerProps, "shape" | "line" | "edge">) {
  return (
    <>
      {SHAPES[shape].eyes.map(({ x, y, loose, shut, pair }, row) => (
        <g key={row} transform={`translate(${x} ${y})`}>
          <g className="eyes">
            {pair.map((eye, i) => (
              <g
                key={i}
                // The one that opens when it is disturbed in its sleep.
                className={row === 0 && i === 0 ? "first" : undefined}
                transform={`translate(${eye.x} ${eye.y})`}
              >
                {edge ? (
                  <circle className={loose ? undefined : "open"} r={eye.r} />
                ) : (
                  <>
                    {loose && <circle className="skin ball" r={eye.r} />}
                    <OpenEye eye={eye} line={line} />
                    <path className="shut" d={shutEye(eye, shut)} />
                  </>
                )}
              </g>
            ))}
          </g>
        </g>
      ))}
    </>
  );
}

function OpenEye({ eye, line }: { eye: Eye; line: number }) {
  const { r, rest, dot = 1, lid, tilt = 0 } = eye;
  const pupil = (0.75 + r * 0.24) * dot;
  const travel = r - line * 0.45 - pupil;
  const style = {
    "--travel": `${travel}px`,
    "--rest-x": rest[0],
    "--rest-y": rest[1],
  } as CSSProperties;
  return (
    <g className="open">
      <circle className="white" r={r} />
      <g className="pupil" style={style}>
        <circle className="dot" r={pupil} />
      </g>
      {lid && (
        <path
          className="lid"
          d={lidOver(r, lid)}
          transform={`rotate(${tilt})`}
        />
      )}
      <circle className="rim" r={r} />
    </g>
  );
}

function lidOver(r: number, share: number): string {
  const y = -r + share * 2 * r;
  const x = Math.sqrt(r * r - y * y);
  return `M${-x} ${y}A${r} ${r} 0 ${y > 0 ? 1 : 0} 1 ${x} ${y}Z`;
}

function shutEye(
  { x, r }: Eye,
  { out, down, wide = 0.62 }: EyePair["shut"]
): string {
  // A little further apart than open ones, or the two curves join up.
  const middle = (x < 0 ? -1 : 1) * out;
  const half = Math.min(3.6, r * wide);
  const [y, low] = [down - 0.8, down + half];
  return (
    `M${middle - half} ${y}C${middle - half * 0.7} ${low} ` +
    `${middle + half * 0.7} ${low} ${middle + half} ${y}`
  );
}

/** They hold on to the edge that a peeking creature looks over. */
function Hands({ shape, color, scale }: Required<Omit<DrawingProps, "pose">>) {
  const { width } = SHAPES[shape];
  const { line, edge } = weight(scale);
  const x = width / 2 - 2.5;
  return (
    <svg
      className="drawing hands"
      aria-hidden="true"
      width={width * scale}
      height={12 * scale}
      viewBox={`${-width / 2} -6 ${width} 12`}
      style={
        {
          bottom: -6 * scale,
          "--color": COLORS[color],
          "--line": `${line}px`,
          "--edge": `${edge}px`,
        } as CSSProperties
      }
    >
      {["edge", "ink"].map((layer) => (
        <g key={layer} className={layer}>
          <path className="skin" d={PAW} transform={`translate(${-x} 0)`} />
          <path className="skin" d={PAW} transform={`translate(${x} 0)`} />
        </g>
      ))}
    </svg>
  );
}
