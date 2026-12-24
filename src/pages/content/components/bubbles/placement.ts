import { grow, isInside, mirror, touch, Walls } from "./boxes";
import type { Box } from "./bubbleShape";
import type { Pose, ShapeName } from "./creatureShapes";
import { type Crew, mirrorCrew } from "./crew";
import { type Ground, Search, type Start } from "./crewSearch";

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

export type Side = "left" | "right";

export interface Sentence {
  lines: Box[];
  after?: Box[]; // the lines up to the end of its block, unless it is too long
  side: Side; // on which it is read on, and the creatures go there first
  ends: Record<Side, End>;
}

/** The line in which other words stand beside a sentence, on one side of it. */
interface End {
  at: number; // which line of the sentence
  x: number; // where those words end
  endsBlock: boolean; // and nothing follows below
}

export interface Scene {
  sentence: Sentence;
  near: Surroundings;
  columns: Box[]; // that a sidebar passes through while the page scrolls
  taken: Box[]; // by other crowds
  bounds: Box;
  before?: Pose; // of the crowd placed before this one
}

const HIDDEN_ENDS = 3; // px of other words that nobody would see underlined
const FEW_LINES = 3; // of other words that may be underlined without need
const FOOTNOTES = 160; // px of them, which may be in a line of their own

/**
 * Null when there is no place where they would not cover anything. As many of
 * them as fit, for a few say more than one does, and one that is a little small
 * says more than none.
 */
export function placeCrew(shapes: ShapeName[], scene: Scene): Crew | null {
  const { side, after = [] } = scene.sentence;
  const sides = [side, side === "right" ? "left" : "right"] as const;
  // Where nobody has to go whenever a sidebar comes by.
  const clear = sides.map((side) => new Place(side, scene, scene.columns));
  const all = sides.map((side) => new Place(side, scene, []));
  return (
    findFirst(clear, shapes) ??
    // Of a whole crowd some are always there.
    (shapes.length > 1 ? all[0].find(shapes) : null) ??
    findAny(clear, shapes) ??
    (after.length <= FEW_LINES
      ? findAny([new Place(side, scene, scene.columns, true)], shapes)
      : null) ??
    findAny(all, shapes) ??
    findAny([new Place(side, scene, [], true)], shapes)
  );
}

function findAny(places: Place[], shapes: ShapeName[]): Crew | null {
  for (let count = shapes.length; count > 0; count--) {
    const crew = findFirst(places, shapes, { count });
    if (crew) return crew;
  }
  return findFirst(places, shapes, { count: 1, isSmall: true });
}

function findFirst(places: Place[], shapes: ShapeName[], how?: How) {
  for (const place of places) {
    const crew = place.find(shapes, how);
    if (crew) return crew;
  }
  return null;
}

interface How {
  count?: number; // of them. The others take turns
  isSmall?: boolean;
}

/** One side of a sentence. The left one is looked at in a mirror. */
class Place {
  private readonly scene: Scene;
  private readonly isMirrored: boolean;
  private grounds?: Ground[];

  constructor(
    side: Side,
    scene: Scene,
    private readonly columns: Box[],
    private readonly isAtEnd = false // of the paragraph, further down
  ) {
    this.isMirrored = side === "left";
    this.scene = scene;
  }

  find(all: ShapeName[], { count = all.length, isSmall }: How = {}) {
    const shapes = all.slice(0, count);
    const isForAll = count === 1 && all.length > 1;
    for (const ground of (this.grounds ??= this.look())) {
      const search = new Search(shapes, { ...ground, isSmall });
      const crew = search.run(isForAll);
      if (crew) return this.isMirrored ? mirrorCrew(crew) : crew;
    }
    return null;
  }

  private look(): Ground[] {
    const { isMirrored, isAtEnd, columns } = this;
    const scene = isMirrored ? mirrorScene(this.scene) : this.scene;
    const { sentence, bounds, before } = scene;
    const starts = isAtEnd ? endOf(sentence) : startsOf(sentence);
    const beside = isMirrored ? columns.map(mirror) : columns;
    // A picture without a link is no word, but they look better beside it.
    return [() => true, ({ isLink }: Picture) => isLink].map((isInTheWay) => {
      const walls = new Walls([...wallsIn(scene, isInTheWay), ...beside]);
      return { starts, walls, bounds, before, isMirrored };
    });
  }
}

function mirrorScene({ sentence, near, taken, bounds, ...rest }: Scene): Scene {
  return {
    ...rest,
    sentence: mirrorSentence(sentence),
    near: {
      words: near.words.map(mirror),
      controls: near.controls.map(mirror),
      pictures: near.pictures.map(mirror),
      frames: near.frames.map(mirror),
      rules: near.rules.map(mirror),
    },
    taken: taken.map(mirror),
    bounds: mirror(bounds),
  };
}

function mirrorSentence({ lines, after, side, ends }: Sentence): Sentence {
  const { left, right } = ends;
  return {
    lines: lines.map(mirror),
    after: after?.map(mirror),
    side: side === "left" ? "right" : "left",
    ends: { left: { ...right, x: -right.x }, right: { ...left, x: -left.x } },
  };
}

function wallsIn(
  { sentence, near, taken }: Pick<Scene, "sentence" | "near" | "taken">,
  isInTheWay: (picture: Picture) => boolean
): Box[] {
  const end = sentence.lines[sentence.lines.length - 1];
  return [
    ...wordsAndControls(near, end),
    ...near.pictures.filter((box) => !isInside(end, box) && isInTheWay(box)),
    ...near.rules,
    // Standing against a frame is fine, standing on what is in it is not.
    ...near.frames
      .filter((box) => !isInside(end, box))
      .map((box) => grow(box, -5, 0)),
    ...taken.map((box) => grow(box, 2)),
  ];
}

/** What nobody may cover. Without a player or the like behind the sentence. */
export function wordsAndControls(near: Surroundings, end?: Box): Box[] {
  const isBehind = (box: Box) => !!end && isInside(end, box);
  return [...near.words, ...near.controls.filter((box) => !isBehind(box))];
}

/** Whether a crew still covers nothing where it is, and is with its words. */
export function isStillFree(
  crew: Crew,
  scene: Pick<Scene, "near" | "taken" | "bounds"> & Partial<Scene>
): boolean {
  const { near, sentence, taken, bounds } = scene;
  if (sentence && !isJoined(crew, sentence)) return false;
  const walls = sentence
    ? wallsIn({ near, sentence, taken }, ({ isLink }) => isLink)
    : [...wordsAndControls(near), ...taken];
  const parts = crew.stroke ? [...crew.seen, crew.stroke.solid] : crew.seen;
  return parts.every(
    (part) =>
      part.left >= bounds.left - 1 &&
      part.right <= bounds.right + 1 &&
      part.bottom <= bounds.bottom &&
      !walls.some((wall) => touch(part, wall))
  );
}

/** Whether its stroke leaves the words where one of their lines ends. */
function isJoined({ stroke }: Crew, sentence: Sentence): boolean {
  if (!stroke) return true;
  const { from, isMirrored } = stroke;
  const there = isMirrored ? mirrorSentence(sentence) : sentence;
  const x = isMirrored ? -from.x : from.x;
  return [...startsOf(there), ...endOf(there)].some(
    ({ x: startX, line }) =>
      Math.abs(startX - x) < 2 && Math.abs(line.bottom - from.y) < 2
  );
}

/** The right end of every line, for each of them can go on into the margin. */
function startsOf(sentence: Sentence): Start[] {
  const { lines, side, ends, after = [] } = sentence;
  const { at, x, endsBlock } = ends.right;
  const length = after.reduce((sum, { left, right }) => sum + right - left, 0);
  const isAlmostAtEnd = side === "right" && length < FOOTNOTES;
  const starts = lines.map((line, i): Start => {
    const { right } = line;
    if (i !== at) return { x: right, line, sinks: false, trail: [], cost: 0 };
    const rest = x - right;
    const isLong = rest > HIDDEN_ENDS;
    return {
      x: Math.max(x, right),
      line,
      sinks: endsBlock,
      trail: isLong ? [{ ...line, left: right, right: x }] : [],
      cost: isLong && !endsBlock ? 10 + rest * 0.02 : 0,
    };
  });
  return isAlmostAtEnd ? [...starts, ...endOf(sentence)] : starts;
}

/** Where the paragraph ends, with all of the words until there underlined. */
function endOf({ after }: Sentence): Start[] {
  const line = after?.at(-1);
  if (!line) return [];
  return [{ x: line.right, line, sinks: true, trail: after!, cost: 10 }];
}

/** Where a "zz" may go up without covering a word. One snores for all. */
export function snoreAt(
  { pose, slots }: Crew,
  near: Surroundings,
  bounds: Box
): { slot: number; x: number; y: number } | undefined {
  for (let slot = slots.length - 1; slot >= 0; slot--) {
    const { box, scale, fromLeft } = slots[slot];
    const { left, top, right, bottom } = box;
    const head = pose === "hang" ? top + 13 * scale : top;
    const aside = fromLeft ? right - 10 : left - 8;
    const spots =
      pose === "lean"
        ? [
            [aside, top - 12],
            [aside, bottom - 4],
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
