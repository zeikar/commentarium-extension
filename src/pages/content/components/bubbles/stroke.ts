import { mirror, shift } from "./boxes";
import type { Box, Point } from "./bubbleShape";

/** The marker stroke from the marked words to the creature on it. */
export interface Stroke {
  path: string; // in a box of this size
  box: Box;
  solid: Box; // the part that would cover something
  bend: number; // how far from its left end it has become what it stands on
  from: Point; // the end of the words, at the bottom of their line
  isMirrored?: boolean; // the path is, for one that goes to the left
}

interface Start {
  x: number;
  line: Box;
  trail: Box[];
}

/**
 * The marker runs on from the words, thins out, and widens again under whoever
 * holds on to it. Null when they are too close for that.
 */
export function drawStroke(
  { x, line, trail }: Start,
  pose: "stand" | "hang" | "lean",
  ground: number,
  end: number
): Stroke | null {
  const left = x - 0.5;
  const length = end - left;
  if (length < 5) return null;

  // It begins as high as the mark, or as thin as the line under the words that
  // follow it.
  const [from, to] = trail.length
    ? [line.bottom - 1, line.bottom + 2.4]
    : [line.top, line.bottom];
  const [high, low] = {
    stand: [ground - 3.5, ground + 5],
    hang: [ground - 3.8, ground + 3.8],
    lean: [line.bottom - 6, line.bottom + 1],
  }[pose];

  const top = Math.min(from, high) - 3;
  const bottom = Math.max(to, low) + 3;
  const bend = Math.min(Math.abs(high - from) > 22 ? 46 : 32, length * 0.5);
  const at = (px: number, py: number) =>
    `${px.toFixed(1)} ${(py - top).toFixed(1)}`;
  const path =
    `M${at(0, from)}` +
    `C${at(bend * 0.45, from)} ${at(bend * 0.45, high - 0.8)} ${at(
      bend,
      high
    )}` +
    `C${at(bend + (length - bend) * 0.4, high + 1.6)} ` +
    `${at(length * 0.88, high - 1.4)} ${at(length - 3, high + 0.6)}` +
    `Q${at(length + 1.5, (high + low) / 2)} ${at(length - 4, low - 0.8)}` +
    `C${at(length * 0.8, low + 1)} ${at(bend + length * 0.12, low - 1.4)} ` +
    `${at(bend * 0.85, low)}` +
    `C${at(bend * 0.4, low)} ${at(bend * 0.35, to + 0.4)} ${at(0, to)}Z`;
  return {
    path,
    box: { left, top, right: end + 1, bottom },
    solid: { left: left + 5, top: high + 1, right: end, bottom: low - 1 },
    bend,
    from: { x, y: line.bottom },
  };
}

export function moveStroke(stroke: Stroke, x: number, y: number): Stroke {
  const { box, solid, from } = stroke;
  return {
    ...stroke,
    box: shift(box, x, y),
    solid: shift(solid, x, y),
    from: { x: from.x + x, y: from.y + y },
  };
}

export function mirrorStroke(stroke: Stroke): Stroke {
  const { box, solid, from, isMirrored } = stroke;
  return {
    ...stroke,
    box: mirror(box),
    solid: mirror(solid),
    from: { x: -from.x, y: from.y },
    isMirrored: !isMirrored,
  };
}
