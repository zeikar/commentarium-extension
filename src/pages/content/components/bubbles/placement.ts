import { grow, isInside, shift, touch, Walls } from "./boxes";
import type { Box } from "./bubbleShape";
import { type Pose, SHAPES, type ShapeName } from "./creatureShapes";
import { type Crew, lineUps, type Row, scaled } from "./crew";
import { drawStroke } from "./stroke";

/**
 * Where the creatures of a sentence stand, hang or lean. Pure: survey.ts says
 * what is on the page. All boxes are in the same coordinates, whichever.
 */

/** What there is around a sentence. */
export interface Surroundings {
  words: Box[]; // text, line by line
  controls: Box[]; // buttons, fields, links without text, players
  pictures: Picture[];
  frames: Box[]; // with a border or a background of their own
  rules: Box[]; // lines, like the one under a heading
}

export interface Picture extends Box {
  isLink: boolean;
}

export interface Sentence {
  lines: Box[];
  lineEnd: number; // where the words in its last line end
  endsBlock: boolean; // nothing follows it in its paragraph
}

export interface Scene {
  sentence: Sentence;
  near: Surroundings;
  taken: Box[]; // by other crowds
  bounds: Box;
  before?: Pose; // of the crowd placed before this one
}

const SMALLEST = 36; // px high. Any smaller and it has no face

/** Null when there is no place where they would not cover anything. */
export function placeCrew(shapes: ShapeName[], scene: Scene): Crew | null {
  // A picture without a link is no word, but they look better beside it.
  return (
    placeAmong(wallsIn(scene), shapes, scene) ??
    placeAmong(
      wallsIn(scene, ({ isLink }) => isLink),
      shapes,
      scene
    )
  );
}

function wallsIn(
  { sentence, near, taken }: Scene,
  mayNotCover: (picture: Picture) => boolean = () => true
): Walls {
  const end = sentence.lines[sentence.lines.length - 1];
  return new Walls([
    ...wordsAndControls(near, end),
    ...near.pictures.filter((box) => !isInside(end, box) && mayNotCover(box)),
    ...near.rules,
    // Standing against a frame is fine, standing on what is in it is not.
    ...near.frames
      .filter((box) => !isInside(end, box))
      .map((box) => grow(box, -5, 0)),
    ...taken.map((box) => grow(box, 2)),
  ]);
}

function placeAmong(
  walls: Walls,
  shapes: ShapeName[],
  scene: Scene,
  isForAll = false // one creature for a crowd
): Crew | null {
  const search = new Search(shapes, scene, walls);
  for (const start of startsOf(scene.sentence)) {
    search.stand(start);
    if (shapes.length > 1) continue;
    // The others take turns in its place, and not all of them have arms.
    if (!isForAll) search.hang(start);
    search.lean(start);
  }
  if (search.best) return finish(search.best, scene.bounds);
  return shapes.length > 1
    ? placeAmong(walls, shapes.slice(0, 1), scene, true)
    : null;
}

/** What nobody may cover. Without a player or the like behind the sentence. */
export function wordsAndControls(near: Surroundings, end?: Box): Box[] {
  const isBehind = (box: Box) => !!end && isInside(end, box);
  return [...near.words, ...near.controls.filter((box) => !isBehind(box))];
}

/** Whether a crew still covers nothing where it is. */
export function isStillFree(
  crew: Crew,
  scene: Pick<Scene, "near" | "taken" | "bounds"> & Partial<Scene>
): boolean {
  const { near, sentence, taken, bounds } = scene;
  const walls = [...wordsAndControls(near, sentence?.lines.at(-1)), ...taken];
  const parts = crew.stroke ? [...crew.seen, crew.stroke.solid] : crew.seen;
  return parts.every(
    (part) =>
      part.right <= bounds.right + 1 &&
      part.bottom <= bounds.bottom &&
      !walls.some((wall) => touch(part, wall))
  );
}

/** Where the marker leaves the words. */
export interface Start {
  x: number;
  line: Box;
  isLast: boolean;
  underlines: boolean;
  cost: number;
}

/** The end of every line, for each of them can go on into the margin. */
function startsOf({ lines, lineEnd, endsBlock }: Sentence): Start[] {
  const last = lines[lines.length - 1];
  const rest = lineEnd - last.right;
  return lines.map((line) => {
    if (line !== last) {
      const { right: x } = line;
      return { x, line, isLast: false, underlines: false, cost: 0 };
    }
    return {
      x: Math.max(lineEnd, last.right),
      line,
      isLast: true,
      underlines: rest > 3,
      cost: rest > 3 && !endsBlock ? 10 + rest * 0.02 : 0,
    };
  });
}

interface Found extends Pick<Crew, "slots" | "seen"> {
  pose: "stand" | "hang" | "lean";
  cost: number;
  start: Start;
  ground: number; // what they stand on, or the bar they hang from
}

class Search {
  best?: Found;

  constructor(
    private readonly shapes: ShapeName[],
    private readonly scene: Scene,
    private readonly walls: Walls
  ) {}

  /** On the end of the marker stroke. */
  stand(start: Start): void {
    const alone = this.shapes.length === 1;
    const { endsBlock } = this.scene.sentence;
    // At the end of a paragraph the ground may sink into the gap below. Where
    // the next line is close, the stroke has to stay above it.
    const drops = [0, -2, -4, -6];
    if (start.isLast && endsBlock) for (let i = 1; i < 28; i++) drops.push(i);
    const least = Math.max(...this.shapes.map(smallestScale));

    for (let scale = alone ? 1.4 : 1.15; scale > least - 0.001; scale -= 0.05) {
      for (const row of lineUps(this.shapes, scale)) {
        for (const drop of drops) {
          const cost =
            start.cost +
            (1.4 - scale) * (alone ? 95 : 60) +
            Math.abs(drop) * 0.8 +
            (alone && this.scene.before === "stand" ? 14 : 0) +
            row.cost;
          this.standAt(start, start.line.bottom - 1 + drop, row, cost);
        }
      }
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
      right: x + row.width + 7,
      bottom: ground + 6,
    };
    if (this.walls.at(stroke)) return;
    // On its way down there.
    const bend = { ...stroke, top: start.line.top + 4, right: start.x + 34 };
    if (ground > start.line.bottom && this.walls.at(bend)) return;
    this.offer({
      cost: cost + (x - start.x) * 0.3,
      pose: "stand",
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
  hang(start: Start): void {
    const [shape] = this.shapes;
    if (!SHAPES[shape].arms) return;
    const ground = start.line.bottom - 3;
    for (let scale = 1.35; scale > 0.95; scale -= 0.05) {
      const { width, height } = scaled(shape, "hang", scale);
      const cost =
        start.cost +
        (1.4 - scale) * 95 +
        (this.scene.before === "hang" ? 22 : -16);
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
      if (this.walls.at(stroke)) continue;
      this.offer({
        cost: cost + (x - start.x) * 0.3,
        pose: "hang",
        slots: [{ shape, pose: "hang", scale, box }],
        // Its arms stick out, and it dangles.
        seen: [{ ...grow(box, 4, 0), bottom: box.bottom + 5 }],
        start,
        ground,
      });
    }
  }

  /** From behind the edge of the window, where there is hardly any margin. */
  lean(start: Start): void {
    const [shape] = this.shapes;
    const { head, hips } = SHAPES[shape];
    const { right: edge } = this.scene.bounds;
    const { line } = start;
    for (let scale = 1.5; scale > 0.99; scale -= 0.05) {
      const { width } = scaled(shape, "lean", scale);
      for (let dy = -44; dy <= 44; dy += 2) {
        const ground = (line.top + line.bottom) / 2 + dy;
        const box = {
          left: edge - width,
          top: ground - head[1] * scale,
          right: edge,
          bottom: ground - head[0] * scale,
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
        if (this.isTaken(part) || this.walls.at(stroke)) continue;
        this.offer({
          cost,
          pose: "lean",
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
    let x = from;
    for (let i = 0; i < parts.length; ) {
      if (this.isWorse(cost + (x - from) * 0.3)) return null;
      const part = shift(parts[i], x, 0);
      if (!isInside(part, this.scene.bounds)) return null;
      const wall = this.walls.at(part);
      if (wall) {
        x = Math.max(x + 0.5, wall.right - parts[i].left);
        i = 0;
      } else i++;
    }
    return x;
  }

  private isTaken(part: Box): boolean {
    return !isInside(part, this.scene.bounds) || !!this.walls.at(part);
  }

  private isWorse(cost: number): boolean {
    return !!this.best && cost >= this.best.cost;
  }

  private offer(found: Found): void {
    if (!this.isWorse(found.cost)) this.best = found;
  }
}

function finish({ start, ground, ...crew }: Found, bounds: Box): Crew {
  const { pose, slots, seen } = crew;
  const [first] = slots;
  const middle = (first.box.left + first.box.right) / 2;
  const end = {
    stand: Math.max(...seen.map(({ right }) => right)) + 7,
    hang: middle + 15 * first.scale,
    lean: first.box.left + 3,
  }[pose];
  return {
    pose,
    slots,
    seen,
    stroke: drawStroke(start, pose, ground, Math.min(end, bounds.right - 1)),
    underlines: start.underlines,
  };
}

/** Where a "zz" may go up without covering a word. One snores for all. */
export function snoreAt(
  { pose, slots }: Crew,
  near: Surroundings,
  bounds: Box
): { slot: number; x: number; y: number } | undefined {
  for (let slot = slots.length - 1; slot >= 0; slot--) {
    const { box, scale } = slots[slot];
    const { left, top, right, bottom } = box;
    const head = pose === "hang" ? top + 13 * scale : top;
    const spots =
      pose === "lean"
        ? [
            [left - 8, top - 12],
            [left - 8, bottom - 4],
          ]
        : [
            [right - 5, head - 2],
            [right, head + 6],
            [left - 17, head - 2],
          ];
    const walls = new Walls([
      ...near.words,
      ...near.controls,
      ...slots.filter((_, i) => i !== slot).map((other) => other.box),
    ]);
    const free = spots.find(([x, y]) => {
      const zz = { left: x - 2, top: y - 11, right: x + 21, bottom: y + 15 };
      return zz.right < bounds.right && !walls.at(zz);
    });
    if (free) return { slot, x: free[0] - left, y: free[1] - top };
  }
  return undefined;
}

function smallestScale(shape: ShapeName): number {
  const { hips, height } = SHAPES[shape];
  return hips ? Math.max(0.86, SMALLEST / height) : 0.88;
}
