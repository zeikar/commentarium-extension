import { around, grow, isInside, shift, touch } from "./boxes";
import type { Bars } from "./bars";
import {
  type BubblePlace,
  placeBubble,
  placeNext,
  type Question,
} from "./bubblePlacement";
import type { Box, BubbleContent } from "./bubbleShape";
import { type BubbleSize, bubbleSizes } from "./bubbleSize";
import { headOf, moveCrew } from "./crew";
import { type Surroundings, wordsAndControls } from "./placement";
import { crewFor, inSight, type Say, type Spot, type Spots } from "./spots";
import { linesOf, survey } from "./survey";

const EDGE = 6; // px between a bubble and the edge of the window
const REACH = 480; // px above and below a sentence where its bubble can be
const PAUSE_MS = 600; // for climbing up, before one begins to speak

/** Who speaks: what the reader asks for, and a few who begin by themselves. */
export class Speech {
  quiet = false;

  private openers: string[] = [];
  private readonly opened = new Set<string>(); // openers that had their turn
  private turns = 0;
  private readonly sizes = new Map<string, BubbleSize[]>();

  constructor(
    private readonly root: ShadowRoot,
    private readonly spots: Spots,
    private readonly bars: Bars
  ) {}

  /** The first crowds as the server sorts them. Everyone else only answers. */
  setOpeners(openers: string[]): void {
    this.openers = openers;
  }

  // ---- when asked ----

  /** Someone was clicked. Whoever is speaking already goes back to sleep. */
  poke(id: string, who: number | "all"): void {
    const say = this.spots.get(id)?.say;
    const isHeard = say?.place && !("hush" in say.content);
    if (isHeard && say.who === who) this.sleep(id);
    else this.speak(id, who);
  }

  sleep(id: string): void {
    this.hadItsTurn(id);
    this.spots.change(id, { say: null });
  }

  speak(id: string, who: number | "all", isWhole = false): void {
    const spot = this.spots.get(id);
    if (!spot?.crew) return;
    this.hadItsTurn(id);
    const place = this.answer(spot, who, isWhole);
    this.say(spot, { who, isWhole, isAsked: true }, place);
  }

  /** The next comment of the crowd, or the one before. */
  step(id: string, by: number): void {
    const spot = this.spots.get(id);
    if (!spot?.crew || !spot.say || spot.say.who === "all") return;
    this.hadItsTurn(id);
    const count = spot.crowd.comments.length;
    const who = (spot.say.who + by + count) % count;
    const place =
      this.answerThere(spot, who, spot.say.place) ??
      this.answer(spot, who, false);
    const { turn } = spot.say;
    this.say(spot, { who, isWhole: false, isAsked: true, turn }, place);
  }

  /**
   * What the reader asked for is shown in any case. It would still rather not
   * cover a word, and if it has to it is the only one that does.
   */
  private answer(
    spot: Spot,
    who: number | "all",
    isWhole: boolean
  ): BubblePlace | null {
    const near = lookAround(spot);
    const creatures = this.spots.takenFrom(spot, { withBubbles: false });
    const everything = this.spots.takenFrom(spot, { withBubbles: true });
    const content = contentOf(spot, who, isWhole);
    // A list can be at any of them.
    const speakers =
      who === "all" ? spot.crew!.slots.map((_, i) => i).slice(-5) : [who];
    const questions = speakers.map((speaker) => ({
      ...this.question(spot, speaker, content, near),
      isAsked: true,
    }));
    const best = (solid: Box[], strict: boolean): BubblePlace | undefined =>
      questions
        .flatMap((q) => placeBubble({ ...q, solid, strict }) ?? [])
        .sort((a, b) => a.cost - b.cost)[0];
    return (
      best(everything, true) ??
      best(creatures, true) ??
      best(creatures, false) ??
      best([], false) ??
      null
    );
  }

  /** In the same spot as the comment before. */
  private answerThere(
    spot: Spot,
    who: number,
    before: BubblePlace | null
  ): BubblePlace | null {
    if (!before) return null;
    const { x, y } = this.spots.corner(spot);
    const content = contentOf(spot, who, false);
    return placeNext(
      {
        ...this.question(spot, who, content, lookAround(spot)),
        solid: this.spots.takenFrom(spot, { withBubbles: false }),
        strict: !before.covers,
        isAsked: true,
      },
      moveBubble(before, x, y)
    );
  }

  // ---- by themselves ----

  /**
   * Lets the openers begin that are in sight. Returns after how long to try
   * again, for one that has only just climbed up.
   */
  open(): number | undefined {
    if (this.quiet || this.opened.size >= this.openers.length) return undefined;
    let soonest: number | undefined;
    for (const id of this.openers) {
      const spot = this.spots.get(id);
      if (!spot?.crew || spot.say || this.opened.has(id)) continue;
      if (!spot.since || !this.isInSight(spot)) continue;
      const pause = spot.since + PAUSE_MS - performance.now();
      if (pause <= 0) this.begin(spot);
      else soonest = Math.min(pause, soonest ?? pause);
    }
    return soonest;
  }

  private isInSight(spot: Spot): boolean {
    const { crew, covered, frame } = spot;
    if (covered.slots.some(Boolean)) return false;
    const { x, y } = this.spots.corner(spot);
    const all = around(crew!.slots.map(({ box }) => box));
    // One pixel more, for one that leans in is right at the edge.
    return isInside(shift(all, x, y), grow(inSight(frame), 1));
  }

  /** Never over a word. "…" where there is no room for more. */
  private begin(spot: Spot): void {
    const near = lookAround(spot);
    const solid = this.spots.takenFrom(spot, { withBubbles: true });
    const tryTo = (who: number, content: BubbleContent) => {
      const question = this.question(spot, who, content, near);
      const place = placeBubble({ ...question, solid, strict: true });
      if (!place) return false;
      this.hadItsTurn(spot.crowd.id);
      this.say(spot, { who, isWhole: false, isAsked: false }, place, content);
      return true;
    };

    // The first comment begins, or the last if there is only room at that end.
    const { length } = spot.crew!.slots;
    for (let i = 0; i < length; i++) {
      const who = (length - i) % length;
      if (tryTo(who, contentOf(spot, who, false))) return;
    }
    // There may be more room once it has scrolled further.
    const share = this.spots.corner(spot).y / window.innerHeight;
    if (share > 0.15 && share < 0.85) tryTo(0, { hush: true });
  }

  // ---- when the page has changed ----

  /** An open bubble stays where it is if it still can. */
  settle(id: string, near: Surroundings, isCrewKept: boolean): void {
    const spot = this.spots.get(id)!;
    const { say, crew, frame } = spot;
    if (!say || !crew) return;
    if (isCrewKept && say.place) {
      const { x, y } = this.spots.corner(spot);
      const box = shift(say.place.box, x, y);
      const { left, right } = frame.bounds;
      const isFree =
        say.place.covers ||
        !near.words.some((word) => touch(grow(box, -10), word));
      if (isFree && box.left >= left && box.right <= right) return;
    }
    if (say.isAsked) {
      this.say(spot, say, this.answer(spot, say.who, say.isWhole));
    } else {
      // It begins again where there is room for it now.
      this.opened.delete(id);
      this.spots.change(id, { say: null });
    }
  }

  // ---- helpers ----

  private question(
    spot: Spot,
    who: number,
    content: BubbleContent,
    near: Surroundings
  ): Omit<Question, "solid" | "strict"> {
    const { crowd, frame } = spot;
    const { x, y } = this.spots.corner(spot);
    const crew = moveCrew(crewFor(spot, who), x, y);
    const speaker = Math.min(who, crew.slots.length - 1);
    const sentence = linesOf(crowd.range);
    const view = grow(inSight(frame), -EDGE);
    const words = wordsAndControls(near, sentence[sentence.length - 1]);
    const bars = this.bars.inkIn(regionOf(spot), frame.element);
    return {
      sizes: this.sizesOf(crowd.id, content, view.bottom - view.top),
      head: headOf(crew.slots[speaker]),
      speaker,
      crew,
      sentence,
      words: [...words, ...bars],
      pictures: near.pictures,
      view,
      hasSteps: crowd.comments.length > 1 && !("list" in content),
      isAsked: false,
    };
  }

  private sizesOf(id: string, content: BubbleContent, maxHeight: number) {
    const key =
      "list" in content ? `${id} ${maxHeight}` : JSON.stringify(content);
    let sizes = this.sizes.get(key);
    if (!sizes) {
      sizes = bubbleSizes(content, this.root, maxHeight);
      this.sizes.set(key, sizes);
    }
    return sizes;
  }

  private say(
    spot: Spot,
    said: Pick<Say, "who" | "isWhole" | "isAsked"> & { turn?: number },
    place: BubblePlace | null,
    content = contentOf(spot, said.who, said.isWhole)
  ): void {
    const { x, y } = this.spots.corner(spot);
    if (place) this.makeRoomFor(spot, place);
    this.spots.change(spot.crowd.id, {
      say: {
        who: said.who,
        isWhole: said.isWhole,
        isAsked: said.isAsked,
        content,
        place: place && moveBubble(place, -x, -y),
        turn: said.turn ?? ++this.turns,
        // Someone who only goes on speaking is not startled again.
        since: said.turn ? 0 : performance.now(),
      },
    });
  }

  /** Bubbles in the way of a new one go to sleep. */
  private makeRoomFor(spot: Spot, { box, covers }: BubblePlace): void {
    for (const other of this.spots.all()) {
      const place = other.say?.place;
      if (other.crowd.id === spot.crowd.id || !place) continue;
      const { x, y } = this.spots.corner(other);
      const isInTheWay = touch(shift(place.box, x, y), box);
      if (!isInTheWay && !(covers && place.covers)) continue;
      this.spots.change(other.crowd.id, { say: null });
    }
  }

  private hadItsTurn(id: string): void {
    if (this.openers.includes(id)) this.opened.add(id);
  }
}

/** What there is on the page as far as a bubble can reach. */
export function lookAround(spot: Spot): Surroundings {
  return survey(spot.frame.element ?? document.body, regionOf(spot));
}

/** From one side to the other: the marker can run on to the end of the line. */
function regionOf({ crowd, frame: { bounds } }: Spot): Box {
  const { top, bottom } = grow(around(linesOf(crowd.range)), REACH);
  return { left: bounds.left, top, right: bounds.right, bottom };
}

function contentOf(
  { crowd: { comments } }: Spot,
  who: number | "all",
  whole: boolean
): BubbleContent {
  if (who === "all") return { list: comments };
  const { text } = comments[who];
  return whole ? { text, whole } : { text };
}

function moveBubble(place: BubblePlace, x: number, y: number): BubblePlace {
  return {
    ...place,
    box: shift(place.box, x, y),
    tools: shift(place.tools, x, y),
    tip: { x: place.tip.x + x, y: place.tip.y + y },
  };
}
