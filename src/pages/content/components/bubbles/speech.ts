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
import { isNew } from "./groups";
import { type Surroundings, wordsAndControls } from "./placement";
import {
  crewFor,
  heard,
  inSight,
  type Say,
  type Spot,
  type Spots,
} from "./spots";
import { ledgeLine, linesOf, survey } from "./survey";
import type { PageComment } from "./usePageBubbles";

const EDGE = 6; // px between a bubble and the edge of the window
const REACH = 480; // px above and below a sentence where its bubble can be
const PAUSE_MS = 600; // for climbing up, before one begins to speak
const NEXT_MS = 110; // from one who begins to the next

/** Who speaks: what the reader asks for, and a few who begin by themselves. */
export class Speech {
  quiet = false; // the setting. The keeper's buttons change it as well
  // The first crowds as the server sorts them. Everyone else only answers.
  openers: string[] = [];

  private isEveryoneUp = false; // because the reader asked for all of them
  private readonly opened = new Set<string>(); // those that had their turn
  private readonly greeted = new Set<string>(); // comments of the reader's own
  private turns = 0;
  private readonly sizes = new Map<string, BubbleSize[]>();

  constructor(
    private readonly root: ShadowRoot,
    private readonly spots: Spots,
    private readonly bars: Bars
  ) {}

  // ---- the keeper's two buttons ----

  /** They all open their eyes at once, and then the words go round (open). */
  wakeAll(): void {
    this.isEveryoneUp = true;
    this.opened.clear();
    for (const spot of this.spots.all()) {
      if (spot.crew && !spot.say) this.openEyes(spot);
    }
  }

  private openEyes(spot: Spot, who = 0): void {
    const awake = { who, isWhole: false, isAsked: false };
    this.say(spot, awake, null, { hush: true });
  }

  quietAll(): void {
    this.isEveryoneUp = false;
    for (const { crowd, say } of this.spots.all()) {
      if (say) this.sleep(crowd.id);
    }
  }

  // ---- when asked ----

  /** Someone was clicked. Whoever is speaking already goes back to sleep. */
  poke(id: string, who: number | "all"): void {
    const spot = this.spots.get(id);
    // One whose bubble has stepped aside is not heard, and gets another.
    if (spot && heard(spot) && spot.say!.who === who) this.sleep(id);
    else this.speak(id, who);
  }

  /** What "…" or "more" stands for. */
  show(id: string): void {
    const { who, content } = this.spots.get(id)!.say!;
    this.speak(id, who, !("hush" in content));
  }

  sleep(id: string): void {
    this.opened.add(id);
    this.spots.change(id, { say: null });
  }

  speak(id: string, who: number | "all", isWhole = false): void {
    const spot = this.spots.get(id);
    if (!spot?.crew) return;
    this.opened.add(id);
    const place = this.answer(spot, who, isWhole);
    this.say(spot, { who, isWhole, isAsked: true }, place);
  }

  /** The next comment of the crowd, or the one before. */
  step(id: string, by: number): void {
    const spot = this.spots.get(id);
    if (!spot?.crew || !spot.say || spot.say.who === "all") return;
    this.opened.add(id);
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
    // The reader's own may stand in front of others, with its bubble.
    const ofPosted = isNew(spot.crowd);
    const panel = this.bars.panel ?? [];
    const creatures = this.spots.takenFrom(spot, { ofPosted }).concat(panel);
    const everything = this.spots
      .takenFrom(spot, { withBubbles: true })
      .concat(panel);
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
      best([], false) ?? // and under the panel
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
        solid: this.spots.takenFrom(spot, {}).concat(this.bars.panel ?? []),
        strict: !before.covers,
        isAsked: true,
      },
      moveBubble(before, x, y)
    );
  }

  // ---- by themselves ----

  /**
   * Lets one begin that is in sight and whose turn it is. Returns after how
   * long to try again, for the next one or for one that has only just climbed
   * up.
   */
  open(): number | undefined {
    let soonest: number | undefined;
    for (const { spot, posted } of this.waiting()) {
      if (!spot.crew || !spot.since || !this.isInSight(spot)) continue;
      const pause = spot.since + PAUSE_MS - performance.now();
      if (pause <= 0) {
        if (this.begin(spot, posted)) return NEXT_MS;
        continue;
      }
      soonest = Math.min(pause, soonest ?? pause);
      // Already awake while it climbs up.
      if (posted !== undefined && !spot.say) this.openEyes(spot, posted);
    }
    return soonest;
  }

  /**
   * The openers, or all when everyone is up, and then what the reader has just
   * posted. The others don't wait for that, or the page could tell.
   */
  private waiting(): { spot: Spot; posted?: number }[] {
    const all = this.spots.all();
    const posted = all.flatMap((spot) => {
      const isWaiting = ({ id, isPosted }: PageComment) =>
        isPosted && !this.greeted.has(id);
      const who = spot.crowd.comments.findIndex(isWaiting);
      return who === -1 ? [] : [{ spot, posted: who }];
    });
    if (this.quiet) return posted;
    const ids = this.isEveryoneUp ? this.byCorner() : this.openers;
    const others = ids.flatMap((id) => {
      const spot = this.spots.get(id);
      if (!spot || this.opened.has(id)) return [];
      return spot.say?.place || spot.say?.isAsked ? [] : [{ spot }];
    });
    return [...others, ...posted];
  }

  /**
   * Beginning with those next to the keeper, who gave the sign. The reader's
   * own come last, or the page would see a gap where one has its turn.
   */
  private byCorner(): string[] {
    const distance = (spot: Spot) => {
      const { x, y } = this.spots.corner(spot);
      return Math.hypot(x, window.innerHeight - y);
    };
    return this.spots
      .all()
      .sort((a, b) => distance(a) - distance(b))
      .sort((a, b) => Number(isNew(a.crowd)) - Number(isNew(b.crowd)))
      .map(({ crowd }) => crowd.id);
  }

  private isInSight(spot: Spot): boolean {
    const { crew, covered, frame } = spot;
    // The others of a crowd may be under a sidebar.
    const there = crew!.slots.filter((_, i) => !covered.slots[i]);
    if (there.length === 0) return false;
    const { x, y } = this.spots.corner(spot);
    const all = around(there.map(({ box }) => box));
    // One pixel more, for one that leans in is right at the edge.
    return isInside(shift(all, x, y), grow(inSight(frame), 1));
  }

  /**
   * Never over a word. "…" where there is no room for more. One that the reader
   * has just posted is awake in any case, but in quiet it says nothing.
   */
  private begin(spot: Spot, latest?: number): boolean {
    const isPosted = latest !== undefined;
    if (isPosted) this.greeted.add(spot.crowd.comments[latest].id);
    if (this.quiet) {
      if (!spot.say) this.openEyes(spot, latest);
      return true;
    }
    const near = lookAround(spot);
    const solid = this.spots.takenFrom(spot, { withBubbles: true });
    const posted = this.spots.takenFrom(spot, { ofPosted: true });
    const tryTo = (who: number, content: BubbleContent) => {
      const question = {
        ...this.question(spot, who, content, near),
        strict: true,
      };
      let place = placeBubble({ ...question, solid });
      if (isPosted) place ??= placeBubble({ ...question, solid: posted });
      if (!place) return false;
      this.opened.add(spot.crowd.id);
      this.say(spot, { who, isWhole: false, isAsked: false }, place, content);
      return true;
    };

    // The first comment begins, or the last if there is only room at that end.
    const { length } = spot.crew!.slots;
    const speakers = isPosted
      ? [latest]
      : Array.from({ length }, (_, i) => (length - i) % length).filter(
          (i) => !spot.covered.slots[i]
        );
    if (speakers.some((who) => tryTo(who, contentOf(spot, who, false)))) {
      return true;
    }
    // There may be more room once it has scrolled further. But who was woken
    // up says something now, or at least has its eyes open.
    const share = this.spots.corner(spot).y / window.innerHeight;
    const isUp = this.isEveryoneUp || isPosted;
    if (isUp || (share > 0.15 && share < 0.85)) {
      if (tryTo(speakers[0], { hush: true })) return true;
    }
    if (isUp) {
      this.opened.add(spot.crowd.id);
      if (!spot.say) this.openEyes(spot, latest);
    }
    return false;
  }

  /** Whether it could begin there, wherever the page is scrolled to. */
  hasRoom(spot: Spot, near: Surroundings): boolean {
    const question = this.question(spot, 0, contentOf(spot, 0, false), near);
    return !!placeBubble({
      ...question,
      view: grow(spot.frame.bounds, -EDGE),
      solid: this.spots.takenFrom(spot, { withBubbles: true }),
      strict: true,
    });
  }

  // ---- when the page has changed ----

  /** An open bubble stays where it is if it still can. */
  settle(id: string, near: Surroundings, isCrewKept: boolean): void {
    const spot = this.spots.get(id)!;
    const { say, crew, frame } = spot;
    if (!say || !crew) return;
    if (!say.place && !say.isAsked) return; // only awake
    if (isCrewKept && say.place) {
      const { x, y } = this.spots.corner(spot);
      const box = shift(say.place.box, x, y);
      const { left, right } = frame.bounds;
      const isFree =
        say.place.covers ||
        !near.words.some((word) => touch(grow(box, -10), word));
      const { panel } = this.bars;
      const isCut = say.isAsked && !!panel && touch(box, panel);
      if (isFree && !isCut && box.left >= left && box.right <= right) return;
    }
    if (say.isAsked) {
      this.say(spot, say, this.answer(spot, say.who, say.isWhole));
    } else {
      // It begins again where there is room for it now.
      this.opened.delete(id);
      if (say.who !== "all")
        this.greeted.delete(spot.crowd.comments[say.who].id);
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
    const sentence = crowd.range ? linesOf(crowd.range) : [];
    const view = grow(inSight(frame), -EDGE);
    const words = wordsAndControls(near, sentence.at(-1));
    const bars = this.bars.inkIn(regionOf(spot), frame.element);
    return {
      sizes: this.sizesOf(content, view.bottom - view.top),
      head: headOf(crew.slots[speaker]),
      speaker,
      crew,
      sentence,
      words: [...words, ...bars],
      pictures: near.pictures,
      view,
      tools:
        crowd.comments.length > 1 && !("list" in content) ? "steps" : "plain",
      isAsked: false,
    };
  }

  private sizesOf(content: BubbleContent, maxHeight: number) {
    const key = JSON.stringify([content, maxHeight]);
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

  /** Bubbles in the way of a new one go to sleep, but not for the reader's. */
  private makeRoomFor(spot: Spot, { box, covers }: BubblePlace): void {
    for (const other of this.spots.all()) {
      const place = other.say?.place;
      if (other.crowd.id === spot.crowd.id || !place) continue;
      if (isNew(spot.crowd) && !isNew(other.crowd)) continue;
      const { x, y } = this.spots.corner(other);
      const isInTheWay = touch(shift(place.box, x, y), box);
      if (!isInTheWay && !(covers && place.covers)) continue;
      this.spots.change(other.crowd.id, { say: null });
    }
  }
}

/** What there is on the page as far as a bubble can reach. */
export function lookAround(spot: Spot): Surroundings {
  return survey(spot.frame.element ?? document.body, regionOf(spot));
}

/** From one side to the other: the marker can run on to the end of the line. */
export function regionOf({ crowd, ledge, frame: { bounds } }: Spot): Box {
  const lines = crowd.range ? linesOf(crowd.range) : [ledgeLine(ledge!)];
  const { top, bottom } = grow(around(lines), REACH);
  return { left: bounds.left, top, right: bounds.right, bottom };
}

function contentOf(
  { crowd: { comments, range } }: Spot,
  who: number | "all",
  whole: boolean
): BubbleContent {
  if (who === "all") return { list: comments };
  const { text } = comments[who];
  // Nothing is marked for it, so it says itself what it is about.
  const label = range ? undefined : "about this page";
  return { text, whole, label };
}

function moveBubble(place: BubblePlace, x: number, y: number): BubblePlace {
  return {
    ...place,
    box: shift(place.box, x, y),
    tools: shift(place.tools, x, y),
    tip: { x: place.tip.x + x, y: place.tip.y + y },
  };
}
