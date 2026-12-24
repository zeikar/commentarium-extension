import { around, mirror, shift } from "./boxes";
import type { Box, Point } from "./bubbleShape";
import {
  downToEyes,
  type Pose,
  poseSize,
  SHAPES,
  type ShapeName,
} from "./creatureShapes";
import { mirrorStroke, moveStroke, type Stroke } from "./stroke";

export const MOST_DRAWN = 7; // of one crowd
export const FRONT = 3; // the others stand behind them
const STEPS_UP = 7; // someone in the back, to be seen while it speaks

export interface Slot {
  shape: ShapeName;
  pose: Pose;
  scale: number;
  box: Box;
  fromLeft?: boolean; // where it leans in from, instead of the right
}

/** The creatures of a sentence, each at its place. */
export interface Crew {
  pose: "stand" | "hang" | "lean" | "peek";
  slots: Slot[]; // the first comment's first, those in front before the others
  seen: Box[]; // what shows of each, as much as the ones in front leave
  stroke: Stroke | null; // of the marker, from the words to the feet
  // The words between the sentence and the stroke, which are underlined.
  trail: Box[];
}

export function moveCrew(crew: Crew, x: number, y: number): Crew {
  const { slots, seen, stroke, trail } = crew;
  return {
    ...crew,
    slots: slots.map((slot) => ({ ...slot, box: shift(slot.box, x, y) })),
    seen: seen.map((box) => shift(box, x, y)),
    stroke: stroke && moveStroke(stroke, x, y),
    trail: trail.map((box) => shift(box, x, y)),
  };
}

/** On the other side of x = 0. Only the places: nobody's face is mirrored. */
export function mirrorCrew(crew: Crew): Crew {
  const { slots, seen, stroke, trail } = crew;
  return {
    ...crew,
    slots: slots.map((slot) => ({
      ...slot,
      box: mirror(slot.box),
      fromLeft: slot.pose === "lean",
    })),
    seen: seen.map(mirror),
    stroke: stroke && mirrorStroke(stroke),
    trail: trail.map(mirror),
  };
}

/**
 * Another creature in this one's place, no larger, for a crowd in which not
 * all have a place of their own.
 */
export function recast(slot: Slot, shape: ShapeName): Slot {
  const { pose, box, fromLeft } = slot;
  const { left, top, right, bottom } = box;
  const size = poseSize(shape, pose);
  const scale = Math.min(
    (right - left) / size.width,
    (bottom - top) / size.height
  );
  const [width, height] = [size.width * scale, size.height * scale];
  const middle = (left + right - width) / 2;
  const x = pose !== "lean" ? middle : fromLeft ? left : right - width;
  return {
    ...slot,
    shape,
    scale,
    box: { left: x, top: bottom - height, right: x + width, bottom },
  };
}

/** Between its eyes, and how far a bubble's tail stays away from there. */
export interface Head extends Point {
  reach(angle: number): number;
}

export function headOf({ shape, pose, scale, box, fromLeft }: Slot): Head {
  const { width, height, head, eyes, reach } = SHAPES[shape];
  const [{ x: eyeX, y: eyeY }] = eyes;
  const at = {
    x: box.left + (width / 2 + eyeX) * scale,
    y: box.bottom + eyeY * scale,
  };
  if (pose === "crowd") at.y -= STEPS_UP;
  if (pose === "peek") at.y = box.top + (height + eyeY) * scale;
  // How far it is turned.
  const turn = pose !== "lean" ? 0 : fromLeft ? Math.PI / 2 : -Math.PI / 2;
  if (turn) {
    const inside = (downToEyes(shape) - height - eyeY) * scale;
    at.x = fromLeft ? box.left + inside : box.right - inside;
    at.y = box.top + (fromLeft ? eyeX - head[0] : head[1] - eyeX) * scale;
  }
  // One that hangs never keeps quite still, and hair is not all in the table.
  const spare = pose === "hang" || shape === "hairy" ? 4 : 0;
  return {
    ...at,
    reach: (angle) => {
      const step = Math.round((angle - turn) / (Math.PI / 12));
      return reach[((step % 24) + 24) % 24] * scale + spare;
    },
  };
}

export function scaled(shape: ShapeName, pose: Pose, scale: number) {
  const { width, height } = poseSize(shape, pose);
  return { width: width * scale, height: height * scale };
}

/** Creatures side by side. Relative to the left foot of the first one. */
export interface Row {
  slots: Slot[];
  seen: Box[];
  width: number;
  cost: number;
}

/**
 * Those in front shoulder to shoulder, and two ways for the others to get
 * behind them: a pile, or a queue where there is no height to spare. Mirrored,
 * they are the places of a row that goes to the left (mirrorCrew).
 */
export function lineUps(
  shapes: ShapeName[],
  scale: number,
  isMirrored = false
): Row[] {
  let x = 0;
  const front = shapes.slice(0, FRONT).map((shape): Slot => {
    const { width, height } = scaled(shape, "stand", scale);
    const box = { left: x, top: -height, right: x + width, bottom: 0 };
    x = box.right - 2 * scale;
    return { shape, pose: "stand", scale, box };
  });
  const behind = shapes.slice(FRONT);
  if (behind.length === 0) {
    const seen = front.map(({ box }) => box);
    return [{ slots: front, seen, width: around(seen).right, cost: 0 }];
  }
  return [
    pile(front, behind, scale),
    queue(front, behind, scale, isMirrored ? -1 : 1),
  ];
}

function pile(front: Slot[], behind: ShapeName[], scale: number): Row {
  const width = front[front.length - 1].box.right;
  const slots = [...front];
  const seen = front.map(({ box }) => box);
  behind.forEach((shape, i) => {
    const size = scaled(shape, "crowd", scale);
    const share = behind.length > 1 ? i / (behind.length - 1) : 0.5;
    const middle = width * (0.36 + 0.64 * share);
    const inFront = front.filter(
      ({ box }) =>
        middle > box.left - 6 * scale && middle < box.right + 6 * scale
    );
    const hidden = Math.max(0, ...inFront.map(({ box }) => -box.top * 0.93));
    const lift = Math.max(0, hidden + (7.5 + SHAPES[shape].eyes[0].y) * scale);
    const box = {
      left: middle - size.width / 2,
      top: -size.height - lift,
      right: middle + size.width / 2,
      bottom: -lift,
    };
    slots.push({ shape, pose: "crowd", scale, box });
    const isLast = i === behind.length - 1;
    seen.push({
      ...box,
      top: box.top - STEPS_UP,
      bottom: isLast ? 0 : -hidden,
    });
  });
  return { slots, seen, width: around(seen).right, cost: -20 };
}

function queue(
  front: Slot[],
  behind: ShapeName[],
  scale: number,
  facing: 1 | -1
): Row {
  const slots = [...front];
  const seen = front.map(({ box }) => box);
  let end = front[front.length - 1].box.right;
  for (const shape of behind) {
    const { width, height } = scaled(shape, "stand", scale);
    const [{ x, y }] = SHAPES[shape].eyes;
    const before = SHAPES[slots[slots.length - 1].shape].height;
    // Tall ones look over whoever stands before them, the others look past.
    const covered =
      5 - y > before * 0.9
        ? SHAPES[shape].width * 0.5
        : SHAPES[shape].width / 2 + x * facing - 11.5;
    const left = end - Math.max(0, covered) * scale;
    const box = { left, top: -height, right: left + width, bottom: 0 };
    slots.push({ shape, pose: "stand", scale, box });
    seen.push({ ...box, left: end - 2 });
    end = box.right;
  }
  return { slots, seen, width: end, cost: 0 };
}
