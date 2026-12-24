import { grow, isInside, touch, Walls } from "./boxes";
import type { Box } from "./bubbleShape";
import { creatureFor, SHAPES, type ShapeName } from "./creatureShapes";
import { type Crew, scaled, type Slot } from "./crew";
import { type Surroundings, wordsAndControls } from "./placement";

/**
 * Where those are that belong to no sentence: the comments about the whole page
 * on an edge of it, and the keeper in the corner of the window. Pure, like
 * placement.ts.
 */

const SMALLEST = 1.1; // scale. They can take their time to find a place
const SIDES = 8; // px, from the ends of a ledge

export interface PerchScene {
  ledge: Box; // without any height
  near: Surroundings;
  taken: Box[]; // by other creatures and bubbles
  bounds: Box;
  largest: number; // scale
}

/**
 * Looking over a ledge, close to its right end. `hasRoom` has the last word,
 * so that a creature is only where it can also speak.
 */
export function perch(
  shape: ShapeName,
  scene: PerchScene,
  hasRoom: (crew: Crew) => boolean
): Crew | null {
  const { ledge, near, taken, bounds } = scene;
  // Whatever has no legs sits on it.
  const pose = SHAPES[shape].hips ? "peek" : "stand";
  const text = new Walls(wordsAndControls(near));
  const walls = new Walls([
    ...near.pictures,
    ...near.rules,
    ...near.frames.filter((box) => !isInside(ledge, grow(box, 1))),
    ...taken.map((box) => grow(box, 12)),
  ]);
  for (let scale = scene.largest; scale > SMALLEST - 0.01; scale -= 0.1) {
    const { width, height } = scaled(shape, pose, scale);
    const from = ledge.right - width - SIDES;
    for (let left = from; left > ledge.left + SIDES; left -= 6) {
      const top = ledge.top - height;
      const box = { left, top, right: left + width, bottom: ledge.top };
      const slot: Slot = { shape, pose, scale, box };
      const [body, ...hands] = partsOf(slot);
      if (!isInside(body, bounds) || walls.at(body)) continue;
      if ([body, ...hands].some((part) => text.at(part))) continue;
      const crew = alone(slot);
      if (hasRoom(crew)) return crew;
      // A few steps further there is hardly more of it.
      break;
    }
  }
  return null;
}

/** Whether all of it is still over the ledge. */
export function isStillOver({ slots: [{ box }] }: Crew, ledge: Box): boolean {
  return box.left >= ledge.left && box.right <= ledge.right;
}

/** The crew of one who is by itself. */
export function alone(slot: Slot): Crew {
  return {
    pose: slot.pose === "lean" || slot.pose === "peek" ? slot.pose : "stand",
    slots: [slot],
    seen: partsOf(slot),
    stroke: null,
    underlines: false,
  };
}

/** What shows of it: its body, and the hands with which it holds on. */
function partsOf({ pose, scale, box }: Slot): Box[] {
  const body = { ...grow(box, 3, 2), bottom: box.bottom - 2 };
  if (pose !== "peek") return [body];
  const { left, right, bottom: top } = box;
  const [out, inside, bottom] = [2 * scale, 7 * scale, top + 5 * scale];
  return [
    body,
    { left: left - out, top, right: left + inside, bottom },
    { left: right - inside, top, right: right + out, bottom },
  ];
}

// ---- the keeper ----

export const KEEPER_ID = "fwubjvq5"; // of no comment. It is a pink "stack"
const { shape: KEEPER } = creatureFor(KEEPER_ID);
const LEFT = 14; // px, from the corner of the window
const PEEKING = scaled(KEEPER, "peek", 1.7);
const LYING = 46; // px, from its middle to the bottom of the window
/** px. Words further right than that are not in its way. */
export const KEEPER_REACH = LEFT + PEEKING.width + 4;

interface KeeperPlace {
  slot: Slot;
  share: number; // of it that shows
}

/**
 * It looks over the bottom edge of the window. Where words come by there it
 * leans in from the left instead, inside the margin. And where it would still
 * be on top of something, it stays further behind the edge.
 */
export function placeKeeper(
  passing: Box[], // words that scroll by
  still: Box[], // and those that stay where they are
  windowHeight: number
): Slot {
  const up = lookUp(passing, still, windowHeight);
  const side = leanIn(passing, still, windowHeight);
  // Not for the last digits of a fraction.
  return side.share - up.share > 0.01 ? side.slot : up.slot;
}

function lookUp(passing: Box[], still: Box[], bottom: number): KeeperPlace {
  const { width, height } = PEEKING;
  const right = LEFT + width;
  const room = {
    left: 0,
    top: bottom - height - 2,
    right: KEEPER_REACH,
    bottom,
  };
  const above = still.filter((box) => touch(box, room));
  const isInTheWay = passing.some(({ left }) => left < KEEPER_REACH);
  const top = isInTheWay
    ? bottom
    : Math.min(
        bottom,
        Math.max(bottom - height, ...above.map((box) => box.bottom + 2))
      );
  const box = { left: LEFT, top, right, bottom: top + height };
  return {
    slot: { shape: KEEPER, pose: "peek", scale: 1.7, box },
    share: (bottom - top) / height,
  };
}

function leanIn(passing: Box[], still: Box[], bottom: number): KeeperPlace {
  const [from, to] = SHAPES[KEEPER].head;
  const middle = bottom - LYING;
  const largest = 1.35;
  const row = {
    left: 0,
    top: middle + from * largest,
    right: KEEPER_REACH,
    bottom: middle + to * largest,
  };
  const words = [...passing, ...still.filter((box) => touch(box, row))];
  const margin = Math.max(
    0,
    Math.min(...words.map(({ left }) => left - 2), KEEPER_REACH)
  );
  const fitting = margin / scaled(KEEPER, "lean", 1).width;
  const scale = Math.max(1, Math.min(fitting, largest));
  const { width, height } = scaled(KEEPER, "lean", scale);
  const right = Math.min(width, margin);
  const top = middle + from * scale;
  const box = { left: right - width, top, right, bottom: top + height };
  return {
    slot: { shape: KEEPER, pose: "lean", scale, box, fromLeft: true },
    share: right / width,
  };
}
