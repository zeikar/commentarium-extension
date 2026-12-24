import type { Box } from "./bubbleShape";
import { creatureFor } from "./creatureShapes";
import { isNew } from "./groups";
import { type Crew, moveCrew } from "./crew";
import { isStillOver, perch } from "./perch";
import { isStillFree, type Surroundings } from "./placement";
import type { Speech } from "./speech";
import type { Spot, Spots } from "./spots";
import { type Ledge, ledgeLine, survey } from "./survey";

const APART = 640; // px, from one to the next
const HEADROOM = 200; // px, for a creature and its bubble over a ledge
// The first one is the biggest thing on the first screen.
const [LARGEST_FIRST, LARGEST] = [1.8, 1.5];

/**
 * Those with a comment on the whole page. No sentence tells them where to be,
 * so each looks over some ledge near the reader: a box, a picture or a line.
 */
export class Visitors {
  private lookedAt?: number; // how far the page was scrolled

  constructor(private readonly spots: Spots, private readonly speech: Speech) {}

  /** The page has changed, and there may be other ledges. */
  lookAgain(): void {
    this.lookedAt = undefined;
  }

  /** Whether some have no ledge, and may find one where the page is now. */
  areLooking(): boolean {
    const { scrollY, innerHeight } = window;
    const isKnown =
      this.lookedAt !== undefined &&
      Math.abs(scrollY - this.lookedAt) < innerHeight / 2;
    return !isKnown && this.homeless().length > 0;
  }

  /** In the window and the one below it. Returns who has found one. */
  findLedges(): Spot[] {
    this.lookedAt = window.scrollY;
    const looking = this.homeless();
    const near = survey(document.body, {
      left: 0,
      top: -HEADROOM,
      right: document.documentElement.clientWidth,
      bottom: window.innerHeight * 2 + HEADROOM,
    });
    const found: Spot[] = [];
    const ledges = near.ledges
      .map((ledge) => ({ ledge, line: ledgeLine(ledge) }))
      .filter(({ line }) => line.top > 0)
      .sort((a, b) => a.line.top - b.line.top);
    for (const { ledge, line } of ledges) {
      if (looking.length === 0) break;
      const mayBeHere = isNew(looking[0].crowd) || !this.isCrowded(line);
      if (!mayBeHere || !this.settle(looking[0], ledge, near)) continue;
      found.push(looking.shift()!);
    }
    return found;
  }

  /** Its place over the ledge it has, or another one there. */
  findPlace(spot: Spot, old: Crew | null, near: Surroundings): Crew | null {
    if (!spot.ledge?.element.isConnected) return null;
    const ledge = ledgeLine(spot.ledge);
    const { bounds } = spot.frame;
    const taken = this.spots.takenFrom(spot, { withBubbles: true });
    if (old && isStillOver(old, ledge)) {
      if (isStillFree(old, { near, taken, bounds })) return old;
    }
    const [{ id }] = spot.crowd.comments;
    const isFirst = this.all()[0].crowd.id === id;
    const largest = isFirst ? LARGEST_FIRST : LARGEST;
    const { x, y } = this.spots.corner(spot);
    return perch(
      creatureFor(id).shape,
      { ledge, near, taken, bounds, largest },
      (crew) => {
        const there = { ...spot, crew: moveCrew(crew, -x, -y) };
        return this.speech.hasRoom(there, near);
      }
    );
  }

  private settle(spot: Spot, ledge: Ledge, near: Surroundings): boolean {
    const { id } = spot.crowd;
    this.spots.setCorner(id, ledgeLine(ledge), spot.frame);
    // Whatever it was saying, it was saying it somewhere else. An answer gets
    // another place there.
    const say = spot.say?.isAsked ? { ...spot.say, place: null } : null;
    const there = { ...spot, ledge, say };
    const crew = this.findPlace(there, null, near);
    if (!crew) return false;
    const { x, y } = this.spots.corner(there);
    this.spots.change(id, { ledge, say, crew: moveCrew(crew, -x, -y) });
    return true;
  }

  private isCrowded({ top }: Box): boolean {
    return this.all().some(
      (spot) => spot.crew && Math.abs(this.spots.corner(spot).y - top) < APART
    );
  }

  /** The reader's new ones first, who should be seen without scrolling. */
  private homeless(): Spot[] {
    return this.all()
      .filter(({ crew }) => !crew)
      .sort((a, b) => Number(isNew(b.crowd)) - Number(isNew(a.crowd)));
  }

  private all(): Spot[] {
    return this.spots.all().filter(({ crowd }) => !crowd.range);
  }
}
