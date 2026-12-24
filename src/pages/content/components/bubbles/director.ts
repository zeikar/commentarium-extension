import { shift, touch } from "./boxes";
import { Bars } from "./bars";
import type { BubblePlace } from "./bubblePlacement";
import type { Box } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import { creatureFor } from "./creatureShapes";
import { type Crowd, isNew } from "./groups";
import { isOnDark } from "./highlights";
import { type Crew, MOST_DRAWN, moveCrew, type Slot } from "./crew";
import {
  isStillFree,
  placeCrew,
  type Scene,
  snoreAt,
  type Surroundings,
} from "./placement";
import { Corner } from "./corner";
import { Covers } from "./covers";
import { ScrollFrames } from "./scrollFrame";
import { lookAround, regionOf, Speech } from "./speech";
import { undoZoom } from "./shadowHost";
import { elementOf, type Spot, Spots } from "./spots";
import { CONTROLS, ledgeLine, measureSentence, paperUnder } from "./survey";
import { isTrustedEvent } from "./trusted";
import { Visitors } from "./visitors";

const REST_MS = 150; // without scrolling, before one begins to speak
const LATEST_MS = 120; // for work that finds no idle time
const POPUP_MS = 100; // for the page to open or close a menu
// After which it may have done so.
const POPUP_EVENTS = [
  "pointerover",
  "click",
  "focusin",
  "keydown",
  "transitionend",
];

/**
 * Finds a place for every crowd near the window and keeps it there while the
 * page moves. It runs only after something has moved, and leaves what is not
 * urgent to idle time.
 */
export class Director {
  readonly speech: Speech;
  hasKeeper = false; // if there are others whose comments it can speak of

  private readonly bars = new Bars();
  private readonly spots = new Spots(this.bars);
  private readonly frames: ScrollFrames;
  private readonly covers = new Covers(this.spots, this.bars);
  private readonly corner = new Corner(this.bars);
  private readonly visitors: Visitors;
  private readonly elements = new Map<string, HTMLElement>();
  private readonly outlines = new Map<string, string>(); // of what they are at
  private readonly counts = new Map<string, number>(); // that got a place there
  private readonly unchecked = new Set<string>();
  private readonly resizes = new ResizeObserver(() => this.follow());
  // Pages that scroll by themselves, and carousels, only change a style.
  private readonly moves = new MutationObserver(() => this.follow());

  private readonly listening = new AbortController();

  private isForPosted = false; // the last click
  private isResized = false;
  private frameRequest = 0;
  private idleRequest = 0;
  private restTimer = 0;
  private popupTimer = 0;

  constructor(
    root: ShadowRoot,
    private readonly onChange: (drawn: Spot[], keeper?: Slot) => void
  ) {
    this.frames = new ScrollFrames(root);
    this.speech = new Speech(root, this.spots, this.bars);
    this.visitors = new Visitors(this.spots, this.speech, this.bars);
    const { signal } = this.listening;
    // Before the page can keep an event to itself.
    const early = { capture: true, passive: true, signal };
    // Also for the elements that scroll.
    document.addEventListener("scroll", this.onScroll, early);
    window.addEventListener("resize", this.onResize, { signal });
    document.addEventListener("click", this.onClick, {
      capture: true,
      signal,
    });
    for (const type of POPUP_EVENTS) {
      document.addEventListener(type, this.expectPopup, early);
    }
  }

  dispose(): void {
    this.listening.abort();
    this.resizes.disconnect();
    this.moves.disconnect();
    cancelAnimationFrame(this.frameRequest);
    cancelIdleCallback(this.idleRequest);
    clearTimeout(this.restTimer);
    clearTimeout(this.popupTimer);
    this.frames.remove();
  }

  /**
   * With new crowds after every pass over the page (layer.tsx). When the reader
   * has only posted something the others are the same as before, and nothing
   * happens to them, or the page could tell.
   */
  update(crowds: Crowd[]): void {
    const isKnown = (crowd: Crowd) => this.spots.get(crowd.id)?.crowd === crowd;
    const changed = crowds.filter((crowd) => !isKnown(crowd));
    const isPass = !crowds.some((crowd) => !isNew(crowd) && isKnown(crowd));
    // Those without a sentence are on the page itself (visitors.ts).
    this.spots.update(crowds, ({ range }) =>
      this.frames.around(range && range.startContainer.parentElement)
    );
    this.frames.keepOnly(new Set(this.spots.all().map(({ frame }) => frame)));
    for (const { id } of changed) this.unchecked.add(id);
    this.watch();
    if (isPass) {
      this.visitors.lookAgain();
      this.bars.find();
      this.lookForPopups();
    }
    this.follow();
    this.requestWork();
  }

  /**
   * The panel was opened, closed or moved. Of those under it only the reader's
   * own goes elsewhere, and what the reader has asked for.
   */
  setPanel(panel?: Box): void {
    this.bars.panel = panel;
    for (const { crowd, say } of this.spots.all()) {
      if (isNew(crowd) || say?.isAsked) this.unchecked.add(crowd.id);
    }
    this.visitors.lookAgain();
    this.keepUp();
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
    const taken = this.drawn()
      .filter(({ crowd }) => !isNew(crowd))
      .flatMap((spot) => this.spots.boxesOf(spot, { withBubbles: true }));
    const place = this.corner.open(size, taken, isAsked);
    this.keepUp();
    return place;
  }

  closeKeeper(): void {
    this.corner.close();
    this.keepUp();
  }

  /** One of the others was clicked, unless a posted one stands in front. */
  poke(id: string, who: number | "all"): void {
    if (this.isForPosted) return;
    this.speech.poke(id, who);
    this.emit();
  }

  /**
   * What the reader has just posted is inert (crowd.tsx), so a click on it goes
   * to what is behind it. A script that clicks everywhere must not find it
   * either.
   */
  private readonly onClick = (event: MouseEvent) => {
    this.isForPosted = false;
    const drawn = this.drawn();
    const posted = drawn.filter(({ crowd }) => isNew(crowd));
    if (posted.length === 0 || !isTrustedEvent(event)) return;
    const { clientX: left, clientY: top } = event;
    const isHit = (spot: Spot, box: Box) => {
      const { x, y } = this.spots.corner(spot);
      return touch({ left, top, right: left, bottom: top }, shift(box, x, y));
    };
    const speaks = (spot: Spot) => {
      const { say, covered } = spot;
      return !!say?.place && !covered.bubble && isHit(spot, say.place.box);
    };
    const speaking = posted.findLast(speaks);
    if (speaking) this.pressBubble(speaking, event);
    // Bubbles are in front of creatures.
    else if (!drawn.some(speaks)) {
      for (const spot of posted) {
        const { crowd, crew, covered } = spot;
        const who = crew?.slots.findIndex(
          ({ box }, i) => !covered.slots[i] && isHit(spot, box)
        );
        if (who === undefined || who === -1) continue;
        this.isForPosted = true;
        this.speech.poke(crowd.id, who);
      }
    }
    this.emit();
  };

  private pressBubble({ crowd, say }: Spot, event: MouseEvent): void {
    this.isForPosted = true;
    if ("hush" in say!.content || say!.place!.size.cut) {
      this.speech.show(crowd.id);
    }
    // The reader can't see a link there, which would lead them away. For any
    // other click the page must not find out that something was in front.
    if (!(event.target as Element).closest(`a, ${CONTROLS}`)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  // ---- keeping up with the page ----

  /**
   * All elements around the sentences, and all that is next to them: one of
   * those grows whenever something above a sentence does. The outermost in any
   * case, for only that one can zoom the page.
   */
  private watch(): void {
    this.resizes.disconnect();
    this.moves.disconnect();
    const watched = new Set<Element>();
    const { documentElement } = document;
    for (const start of [documentElement, ...this.spots.all().map(elementOf)]) {
      let element: Element | null = start;
      while (element && !watched.has(element)) {
        watched.add(element);
        this.resizes.observe(element);
        // One that is as high as the window does not grow with what is in it.
        const inside = element === documentElement ? [] : element.children;
        for (const child of inside) this.resizes.observe(child);
        this.moves.observe(element, { attributeFilter: ["style", "class"] });
        element = element.parentElement;
      }
    }
  }

  private readonly onScroll = ({ target }: Event) => {
    if (target !== document) this.bars.forgetInk(target as Node);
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
    this.bars.forgetInk();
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
    undoZoom();
    this.frames.fit();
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
      if (key !== this.outlines.get(id)) {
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
      if (this.isDrawn(spot)) this.covers.update(spot);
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
      (!!spot.crew || (isNew(spot.crowd) && spot.marks.length > 0)) &&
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

  // ---- menus and the like that the page opens ----

  private readonly expectPopup = () => {
    this.popupTimer ||= window.setTimeout(() => {
      this.popupTimer = 0;
      this.lookForPopups();
      this.keepUp();
    }, POPUP_MS);
  };

  private lookForPopups(): void {
    for (const id of this.covers.findPopups()) this.unchecked.add(id);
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
    if (this.hasKeeper && this.corner.update()) this.spots.isChanged = true;
  }

  private place(spot: Spot): void {
    const { crowd, frame } = spot;
    const { id, range } = crowd;
    this.unchecked.delete(id);
    const { x, y } = this.spots.corner(spot);
    const lines = range && measureSentence(range)?.lines;
    const marks = lines?.map((line) => shift(line, -x, -y)) ?? [];
    if (range && !lines) {
      this.outlines.delete(id); // to look again whenever something moves
      this.spots.change(id, { crew: null, marks });
      return;
    }
    if (this.covers.isUnderPopup({ ...spot, marks, crew: null, say: null })) {
      // It is not the time to look for a place.
      this.spots.change(id, { marks });
      return;
    }

    const near = lookAround(spot);
    const old = spot.crew && moveCrew(spot.crew, x, y);
    const { crew, isInRow } = this.findPlace(spot, old, near);
    this.counts.set(id, crowd.comments.length);
    this.spots.change(id, {
      crew: crew && moveCrew(crew, -x, -y),
      marks,
      edge: frame.bounds.right - x,
      isInRow,
      snore: crew ? snoreAt(crew, near, frame.bounds) : undefined,
      isDark: isOnDark(elementOf(spot)!),
      paper: paperUnder(elementOf(spot)!),
    });
    this.speech.settle(id, near, crew === old);
    // The others don't mind the reader's own, who may have to go now.
    if (crew !== old && !isNew(crowd)) {
      for (const other of this.spots.all()) {
        if (isNew(other.crowd)) this.unchecked.add(other.crowd.id);
      }
    }
  }

  /**
   * Whoever has a place keeps it as long as nothing is in the way there. Under
   * a sidebar only if there is no other.
   */
  private findPlace(spot: Spot, old: Crew | null, near: Surroundings) {
    const { id, range, comments } = spot.crowd;
    if (!range) {
      const crew = this.visitors.findPlace(spot, old, near);
      return { crew, isInRow: false };
    }
    const around = {
      near,
      columns: this.bars.columnsIn(regionOf(spot), spot.frame.element),
      taken: this.spots.takenFrom(spot, { withBubbles: true }),
      bounds: spot.frame.bounds,
      before: this.spots.poseAbove(spot),
    };
    const isClear = (crew: Crew | null) =>
      crew?.seen.every((box) => !around.columns.some((by) => touch(box, by)));
    const before = { crew: old, isInRow: spot.isInRow };
    const canStay =
      old &&
      this.counts.get(id) === comments.length &&
      isStillFree(old, {
        ...around,
        sentence: measureSentence(range, spot.isInRow)!,
      });
    if (canStay && isClear(old)) return before;
    const found = this.findNewPlace(spot, around);
    if (isClear(found.crew)) return found;
    if (!isNew(spot.crowd)) return canStay ? before : found;
    // Whoever has just written something wants to see it there. If need be that
    // is in front of someone else, who can't go away: the page would see it.
    const taken = this.spots.takenFrom(spot, { ofPosted: true });
    const instead = this.findNewPlace(spot, { ...around, taken });
    // It is never free there, but that is no reason to begin again.
    if (old && instead.crew && isAt(old, instead.crew)) return before;
    if (isClear(instead.crew)) return instead;
    if (canStay) return before;
    return found.crew ? found : instead;
  }

  private findNewPlace({ crowd }: Spot, around: Omit<Scene, "sentence">) {
    const shapes = crowd.comments
      .slice(0, MOST_DRAWN)
      .map(({ id }) => creatureFor(id).shape);
    // In a table the end of the row is better than nothing.
    for (const isInRow of [false, true]) {
      const sentence = measureSentence(crowd.range!, isInRow)!;
      const crew = placeCrew(shapes, { ...around, sentence });
      if (crew) return { crew, isInRow };
    }
    return { crew: null, isInRow: false };
  }
}

function isAt({ slots: [a] }: Crew, { slots: [b] }: Crew): boolean {
  const isSame = (x: number, y: number) => Math.abs(x - y) < 1;
  return isSame(a.box.left, b.box.left) && isSame(a.box.top, b.box.top);
}
