import { type Bars, holds, pageAt } from "./bars";
import { around, shift, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import {
  type Covered,
  elementOf,
  NO_CREW,
  NOTHING_COVERED,
  speakerOf,
  type Spot,
  type Spots,
} from "./spots";
import { opacityOf } from "./survey";

/**
 * Hides who would be drawn over something of the page that is on top of the
 * sentences: what stays in the window while they scroll (bars.ts), and what
 * opens there, like a menu.
 */
export class Covers {
  private readonly under = new Set<string>(); // the crowds that a popup is on

  constructor(private readonly spots: Spots, private readonly bars: Bars) {}

  /** Runs in every frame while the page scrolls, for those in the window. */
  update(spot: Spot): void {
    const { crew, marks, say } = spot;
    const { stroke, slots } = crew ?? NO_CREW;
    const isUnder = this.under.has(spot.crowd.id);
    const bubble = say?.place;
    const marker = stroke ? [...marks, stroke.solid] : marks;
    const boxes = [...slots.map(({ box }) => box), ...marker];
    if (bubble) boxes.push(bubble.box);
    const { x, y } = this.spots.corner(spot);
    const ink = this.bars
      .inkIn(shift(around(boxes), x, y), spot.frame.element)
      .map((box) => ({ ...shift(box, -x, -y), kind: box.kind }));
    const isFree = ink.length === 0 && !isUnder;
    if (isFree && spot.covered === NOTHING_COVERED) return;

    const isCovered = (box: Box, except: string[] = []) =>
      isUnder ||
      ink.some(({ kind, ...by }) => touch(box, by) && !except.includes(kind));
    // What the reader asked for is there until it has scrolled away under a
    // header. A sidebar it passes by, however long that is.
    const isAsked = !!bubble && say.isAsked;
    const speaker = speakerOf(spot);
    const covered: Covered = {
      slots: slots.map(({ box }, i) =>
        isCovered(box, isAsked && i === speaker ? ["sidebar"] : [])
      ),
      stroke: marker.some((box) => isCovered(box)),
      // One that covers words already goes only with the one who speaks.
      bubble:
        !!bubble &&
        !bubble.covers &&
        isCovered(bubble.box, isAsked ? ["sidebar", "header"] : []),
    };
    if (bubble && covered.slots[speaker]) covered.bubble = true;
    if (`${Object.values(covered)}` === `${Object.values(spot.covered)}`)
      return;
    this.spots.change(spot.crowd.id, { covered });
  }

  /** Looks for popups. Returns who has just come out from under one. */
  findPopups(): string[] {
    return this.spots.all().flatMap((spot) => {
      const { id } = spot.crowd;
      const wasUnder = this.under.has(id);
      if (this.spots.isWithin(spot, 0) && this.isUnderPopup(spot)) return [];
      this.under.delete(id);
      return wasUnder ? [id] : [];
    });
  }

  /**
   * An open menu, a dialog or the like. What the creatures belong to is in none
   * of them, and a header is not one either.
   */
  isUnderPopup(spot: Spot): boolean {
    const home = elementOf(spot);
    if (!home) return false;
    const { crew, marks, say } = spot;
    const { stroke, slots } = crew ?? NO_CREW;
    const boxes = slots.map(({ box }) => box);
    if (stroke) boxes.push(stroke.solid);
    if (say?.place) boxes.push(say.place.box);
    const { x, y } = this.spots.corner(spot);
    const isIn = (box: Box, mustBeRaised: boolean) =>
      pointsIn(shift(box, x, y)).some(
        ([x, y]) => isPopupAt(x, y, home, mustBeRaised) && !this.bars.isAt(x, y)
      );
    // Beside the sentence there may always be something, like the next card.
    const isUnder =
      marks.some((box) => isIn(box, false)) ||
      boxes.some((box) => isIn(box, true));
    if (isUnder) this.under.add(spot.crowd.id);
    return isUnder;
  }
}

function isPopupAt(
  x: number,
  y: number,
  home: Element,
  mustBeRaised: boolean
): boolean {
  let [isPainted, isLoose, isRaised] = [false, false, !mustBeRaised];
  let element = pageAt(x, y);
  if (holds(home, element)) return false;
  while (element && !holds(element, home)) {
    const { backgroundColor, opacity, position, zIndex } =
      getComputedStyle(element);
    if (opacity === "0") return false;
    isPainted ||= opacityOf(backgroundColor) > 0.5;
    isLoose ||= position === "absolute" || position === "fixed";
    isRaised ||= position !== "static" && Number(zIndex) > 0;
    isRaised ||= element.matches(":modal, :popover-open");
    element = element.parentElement ?? hostOf(element);
  }
  return isPainted && isLoose && isRaised;
}

function hostOf(element: Element): Element | undefined {
  return (element.getRootNode() as ShadowRoot).host;
}

/** From one corner to the other. More would take too long for every menu. */
function pointsIn({ left, top, right, bottom }: Box): [number, number][] {
  return [0.1, 0.5, 0.9].map((share) => [
    left + (right - left) * share,
    top + (bottom - top) * share,
  ]);
}
