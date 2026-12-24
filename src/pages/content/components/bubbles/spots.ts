import { type Bars, theWindow } from "./bars";
import { shared, shift } from "./boxes";
import type { BubblePlace } from "./bubblePlacement";
import type { Box, BubbleContent, Point } from "./bubbleShape";
import { creatureFor } from "./creatureShapes";
import { type Crowd, isNew } from "./groups";
import { type Crew, recast } from "./crew";
import type { ScrollFrame } from "./scrollFrame";
import type { Ledge } from "./survey";
import type { PageComment } from "./usePageBubbles";

const FAR = 1000; // px. No bubble is that far from its sentence

/** What a crowd says. */
export interface Say {
  who: number | "all"; // of its comments
  isAsked: boolean; // by the reader
  isWhole: boolean; // a long comment, not cut
  turn: number; // a new one whenever someone begins to speak
  since: number;
  content: BubbleContent;
  place: BubblePlace | null; // relative to the sentence, like the crew
}

/** What steps aside for a header or a sidebar that the page scrolls under. */
export interface Covered {
  slots: boolean[];
  stroke: boolean;
  bubble: boolean;
}

/** A crowd and where it is. Replaced and not modified, for React. */
export interface Spot {
  crowd: Crowd;
  frame: ScrollFrame;
  ledge: Ledge | null; // for a comment on the whole page, once it has found one
  // Relative to the first line of the sentence, or the ledge. Null when there is
  // no place for it.
  crew: Crew | null;
  since?: number; // when it first came into sight
  snore?: { slot: number; x: number; y: number };
  marks: Box[]; // the lines of the sentence, relative like the crew
  edge: number; // right end of the window or of what scrolls, like that
  isInRow: boolean; // the marker runs on under the other cells of a table
  say: Say | null;
  covered: Covered;
  isDark: boolean;
  paper: string; // the color of the page there
}

/** What a spot moves with. Null for one that has no ledge yet. */
export function elementOf({ crowd: { range }, ledge }: Spot): Element | null {
  return range ? range.startContainer.parentElement : ledge?.element ?? null;
}

export const NO_CREW: Pick<Crew, "slots" | "stroke"> = {
  slots: [],
  stroke: null,
};

export const NOTHING_COVERED: Covered = {
  slots: [],
  stroke: false,
  bubble: false,
};

/** Which of the crew has the word, -1 for none. */
export function speakerOf({ crew, say }: Spot): number {
  if (!say) return -1;
  if (say.who === "all") return say.place?.speaker ?? -1;
  return Math.min(say.who, crew!.slots.length - 1);
}

/** The comment whose words are there to be read. */
export function heard({ crowd, say, covered }: Spot): PageComment | undefined {
  if (!say?.place || "hush" in say.content || covered.bubble) return undefined;
  return crowd.comments[say.who === "all" ? say.place.speaker : say.who];
}

/** Its crew while this one speaks, who may have no place of their own. */
export function crewFor({ crowd, crew }: Spot, who: number | "all"): Crew {
  const { slots } = crew!;
  if (who === "all" || who < slots.length) return crew!;
  const { shape } = creatureFor(crowd.comments[who].id);
  return {
    ...crew!,
    slots: [...slots.slice(0, -1), recast(slots[slots.length - 1], shape)],
  };
}

export class Spots {
  isChanged = false;
  readonly drawn = new Set<string>(); // those in the window
  // Of each sentence or ledge in its frame. Not in the spot, because it is written to
  // the page without rendering anything.
  readonly corners = new Map<string, Point>();

  private spots = new Map<string, Spot>();

  constructor(private readonly bars: Bars) {}

  /** With a new range for each sentence, after a pass over the page. */
  update(crowds: Crowd[], frameOf: (crowd: Crowd) => ScrollFrame): void {
    const spots = new Map<string, Spot>();
    for (const crowd of crowds) {
      const known = this.spots.get(crowd.id) ?? {
        ledge: null,
        crew: null,
        marks: [],
        edge: 0,
        isInRow: false,
        say: null,
        covered: NOTHING_COVERED,
        isDark: false,
        paper: "",
      };
      spots.set(crowd.id, { ...known, crowd, frame: frameOf(crowd) });
    }
    this.spots = spots;
    this.isChanged = true;
  }

  get(id: string): Spot | undefined {
    return this.spots.get(id);
  }

  all(): Spot[] {
    return [...this.spots.values()];
  }

  change(id: string, change: Partial<Spot>): void {
    this.spots.set(id, { ...this.spots.get(id)!, ...change });
    this.isChanged = true;
  }

  /** The top left of a sentence or a ledge in the window. */
  corner({ crowd, frame }: Spot): Point {
    const { x, y } = this.corners.get(crowd.id) ?? { x: 0, y: 0 };
    return { x: x + frame.origin.x, y: y + frame.origin.y };
  }

  setCorner(id: string, { left, top }: Box, { origin }: ScrollFrame): void {
    this.corners.set(id, { x: left - origin.x, y: top - origin.y });
  }

  /** Whether it is within so many window heights of the window. */
  isWithin(spot: Spot, windows: number): boolean {
    const { y } = this.corner(spot);
    const { innerHeight } = window;
    return y > -innerHeight * windows - 100 && y < innerHeight * (windows + 1);
  }

  /**
   * Whom a crowd has to mind. Nobody minds what the reader has just posted, or
   * the page would see it from what the others do.
   */
  private neighbors(spot: Spot): Spot[] {
    return this.all().filter(
      ({ crowd }) =>
        crowd.id !== spot.crowd.id && (isNew(spot.crowd) || !isNew(crowd))
    );
  }

  /** What the other crowds stand on, or also what their bubbles lie on. */
  takenFrom(
    spot: Spot,
    { withBubbles = false, ofPosted = false } // only by the reader's own
  ): Box[] {
    const boxes = this.neighbors(spot)
      .filter(({ crowd }) => !ofPosted || isNew(crowd))
      .filter(({ frame }) => frame === spot.frame)
      .flatMap((other) => this.boxesOf(other, { withBubbles }));
    const { panel } = this.bars;
    if (panel && isNew(spot.crowd)) {
      // Whoever writes in the panel would not see it there, nor after they have
      // scrolled a little.
      const { y } = this.corner(spot);
      boxes.push({ ...panel, top: y - FAR, bottom: y + FAR });
    }
    return boxes;
  }

  /** What it stands on, in the window. */
  boxesOf(spot: Spot, { withBubbles }: { withBubbles: boolean }): Box[] {
    const { crew, say } = spot;
    if (!crew) return [];
    const boxes = [...crew.seen];
    if (crew.stroke) boxes.push(crew.stroke.solid);
    if (withBubbles && say?.place) boxes.push(say.place.box);
    const { x, y } = this.corner(spot);
    return boxes.map((box) => shift(box, x, y));
  }

  /** How the crowd above it holds on to its sentence. */
  poseAbove(spot: Spot) {
    const { y } = this.corner(spot);
    const [above] = this.neighbors(spot)
      .filter((other) => other.crew && this.corner(other).y < y)
      .sort((a, b) => this.corner(b).y - this.corner(a).y);
    return above?.crew?.slots[0].pose;
  }
}

/** The part of a frame that is in the window. */
export function inSight({ view }: ScrollFrame): Box {
  return shared(view, theWindow());
}
