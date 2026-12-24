import { around, grow, isInside, sharedArea, touch, Walls } from "./boxes";
import type { BubbleKind, Box, Point } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import type { Crew, Head } from "./crew";

/**
 * Where a bubble opens. Pure, like placement.ts: every place around the
 * creature is tried and the one that is in the way the least wins.
 */

export interface Question {
  sizes: BubbleSize[]; // the bubble can be any of these
  head: Head; // of the one who speaks
  speaker: number; // in the crew
  crew: Crew;
  sentence: Box[]; // its own lines are never covered
  words: Box[]; // see `strict`
  strict: boolean; // not a word may be covered, or as few as possible
  pictures: Box[];
  solid: Box[]; // other creatures and their bubbles
  view: Box; // the bubble has to be inside
  // What is on the slip, if there is one: also buttons for the other comments?
  tools: keyof typeof TOOLS_WIDTH | null;
  // Who asked knows who speaks, so the tail may stop where others stand in
  // between.
  isAsked: boolean;
}

export interface BubblePlace {
  size: BubbleSize;
  box: Box;
  speaker: number; // in the crew
  tip: Point; // of the tail
  tools: Box; // the slip with the controls, across an edge of the bubble
  covers: boolean; // words of the page
  cost: number;
}

type Side = "above" | "below" | "right" | "left";

// Of the slip. As wide as its words in our font, see bubble.scss.
const TOOLS_HEIGHT = 24;
const TOOLS_WIDTH = { plain: 116, steps: 178 };
const LONGEST_TAIL = 84;

export function placeBubble(question: Question): BubblePlace | null {
  const search = new Search(question);
  const { head, crew, speaker, sizes } = question;
  const body = bodyOf(crew, speaker);
  for (const size of sizes) {
    const { width, height } = size;
    const cost = clumsiness(size);
    for (const gap of [12, 16, 22, 30, 42, 54, 66]) {
      for (let x = head.x - width - 14; x <= head.x + 14; x += 5) {
        const off = Math.abs(x - (head.x - width / 2)) * 0.04;
        search.try(size, "above", gap, x, body.top - gap - height, cost + off);
        search.try(size, "below", gap, x, body.bottom + gap, cost + off + 30);
      }
      for (let y = head.y - height - 34; y <= head.y + 34; y += 4) {
        const from = Math.abs(y - (head.y - height * 0.6));
        const off = from * 0.05 + Math.max(0, from - height * 0.6) * 0.8;
        search.try(size, "right", gap, body.right + gap, y, cost + off + 3);
        search.try(
          size,
          "left",
          gap,
          body.left - gap - width,
          y,
          cost + off + 4
        );
      }
    }
  }
  return search.best;
}

/** Two or three short lines read as speech. One long line or a tower does not. */
function clumsiness({ kind, width, height, further = 0 }: BubbleSize): number {
  if (kind === "block") return height * 0.05 + further * 160;
  const ratio = width / height;
  return (
    Math.max(0, ratio - 4) * 4 +
    Math.max(0, 1.7 - ratio) * 14 +
    Math.max(0, height - 74) * 0.5
  );
}

function bodyOf(crew: Crew, speaker: number): Box {
  const { box, pose } = crew.slots[speaker];
  return pose === "crowd" ? { ...box, top: box.top - 7 } : box;
}

class Search {
  best: BubblePlace | null = null;

  private readonly words: Walls;
  private readonly sentence: Walls;
  private readonly solid: Walls;
  private readonly others: Walls; // of its own crew
  private readonly pictures: Walls;

  constructor(private readonly question: Question) {
    const { crew, speaker } = question;
    const reach = grow(bodyOf(crew, speaker), 480);
    const near = (boxes: Box[]) => boxes.filter((box) => touch(box, reach));
    this.words = new Walls(near(question.words));
    this.sentence = new Walls(question.sentence);
    this.solid = new Walls(near(question.solid));
    this.others = new Walls(
      crew.slots
        .filter((_, i) => i !== speaker)
        // Heads are rounder than their boxes: a tail may graze the corner of
        // one in the pile.
        .map(({ box, pose }) =>
          pose === "crowd" ? grow(box, -9, -4) : grow(box, -1, 0)
        )
    );
    this.pictures = new Walls(near(question.pictures));
  }

  try(
    size: BubbleSize,
    side: Side,
    gap: number,
    x: number,
    y: number,
    clumsy: number
  ): void {
    const [left, top] = [Math.round(x), Math.round(y)];
    const box = {
      left,
      top,
      right: left + size.width,
      bottom: top + size.height,
    };
    if (!isInside(box, this.question.view)) return;
    let cost = clumsy + Math.max(0, gap - 14) * 0.5;
    if (this.isWorse(cost)) return;
    if (this.isBlocked(box, size.kind)) return;
    cost += this.costOf(box);
    if (this.isWorse(cost)) return;

    const tail = this.tailOf(box, side);
    if (!tail) return;
    cost += tail.cost;
    if (this.isWorse(cost)) return;
    const tools = this.toolsOf(size, box, side, tail.parts);
    if (!tools) return;

    const { speaker, strict } = this.question;
    const { tip } = tail;
    this.best = { size, box, speaker, tip, tools, cost, covers: !strict };
  }

  private isWorse(cost: number): boolean {
    return !!this.best && cost >= this.best.cost;
  }

  private isBlocked(box: Box, kind: BubbleKind): boolean {
    const { crew, strict } = this.question;
    if (this.sentence.at(grow(box, 2)) || this.solid.at(grow(box, 4))) {
      return true;
    }
    if (crew.slots.some((slot) => touch(grow(box, 4), slot.box))) return true;
    return (
      strict &&
      hullOf(box, kind).some((part) => !!this.words.at(grow(part, 3, 0)))
    );
  }

  private costOf(box: Box): number {
    let cost = 0;
    for (const picture of this.pictures.allAt(box)) {
      cost += sharedArea(box, picture) / 440;
    }
    if (this.question.strict) return cost;
    for (const word of this.words.allAt(box)) {
      cost += sharedArea(box, word) / 22;
      // Slicing through a line looks like a mistake, covering it does not.
      if (box.top > word.top + 2 || box.bottom < word.bottom - 4) cost += 6;
    }
    return cost;
  }

  /** The tail to the one who speaks, if there is a way for it. */
  private tailOf(box: Box, side: Side) {
    const { head, crew, isAsked, strict } = this.question;
    let tail = straightTail(box, side, head);
    let cost = 0;
    if (tail.parts.some((part) => this.others.at(part))) {
      if (isAsked) {
        // From the side it is hard to tell who is meant.
        tail = stopAtCrew(tail, side, crew);
        cost += side === "left" || side === "right" ? 45 : 12;
      } else if (strict) return null;
      else cost += 40;
    }
    if (touch(box, grow(at(tail.tip), 0.01))) return null;
    if (tail.length < 6 || tail.length > LONGEST_TAIL) return null;
    cost += Math.max(0, tail.length - 22) * 0.5;
    cost += Math.max(0, 11 - tail.length) * 2;

    for (const part of tail.parts) {
      if (this.sentence.at(part) || this.solid.at(part)) return null;
      const words = this.words.allAt(strict ? grow(part, 1) : part).length;
      if (strict && words > 0) return null;
      cost += words * 4;
    }
    return { ...tail, cost };
  }

  /** The slip goes across the edge away from the tail, if there is room. */
  private toolsOf(
    { kind }: BubbleSize,
    box: Box,
    side: Side,
    tail: Box[]
  ): Box | null {
    const { tools: slip, view } = this.question;
    if (kind === "hush" || !slip) return box;
    const width = TOOLS_WIDTH[slip];
    const middle = (box.left + box.right) / 2 - width / 2;
    const left = Math.max(view.left, Math.min(middle, view.right - width));
    const top = box.top + 5 - TOOLS_HEIGHT;
    const bottom = box.bottom - 5;
    for (const y of side === "above" ? [top, bottom] : [bottom, top]) {
      const tools = {
        left,
        top: y,
        right: left + width,
        bottom: y + TOOLS_HEIGHT,
      };
      if (!isInside(tools, view)) continue;
      if (this.sentence.at(grow(tools, 1))) continue;
      if (this.solid.at(grow(tools, 2))) continue;
      if (tail.some((part) => touch(grow(tools, 3), part))) continue;
      return tools;
    }
    return null;
  }
}

/**
 * The next comment of the same crew in the same spot, so that the arrows stay
 * under the pointer. Null when it does not fit there.
 */
export function placeNext(
  question: Question,
  before: BubblePlace
): BubblePlace | null {
  const { sizes, crew, head, view, solid, sentence, strict, words } = question;
  const { tools } = before;
  const middle = (tools.left + tools.right) / 2;
  const toolsBelow = tools.bottom > before.box.bottom;
  const body = around(crew.slots.map((slot) => slot.box));
  const blocked = new Walls([
    ...solid,
    ...crew.slots.map((slot) => slot.box),
    ...sentence,
  ]);
  const text = new Walls(words);
  for (const size of sizes) {
    const { width, height } = size;
    const left = Math.round(middle - width / 2);
    const top = toolsBelow ? before.box.bottom - height : before.box.top;
    const box = { left, top, right: left + width, bottom: top + height };
    if (!isInside(box, view) || blocked.at(grow(box, 2))) continue;
    if (strict && hullOf(box, size.kind).some((part) => text.at(part)))
      continue;
    const side = sideOf(box, body, head);
    const tail = stopAtCrew(straightTail(box, side, head), side, crew);
    if (tail.length > 110) continue;
    if (strict && tail.parts.some((part) => text.at(part))) continue;
    return { ...before, size, box, speaker: question.speaker, tip: tail.tip };
  }
  return null;
}

function sideOf(box: Box, body: Box, head: Head): Side {
  if (box.bottom < body.top + 20) return "above";
  if (box.top > body.bottom - 6) return "below";
  return box.left > head.x ? "right" : "left";
}

interface Tail {
  from: Point;
  tip: Point;
  length: number;
  parts: Box[]; // that together cover it
}

/** Its tip stops a little short of the head, on the way from the bubble. */
function straightTail(box: Box, side: Side, head: Head): Tail {
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  const from = {
    x:
      side === "right"
        ? box.left
        : side === "left"
        ? box.right
        : clamp(head.x, box.left + width * 0.2, box.right - width * 0.2),
    y:
      side === "above"
        ? box.bottom
        : side === "below"
        ? box.top
        : clamp(head.y, box.top + height * 0.3, box.bottom - height * 0.3),
  };
  const angle = Math.atan2(from.y - head.y, from.x - head.x);
  const away = head.reach(angle) + 5.5;
  return tailBetween(from, {
    x: head.x + Math.cos(angle) * away,
    y: head.y + Math.sin(angle) * away,
  });
}

function stopAtCrew(tail: Tail, side: Side, { slots }: Crew): Tail {
  const boxes = slots.map(({ box }) => box);
  const { from, tip } = tail;
  const right = Math.max(...boxes.map((box) => box.right)) + 5;
  const left = Math.min(...boxes.map((box) => box.left)) - 5;
  if (side === "right") {
    return tailBetween(from, { x: Math.max(tip.x, right), y: from.y });
  }
  if (side === "left") {
    return tailBetween(from, { x: Math.min(tip.x, left), y: from.y });
  }
  if (side === "below") {
    const feet = Math.max(...boxes.map((box) => box.bottom)) + 9;
    return tailBetween(from, { x: tip.x, y: feet });
  }
  const tops = boxes
    .filter((box) => tip.x > box.left + 5 && tip.x < box.right - 5)
    .map((box) => box.top - 5);
  return tailBetween(from, { x: tip.x, y: Math.min(tip.y, ...tops) });
}

function tailBetween(from: Point, tip: Point): Tail {
  const parts = [0.12, 0.35, 0.6, 0.95].map((share) => {
    const x = from.x + (tip.x - from.x) * share;
    const y = from.y + (tip.y - from.y) * share;
    const half = 5.5 - 4 * share;
    return { left: x - half, top: y - half, right: x + half, bottom: y + half };
  });
  const length = Math.hypot(from.x - tip.x, from.y - tip.y);
  return { from, tip, length, parts };
}

// Steps outside the curve: shares of half the width and half the height.
const STEPS: Record<BubbleKind, [x: number, y: number][]> = {
  voice: [
    [1, 0.55],
    [0.93, 0.77],
    [0.8, 0.92],
    [0.6, 1],
  ],
  shout: [
    [1, 0.6],
    [0.93, 0.8],
    [0.8, 0.94],
    [0.62, 1],
  ],
  hush: [
    [1, 0.6],
    [0.8, 0.9],
    [0.55, 1],
  ],
  block: [
    [1, 0.92],
    [0.97, 0.98],
    [0.92, 1],
  ],
};

/** A few boxes that cover the bubble, without its empty corners. */
export function hullOf(box: Box, kind: BubbleKind): Box[] {
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  const halfWidth = (box.right - box.left) / 2 + 1.5;
  const halfHeight = (box.bottom - box.top) / 2 + 1.5;
  return STEPS[kind].map(([shareX, shareY]) => ({
    left: x - halfWidth * shareX,
    top: y - halfHeight * shareY,
    right: x + halfWidth * shareX,
    bottom: y + halfHeight * shareY,
  }));
}

function at({ x, y }: Point): Box {
  return { left: x, top: y, right: x, bottom: y };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
