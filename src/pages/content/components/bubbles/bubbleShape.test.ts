import { describe, expect, it } from "vitest";
import { type BubbleKind, kindOf, outline } from "./bubbleShape";

const KINDS: BubbleKind[] = ["voice", "shout", "block", "hush"];
const SIZES = { smallest: [28, 26], largest: [340, 1200] };
// Where the tail points to, as a share of the bubble's width and height.
const TIPS = {
  above: [0.4, -0.3],
  below: [0.6, 1.3],
  left: [-0.3, 0.5],
  right: [1.3, 0.5],
  corner: [1.2, 1.2],
};

describe("outline", () => {
  for (const kind of KINDS) {
    for (const [size, [width, height]] of Object.entries(SIZES)) {
      for (const [side, [x, y]] of Object.entries(TIPS)) {
        it(`is one closed line: ${kind}, ${size}, tail ${side}`, () => {
          const tip = { x: x * width, y: y * height };
          const d = outline(width, height, tip, kind);
          expect(d).toMatch(/^M[^MZ]+Z$/);
          const points = pointsOf(d);
          expect(points.flat().every(Number.isFinite)).toBe(true);

          // The tail and nothing else leaves the box. A spike may graze it.
          const outside = points.filter(
            ([px, py]) =>
              px < -2 || py < -2 || px > width + 2 || py > height + 2
          );
          expect(outside).toContainEqual([round(tip.x), round(tip.y)]);
          expect(outside.length).toBeLessThanOrEqual(3);

          // It ends where it began. A shout is all straight lines, and there
          // the last one is drawn by closing it.
          if (kind !== "shout") {
            expect(points[points.length - 1]).toEqual(points[0]);
          }
        });
      }
    }
  }
});

const round = (v: number) => Number(v.toFixed(1));

/** All points of a path, those that bend its curves too. */
function pointsOf(d: string): number[][] {
  const numbers = d.match(/-?[\d.]+|NaN|Infinity/g)!.map(Number);
  return numbers.flatMap((v, i) => (i % 2 ? [] : [[v, numbers[i + 1]]]));
}

describe("kindOf", () => {
  it("goes by what is said", () => {
    expect(kindOf({ text: "Same." })).toBe("voice");
    expect(kindOf({ text: "I put it in the CIA files." })).toBe("voice");
    expect(kindOf({ text: "sourfaux. SOURFAUX!" })).toBe("shout");
    expect(kindOf({ text: "It climbed out of the jar. ".repeat(4) })).toBe(
      "block"
    );
    expect(kindOf({ list: [{ id: "a", text: "Same." }] })).toBe("block");
    expect(kindOf({ hush: true })).toBe("hush");
  });
});
