import { grow, isInside, shift, type Walls } from "./boxes";
import type { Box } from "./bubbleShape";
import { type Pose, SHAPES, type ShapeName } from "./creatureShapes";
import { type Crew, lineUps, type Row, scaled } from "./crew";
import { drawStroke } from "./stroke";

const SMALLEST = 36; // px high. Any smaller and it has no face
const SMALLEST_OF_ALL = 27; // where there would be nobody otherwise
const SMALLEST_IN_CROWD = 0.86; // scale. There it is the crowd that is seen

/** Where the marker leaves the words. */
export interface Start {
  x: number;
  line: Box;
  sinks: boolean; // for nothing follows below
  trail: Box[]; // the words that it runs on under before, line by line
  cost: number;
}

interface Found extends Pick<Crew, "slots" | "seen"> {
  cost: number;
  start: Start;
  ground: number; // what they stand on, or the bar they hang from
}

export interface Ground {
  starts: Start[];
  walls: Walls;
  bounds: Box;
  before?: Pose; // of the crowd above this one
  isMirrored: boolean; // the marker goes to the left on the page
  isSmall?: boolean; // they may be smaller than they should be
}

/**
 * Tries every place to the right of the words, and keeps the one that looks
 * best. For the left side it is the same in a mirror (placement.ts).
 */
export class Search {
  private best?: Found;

  constructor(
    private readonly shapes: ShapeName[],
    private readonly ground: Ground
  ) {}

  /** `isForAll` is for one creature that others take turns with. */
  run(isForAll: boolean): Crew | null {
    for (const start of this.ground.starts) {
      this.stand(start);
      if (this.shapes.length > 1) continue;
      // Not all of the others have arms.
      if (!isForAll) this.hang(start);
      this.lean(start);
    }
    return this.best ? finish(this.best, this.ground) : null;
  }

  /** On the end of the marker stroke. */
  private stand(start: Start): void {
    const alone = this.shapes.length === 1;
    // At the end of a paragraph the ground may sink into the gap below. Where
    // the next line is close, the stroke has to stay above it.
    const drops = [0, -2, -4, -6];
    if (start.sinks) for (let i = 1; i < 28; i++) drops.push(i);
    const smallest = this.ground.isSmall ? SMALLEST_OF_ALL : SMALLEST;
    const least = alone
      ? smallestScale(this.shapes[0], smallest)
      : SMALLEST_IN_CROWD;

    for (let scale = alone ? 1.4 : 1.15; ; scale -= 0.05) {
      scale = Math.max(scale, least);
      for (const row of lineUps(this.shapes, scale, this.ground.isMirrored)) {
        for (const drop of drops) {
          const cost =
            start.cost +
            (1.4 - scale) * (alone ? 95 : 60) +
            Math.abs(drop) * 0.8 +
            (alone && this.ground.before === "stand" ? 14 : 0) +
            row.cost;
          this.standAt(start, start.line.bottom - 1 + drop, row, cost);
        }
      }
      if (scale === least) break;
    }
  }

  private standAt(start: Start, ground: number, row: Row, cost: number): void {
    const parts = row.seen.map((box) => ({
      left: box.left - 1,
      top: box.top + ground - 2,
      right: box.right + 1,
      bottom: box.bottom + ground,
    }));
    const x = this.slide(parts, start.x + 3, cost);
    if (x === null) return;
    const stroke = {
      left: start.x + 4,
      top: ground - 3,
      right: x + row.width,
      bottom: ground + 6,
    };
    const { walls } = this.ground;
    if (walls.at(stroke)) return;
    // On its way down there.
    const bend = { ...stroke, top: start.line.top + 4, right: start.x + 34 };
    if (ground > start.line.bottom && walls.at(bend)) return;
    this.offer({
      cost: cost + (x - start.x) * 0.3,
      slots: row.slots.map((slot) => ({
        ...slot,
        box: shift(slot.box, x, ground),
      })),
      seen: row.seen.map((box) => shift(box, x, ground)),
      start,
      ground,
    });
  }

  /** From it, by two arms. */
  private hang(start: Start): void {
    const [shape] = this.shapes;
    if (!SHAPES[shape].arms) return;
    const ground = start.line.bottom - 3;
    for (let scale = 1.35; scale > 0.95; scale -= 0.05) {
      const { width, height } = scaled(shape, "hang", scale);
      const cost =
        start.cost +
        (1.4 - scale) * 95 +
        (this.ground.before === "hang" ? 22 : -16);
      const part = {
        left: -5,
        top: ground - 2,
        right: width + 5,
        bottom: ground + height + 7,
      };
      const x = this.slide([part], start.x + 6, cost);
      if (x === null) continue;
      const box = {
        left: x,
        top: ground,
        right: x + width,
        bottom: ground + height,
      };
      const stroke = {
        left: start.x + 4,
        top: start.line.top + 3,
        right: box.right + 3,
        bottom: start.line.bottom + 2,
      };
      if (this.ground.walls.at(stroke)) continue;
      this.offer({
        cost: cost + (x - start.x) * 0.3,
        slots: [{ shape, pose: "hang", scale, box }],
        // Its arms stick out, and it dangles.
        seen: [{ ...grow(box, 4, 0), bottom: box.bottom + 5 }],
        start,
        ground,
      });
    }
  }

  /** From behind the edge of the window, where there is hardly any margin. */
  private lean(start: Start): void {
    const [shape] = this.shapes;
    const { head, hips } = SHAPES[shape];
    const [top, bottom] = this.ground.isMirrored ? head : [-head[1], -head[0]];
    const { walls, bounds } = this.ground;
    const { right: edge } = bounds;
    const { line } = start;
    for (let scale = 1.5; scale > 0.99; scale -= 0.05) {
      const { width } = scaled(shape, "lean", scale);
      for (let dy = -44; dy <= 44; dy += 2) {
        const ground = (line.top + line.bottom) / 2 + dy;
        const box = {
          left: edge - width,
          top: ground + top * scale,
          right: edge,
          bottom: ground + bottom * scale,
        };
        const cost =
          start.cost +
          // Without legs there is not much of a head to see.
          (hips ? 24 : 70) +
          Math.abs(dy) * 0.5 +
          (1.5 - scale) * 50 +
          Math.max(0, box.left - start.x) * 0.3;
        if (box.left < start.x + 3 || this.isWorse(cost)) continue;
        const stroke = {
          left: start.x + 4,
          top: line.bottom - 6,
          right: box.left,
          bottom: line.bottom,
        };
        const part = { ...box, top: box.top - 2 };
        if (!isInside(part, bounds) || walls.at(part) || walls.at(stroke))
          continue;
        this.offer({
          cost,
          slots: [{ shape, pose: "lean", scale, box }],
          seen: [box],
          start,
          ground,
        });
      }
    }
  }

  /**
   * How far right these boxes have to go until nothing is in their way. Null
   * when that is too far. Whatever is in the way is so until they are past it,
   * so there is no need to try every pixel.
   */
  private slide(parts: Box[], from: number, cost: number): number | null {
    const { walls, bounds } = this.ground;
    let x = from;
    for (let i = 0; i < parts.length; ) {
      if (this.isWorse(cost + (x - from) * 0.3)) return null;
      const part = shift(parts[i], x, 0);
      if (!isInside(part, bounds)) return null;
      const wall = walls.at(part);
      if (wall) {
        x = Math.max(x + 0.5, wall.right - parts[i].left);
        i = 0;
      } else i++;
    }
    return x;
  }

  private isWorse(cost: number): boolean {
    return !!this.best && cost >= this.best.cost;
  }

  private offer(found: Found): void {
    if (!this.isWorse(found.cost)) this.best = found;
  }
}

function finish(
  { start, ground, slots, seen }: Found,
  { walls, bounds }: Ground
): Crew {
  const [first] = slots;
  const pose = first.pose as "stand" | "hang" | "lean";
  const middle = (first.box.left + first.box.right) / 2;
  const feet = Math.max(...seen.map(({ right }) => right));
  // A little further, if there is room for that.
  const beyond = {
    left: feet,
    top: ground - 3,
    right: feet + 7,
    bottom: ground + 6,
  };
  const end = {
    stand: Math.min(
      beyond.right,
      ...walls.allAt(beyond).map(({ left }) => left - 1)
    ),
    hang: middle + 15 * first.scale,
    lean: first.box.left + 3,
  }[pose];
  return {
    slots,
    seen,
    stroke: drawStroke(start, pose, ground, Math.min(end, bounds.right - 1)),
    trail: start.trail,
  };
}

function smallestScale(shape: ShapeName, smallest: number): number {
  const { hips, height } = SHAPES[shape];
  const scale = smallest / SMALLEST;
  return scale * (hips ? Math.max(0.86, SMALLEST / height) : 0.88);
}
