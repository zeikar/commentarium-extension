import { around, shift, touch } from "./boxes";
import { Bars } from "./bars";
import type { BubblePlace } from "./bubblePlacement";
import type { Box, Point } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import { creatureFor } from "./creatureShapes";
import type { Crowd } from "./groups";
import { isOnDark } from "./highlights";
import { type Crew, MOST_DRAWN, moveCrew, type Slot } from "./crew";
import {
  isStillFree,
  placeCrew,
  type Scene,
  type Sentence,
  snoreAt,
  type Surroundings,
} from "./placement";
import { Corner } from "./corner";
import { ScrollFrames } from "./scrollFrame";
import { lookAround, Speech } from "./speech";
import {
  type Covered,
  type Marks,
  NO_CREW,
  NOTHING_COVERED,
  speakerOf,
  type Spot,
  Spots,
} from "./spots";
import { ledgeLine, linesOf, measureSentence, paperUnder } from "./survey";
import { Visitors } from "./visitors";

const REST_MS = 150; // without scrolling, before one begins to speak
const LATEST_MS = 120; // for work that finds no idle time

/**
 * Finds a place for every crowd near the window and keeps it there while the
 * page moves. It runs only after something has moved, and leaves what is not
 * urgent to idle time.
 */
export class Director {
  readonly speech: Speech;

  private readonly spots = new Spots();
  private readonly frames: ScrollFrames;
  private readonly bars = new Bars();
  private readonly corner = new Corner(this.bars);
  private readonly visitors: Visitors;
  private readonly elements = new Map<string, HTMLElement>();
  private readonly outlines = new Map<string, string>(); // of what they are at
  private readonly counts = new Map<string, number>(); // that got a place there
  private readonly unchecked = new Set<string>();
  private readonly folded = new Set<string>(); // sentences out of sight
  private readonly resizes = new ResizeObserver(() => this.follow());

  private isResized = false;
  private frameRequest = 0;
  private idleRequest = 0;
  private restTimer = 0;

  constructor(
    root: ShadowRoot,
    private readonly onChange: (drawn: Spot[], keeper?: Slot) => void
  ) {
    this.frames = new ScrollFrames(root);
    this.speech = new Speech(root, this.spots, this.bars);
    this.visitors = new Visitors(this.spots, this.speech);
    document.addEventListener("scroll", this.onScroll, {
      capture: true, // for the elements that scroll
      passive: true,
    });
    window.addEventListener("resize", this.onResize);
  }

  dispose(): void {
    document.removeEventListener("scroll", this.onScroll, { capture: true });
    window.removeEventListener("resize", this.onResize);
    this.resizes.disconnect();
    cancelAnimationFrame(this.frameRequest);
    cancelIdleCallback(this.idleRequest);
    clearTimeout(this.restTimer);
    this.frames.remove();
  }

  /** After every pass over the page (layer.tsx), also with the same crowds. */
  update(crowds: Crowd[]): void {
    // Those without a sentence are on the page itself (visitors.ts).
    this.spots.update(crowds, ({ range }) =>
      this.frames.around(range && range.startContainer.parentElement)
    );
    this.visitors.lookAgain();
    this.frames.keepOnly(new Set(this.spots.all().map(({ frame }) => frame)));
    for (const { id } of crowds) this.unchecked.add(id);
    this.watch();
    this.bars.find();
    this.follow();
    this.requestWork();
  }

  /** The element of a crowd, which is moved without rendering it again. */
  attach(id: string, element: HTMLElement | null): void {
    if (element) this.elements.set(id, element);
    else this.elements.delete(id);
    this.move(id);
  }

  /** Shows what has changed. */
  emit(): void {
    if (!this.spots.isChanged) return;
    this.spots.isChanged = false;
    this.onChange(this.drawn(), this.corner.slot);
  }

  private drawn(): Spot[] {
    const { drawn } = this.spots;
    return this.spots.all().filter(({ crowd }) => drawn.has(crowd.id));
  }

  // ---- what the keeper asks for ----

  wakeAll(): void {
    this.speech.wakeAll();
    this.emit();
    this.requestWork();
  }

  quietAll(): void {
    this.speech.quietAll();
    this.emit();
  }

  /** Whoever is under its bubble steps aside until it is closed. */
  openKeeper(size: BubbleSize, isAsked: boolean): BubblePlace | null {
    const taken = this.drawn().flatMap((spot) =>
      this.spots.boxesOf(spot, { withBubbles: true })
    );
    const place = this.corner.open(size, taken, isAsked);
    this.keepUp();
    return place;
  }

  closeKeeper(): void {
    this.corner.close();
    this.keepUp();
  }

  // ---- keeping up with the page ----

  /** All elements around the sentences: one of them grows when the page does. */
  private watch(): void {
    this.resizes.disconnect();
    const watched = new Set<Element>();
    for (const spot of this.spots.all()) {
      let element = elementOf(spot);
      while (element && !watched.has(element)) {
        watched.add(element);
        this.resizes.observe(element);
        element = element.parentElement;
      }
    }
  }

  private readonly onScroll = ({ target }: Event) => {
    if (target !== document) this.bars.forgetInkOf(target as Node);
    clearTimeout(this.restTimer);
    this.restTimer = window.setTimeout(this.requestWork, REST_MS);
    this.requestFrame();
  };

  private readonly onResize = () => {
    this.isResized = true;
    this.requestFrame();
  };

  private requestFrame(): void {
    this.frameRequest ||= requestAnimationFrame(() => {
      this.frameRequest = 0;
      if (this.isResized) this.rearrange();
      else this.keepUp();
    });
  }

  /** Every place may be wrong now. Those the reader sees get theirs at once. */
  private rearrange(): void {
    this.isResized = false;
    this.follow();
    this.visitors.lookAgain();
    this.moveKeeper();
    for (const spot of this.spots.all()) {
      this.unchecked.add(spot.crowd.id);
      if (spot.crew && this.spots.isWithin(spot, 0)) this.place(spot);
    }
    this.keepUp();
  }

  /** Puts everyone back to their sentences, before the next frame is drawn. */
  private follow(): void {
    this.frames.sync();
    for (const { crowd, ledge, frame } of this.spots.all()) {
      const { id, range } = crowd;
      const lines = range
        ? [...range.getClientRects()].filter((r) => r.width > 0.5)
        : ledge
        ? [ledgeLine(ledge)]
        : [];
      if (lines.length === 0) continue;
      const [first, last] = [lines[0], lines[lines.length - 1]];
      this.spots.setCorner(id, first, frame);
      this.move(id);

      const outline = [last.right - first.left, last.bottom - first.top];
      const key = `${lines.length} ${outline.map(Math.round)}`;
      if (key !== this.outlines.get(id) || this.folded.has(id)) {
        this.outlines.set(id, key);
        this.unchecked.add(id);
      }
    }
    this.keepUp();
  }

  private move(id: string): void {
    const element = this.elements.get(id);
    const corner = this.spots.corners.get(id);
    if (!element || !corner) return;
    element.style.left = `${corner.x}px`;
    element.style.top = `${corner.y}px`;
  }

  /** Runs in every frame while the page scrolls, so it does next to nothing. */
  private keepUp(): void {
    this.frames.sync();
    this.bars.read();
    for (const spot of this.spots.all()) {
      if (this.isWaiting(spot)) this.requestWork();
      if (this.isDrawn(spot)) this.stepAside(spot);
    }
    if (this.visitors.areLooking()) this.requestWork();
    this.emit();
  }

  /**
   * Only those in the window are drawn. It takes a little more to go than to
   * come, or some would do both all the time.
   */
  private isDrawn(spot: Spot): boolean {
    const { drawn } = this.spots;
    const { id } = spot.crowd;
    const wasDrawn = drawn.has(id);
    // The marks of a new comment are there even if no creature finds a place.
    const isDrawn =
      !!(spot.crew ?? spot.marks) &&
      this.spots.isWithin(spot, wasDrawn ? 0.5 : 0.1);
    if (isDrawn === wasDrawn) return isDrawn;
    if (isDrawn) {
      drawn.add(id);
      this.spots.change(id, { since: spot.since ?? performance.now() });
    } else {
      drawn.delete(id);
      this.spots.isChanged = true;
    }
    return isDrawn;
  }

  /** From what stays in the window while the page scrolls (bars.ts). */
  private stepAside(spot: Spot): void {
    const { stroke, slots } = spot.crew ?? NO_CREW;
    const { sentence = [], rest = [] } = spot.marks ?? {};
    const marker = [...sentence, ...rest];
    const bubble = spot.say?.place;
    if (stroke) marker.push(stroke.solid);
    const boxes = [...slots.map(({ box }) => box), ...marker];
    if (bubble) boxes.push(bubble.box);
    const { x, y } = this.spots.corner(spot);
    const ink = this.bars
      .inkIn(shift(around(boxes), x, y), spot.frame.element)
      .map((box) => shift(box, -x, -y));
    if (ink.length === 0 && spot.covered === NOTHING_COVERED) return;

    const isCovered = (box: Box) => ink.some((other) => touch(box, other));
    const covered: Covered = {
      slots: slots.map(({ box }) => isCovered(box)),
      stroke: marker.some(isCovered),
      // One that covers words already goes only with the one who speaks.
      bubble: !!bubble && !bubble.covers && isCovered(bubble.box),
    };
    if (bubble && covered.slots[speakerOf(spot)]) covered.bubble = true;
    if (`${Object.values(covered)}` === `${Object.values(spot.covered)}`)
      return;
    this.spots.change(spot.crowd.id, { covered });
  }

  // ---- finding places ----

  private readonly requestWork = () => {
    this.idleRequest ||= requestIdleCallback(this.work, { timeout: LATEST_MS });
  };

  /** One place at a time, so that a frame can come in between. */
  private readonly work = () => {
    this.idleRequest = 0;
    this.frames.sync();
    const next = this.nextWaiting();
    if (next) {
      this.place(next);
      this.requestWork();
    } else if (this.visitors.areLooking()) {
      const found = this.visitors.findLedges();
      for (const { crowd } of found) this.unchecked.add(crowd.id);
      if (found.length > 0) this.watch();
      this.requestWork();
    } else {
      this.moveKeeper();
      const pause = this.speech.open();
      if (pause !== undefined) {
        clearTimeout(this.restTimer);
        this.restTimer = window.setTimeout(this.requestWork, pause);
      }
    }
    this.keepUp();
  };

  /** For a place, which it should have before the reader gets there. */
  private isWaiting(spot: Spot): boolean {
    const { crowd, ledge } = spot;
    if (!this.unchecked.has(crowd.id) || !(crowd.range || ledge)) return false;
    return this.spots.isWithin(spot, 1);
  }

  /** The one closest to the middle of the window. */
  private nextWaiting(): Spot | undefined {
    const distance = (spot: Spot) =>
      Math.abs(this.spots.corner(spot).y - window.innerHeight / 2);
    return this.spots
      .all()
      .filter((spot) => this.isWaiting(spot))
      .sort((a, b) => distance(a) - distance(b))[0];
  }

  private moveKeeper(): void {
    if (this.corner.update()) this.spots.isChanged = true;
  }

  private place(spot: Spot): void {
    const { crowd, frame } = spot;
    const { id, range } = crowd;
    this.unchecked.delete(id);
    if (range && !measureSentence(range)) {
      this.folded.add(id);
      this.spots.change(id, { crew: null, marks: null });
      return;
    }
    this.folded.delete(id);

    const near = lookAround(spot);
    const { x, y } = this.spots.corner(spot);
    const old = spot.crew && moveCrew(spot.crew, x, y);
    const { crew, rest, isInRow } = this.findPlace(spot, old, near);
    const trail = crew?.underlines ? rest : null;
    // One that the page must not know of leaves what it can see as it is.
    const isSecret = crowd.comments.some(({ isPosted }) => isPosted);
    this.counts.set(id, crowd.comments.length);
    this.spots.change(id, {
      crew: crew && moveCrew(crew, -x, -y),
      rest: isSecret ? spot.rest : trail,
      marks: isSecret && range ? marksOf(range, trail, { x, y }) : null,
      isInRow,
      snore: crew ? snoreAt(crew, near, frame.bounds) : undefined,
      isDark: isOnDark(elementOf(spot)!),
      paper: paperUnder(elementOf(spot)!),
    });
    this.speech.settle(id, near, crew === old);
  }

  /** Whoever has a place keeps it as long as nothing is in the way there. */
  private findPlace(spot: Spot, old: Crew | null, near: Surroundings) {
    const { id, range, comments } = spot.crowd;
    if (!range) {
      const crew = this.visitors.findPlace(spot, old, near);
      return { crew, rest: null, isInRow: false };
    }
    const sceneOf = (sentence: Sentence): Scene => ({
      sentence,
      near,
      taken: this.spots.takenFrom(spot, { withBubbles: true }),
      bounds: spot.frame.bounds,
      before: this.spots.poseAbove(spot),
    });
    if (old && this.counts.get(id) === comments.length) {
      const { isInRow } = spot;
      const sentence = measureSentence(range, isInRow)!;
      if (isStillFree(old, sceneOf(sentence))) {
        return { crew: old, rest: sentence.rest, isInRow };
      }
    }
    const shapes = comments
      .slice(0, MOST_DRAWN)
      .map(({ id }) => creatureFor(id).shape);
    for (const isInRow of [false, true]) {
      const sentence = measureSentence(range, isInRow)!;
      const crew = placeCrew(shapes, sceneOf(sentence));
      if (crew) return { crew, rest: sentence.rest, isInRow };
    }
    return { crew: null, rest: null, isInRow: false };
  }
}

function marksOf(range: Range, rest: Range | null, { x, y }: Point): Marks {
  const from = (marked: Range | null) =>
    marked ? linesOf(marked).map((line) => shift(line, -x, -y)) : [];
  return { sentence: from(range), rest: from(rest) };
}

/** What a spot moves with. Null for one that has no ledge yet. */
function elementOf({ crowd: { range }, ledge }: Spot): Element | null {
  return range ? range.startContainer.parentElement : ledge?.element ?? null;
}
