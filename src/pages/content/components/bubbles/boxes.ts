import type { Box } from "./bubbleShape";

export function shift<T extends Box>(box: T, x: number, y: number): T {
  return {
    ...box,
    left: box.left + x,
    top: box.top + y,
    right: box.right + x,
    bottom: box.bottom + y,
  };
}

/** What is on the right of x = 0 is on the left of it then. */
export function mirror<T extends Box>(box: T): T {
  return { ...box, left: -box.right, right: -box.left };
}

export function grow(box: Box, x: number, y = x): Box {
  return {
    left: box.left - x,
    top: box.top - y,
    right: box.right + x,
    bottom: box.bottom + y,
  };
}

export function touch(a: Box, b: Box): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

export function isInside(box: Box, outer: Box): boolean {
  return (
    box.left >= outer.left &&
    box.right <= outer.right &&
    box.top >= outer.top &&
    box.bottom <= outer.bottom
  );
}

/** What two boxes share. Its sides are the wrong way around when nothing. */
export function shared(a: Box, b: Box): Box {
  return {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
}

export function sharedArea(a: Box, b: Box): number {
  const { left, top, right, bottom } = shared(a, b);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

export function around(boxes: Box[]): Box {
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)),
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

const ROW = 32; // about a line of text

/**
 * Boxes sorted by height. Finding a place asks thousands of times what is in
 * the way, and only a few lines ever are.
 */
export class Walls {
  private readonly rows = new Map<number, Box[]>();

  constructor(boxes: Box[]) {
    for (const box of boxes) {
      const last = Math.floor(box.bottom / ROW);
      for (let row = Math.floor(box.top / ROW); row <= last; row++) {
        const others = this.rows.get(row);
        if (others) others.push(box);
        else this.rows.set(row, [box]);
      }
    }
  }

  /** One of them that this box touches. */
  at(box: Box): Box | undefined {
    const last = Math.floor(box.bottom / ROW);
    for (let row = Math.floor(box.top / ROW); row <= last; row++) {
      const found = this.rows.get(row)?.find((other) => touch(box, other));
      if (found) return found;
    }
    return undefined;
  }

  /** All that this box touches. */
  allAt(box: Box): Box[] {
    const first = Math.floor(box.top / ROW);
    const last = Math.floor(box.bottom / ROW);
    const found: Box[] = [];
    for (let row = first; row <= last; row++) {
      for (const other of this.rows.get(row) ?? []) {
        // One that is several rows high counts in the first they share.
        const counted = Math.max(first, Math.floor(other.top / ROW)) === row;
        if (counted && touch(box, other)) found.push(other);
      }
    }
    return found;
  }
}
