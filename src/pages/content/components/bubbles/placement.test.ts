import { describe, expect, it } from "vitest";
import { around, grow, isInside, shift, touch } from "./boxes";
import { placeBubble } from "./bubblePlacement";
import type { Box } from "./bubbleShape";
import { type Crew, headOf, moveCrew } from "./crew";
import {
  isStillFree,
  placeCrew,
  type Scene,
  wordsAndControls,
} from "./placement";
import { coveredBy, randomPage } from "./randomPage";

const PAGES = Array.from({ length: 400 }, (_, i) => randomPage(i + 1));

const partsOf = ({ seen, stroke }: Crew) =>
  stroke ? [...seen, stroke.solid] : seen;

describe("on any page", () => {
  const crews = PAGES.map(({ scene, shapes }) => placeCrew(shapes, scene));

  it("no creature covers a word, a link or a button", () => {
    crews.forEach((crew, i) => {
      if (!crew) return;
      const { scene } = PAGES[i];
      expect(coveredBy(partsOf(crew), scene)).toEqual([]);
      for (const part of crew.seen) {
        expect(isInside(part, grow(scene.bounds, 0.01))).toBe(true);
      }
    });
  });

  it("most sentences get their creatures, in every pose", () => {
    const placed = crews.filter((crew) => crew !== null);
    expect(placed.length).toBeGreaterThan(PAGES.length * 0.9);
    expect(new Set(placed.map(({ slots }) => slots[0].pose))).toEqual(
      new Set(["stand", "hang", "lean"])
    );
    // Hardly anybody has to be small for that.
    const small = placed.filter(({ slots }) => slots[0].scale < 0.8);
    expect(small.length).toBeLessThan(PAGES.length * 0.05);
  });

  it("two crowds keep out of each other's way", () => {
    crews.forEach((crew, i) => {
      if (!crew) return;
      const scene = { ...PAGES[i].scene, taken: partsOf(crew) };
      const other = placeCrew(["horn"], scene);
      if (other) expect(coveredBy(partsOf(other), scene)).toEqual([]);
    });
  });

  it("a bubble that opens by itself covers no word either", () => {
    let opened = 0;
    crews.forEach((crew, i) => {
      if (!crew) return;
      const { scene, text } = PAGES[i];
      const size = { kind: "voice", ...sizeOf(text), innerWidth: 0 } as const;
      const { lines } = scene.sentence;
      const words = wordsAndControls(scene.near, lines[lines.length - 1]);
      const place = placeBubble({
        sizes: [size],
        head: headOf(crew.slots[0]),
        speaker: 0,
        crew,
        sentence: lines,
        words,
        strict: true,
        pictures: scene.near.pictures,
        solid: [],
        view: scene.bounds,
        tools: "plain",
        isAsked: false,
      });
      if (!place) return;
      opened++;
      expect(place.covers).toBe(false);
      expect(isInside(place.box, scene.bounds)).toBe(true);
      // The corners of its box are empty.
      for (const word of [...words, ...lines]) {
        expect(shareUnder(place.box, word)).toBeLessThan(0.02);
      }
      for (const { box } of crew.slots) {
        expect(touch(box, place.box)).toBe(false);
      }
    });
    expect(opened).toBeGreaterThan(PAGES.length * 0.3);
  });
});

function sizeOf({ width, random }: { width: number; random: () => number }) {
  return { width, height: 40 + random() * 60 };
}

/** How much of a word is under a bubble, which is a superellipse. */
function shareUnder(bubble: Box, word: Box): number {
  if (!touch(bubble, word)) return 0;
  const { left, top, right, bottom } = bubble;
  let hits = 0;
  for (let i = 0.5; i < 40; i++) {
    for (let j = 0.5; j < 8; j++) {
      const x = word.left + ((word.right - word.left) * i) / 40;
      const y = word.top + ((word.bottom - word.top) * j) / 8;
      const dx = Math.abs(2 * x - left - right) / (right - left);
      const dy = Math.abs(2 * y - top - bottom) / (bottom - top);
      if (dx ** 2.8 + dy ** 2.8 < 1) hits++;
    }
  }
  return hits / 320;
}

const line = { left: 300, top: 300, right: 600, bottom: 318 };
const scene: Scene = {
  sentence: {
    lines: [line],
    side: "right",
    ends: {
      left: { at: 0, x: 300, endsBlock: false },
      right: { at: 0, x: 600, endsBlock: true },
    },
  },
  near: { words: [line], controls: [], pictures: [], frames: [], rules: [] },
  columns: [],
  taken: [],
  bounds: { left: 0, top: 0, right: 900, bottom: 900 },
};
const allOf = (crew: Crew) => around(partsOf(crew));

describe("the side of a sentence", () => {
  const SEVEN = ["egg", "loaf", "tall", "horn", "egg", "loaf", "tall"] as const;
  const wall = { left: 601, top: 0, right: 900, bottom: 900 };
  const blocked = { ...scene.near, controls: [wall] };

  it("is the one it is read on", () => {
    expect(allOf(placeCrew(["egg"], scene)!).left).toBeGreaterThan(600);
    const { ends } = scene.sentence;
    const mirrored = placeCrew(["egg"], {
      ...scene,
      sentence: { ...scene.sentence, side: "left", ends },
    })!;
    expect(allOf(mirrored).right).toBeLessThan(300);
    expect(mirrored.stroke).toMatchObject({
      from: { x: 300 },
      isMirrored: true,
    });
  });

  it("is the other one if there is no room", () => {
    const crew = placeCrew(["egg"], { ...scene, near: blocked })!;
    expect(allOf(crew).right).toBeLessThan(300);
  });

  it("is the other one for someone whom a sidebar would pass by", () => {
    const columns = [{ ...wall, left: 610 }];
    const crew = placeCrew(["egg"], { ...scene, columns })!;
    expect(allOf(crew).right).toBeLessThan(300);
    // If nowhere is better, rather that than none.
    const bounds = { ...scene.bounds, left: 299 };
    const beside = placeCrew(["egg"], { ...scene, columns, bounds })!;
    expect(allOf(beside).left).toBeGreaterThan(600);
  });

  it("has a marker that ends before a sidebar", () => {
    const columns = [{ ...wall, left: 640 }];
    const crew = placeCrew(["egg"], { ...scene, columns })!;
    expect(crew.stroke!.solid.right).toBeLessThan(640);
    // It takes no room from whoever is on it.
    expect(around(crew.seen).right).toBeGreaterThan(634);
    const near = { ...scene.near, controls: columns };
    expect(isStillFree(crew, { ...scene, near })).toBe(true);
  });

  it("is where all of a crowd fit, or else as many as do", () => {
    expect(placeCrew([...SEVEN], scene)!.slots).toHaveLength(7);
    const walled = { ...scene, near: blocked };
    expect(allOf(placeCrew([...SEVEN], walled)!).right).toBeLessThan(300);

    const near = {
      ...blocked,
      controls: [wall, { left: 0, top: 0, right: 200, bottom: 900 }],
    };
    const { slots } = placeCrew([...SEVEN], { ...scene, near })!;
    expect(slots.length).toBeGreaterThan(1);
    expect(slots.length).toBeLessThan(7);
  });
});

describe("a crew that has a place", () => {
  const crew = placeCrew(["egg", "loaf", "tall"], scene)!;

  it("keeps it until something else is there", () => {
    expect(isStillFree(crew, scene)).toBe(true);
    const feet = around(crew.seen);
    const button = { ...feet, top: feet.bottom - 4 };
    const near = { ...scene.near, controls: [button] };
    expect(isStillFree(crew, { ...scene, near })).toBe(false);
  });

  it.each(["pictures", "frames"] as const)("nor stays on %s", (kind) => {
    const box = { ...allOf(crew), isLink: true };
    const near = {
      ...scene.near,
      [kind]: [grow(box, 20)].map((b) => ({ ...b, isLink: true })),
    };
    expect(isStillFree(crew, { ...scene, near })).toBe(false);
  });

  it("goes along when the words are laid out anew", () => {
    const moved = { ...line, right: 500 };
    const { ends } = scene.sentence;
    const sentence: Scene["sentence"] = {
      ...scene.sentence,
      lines: [moved],
      ends: { ...ends, right: { ...ends.right, x: 500 } },
    };
    const near = { ...scene.near, words: [moved] };
    expect(isStillFree(crew, { ...scene, near, sentence })).toBe(false);
  });

  it("moves with everything that belongs to it", () => {
    const moved = moveCrew(crew, 30, -200);
    expect(partsOf(moved)).toEqual(
      partsOf(crew).map((part) => shift(part, 30, -200))
    );
    expect(headOf(moved.slots[0]).y).toBe(headOf(crew.slots[0]).y - 200);
  });
});
