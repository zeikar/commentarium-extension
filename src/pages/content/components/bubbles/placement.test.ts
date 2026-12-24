import { describe, expect, it } from "vitest";
import { around, grow, isInside, shift, touch } from "./boxes";
import { placeBubble } from "./bubblePlacement";
import type { Box } from "./bubbleShape";
import { SHAPES, type ShapeName } from "./creatureShapes";
import { type Crew, headOf, moveCrew } from "./crew";
import {
  isStillFree,
  placeCrew,
  type Scene,
  type Surroundings,
  wordsAndControls,
} from "./placement";

const SHAPE_NAMES = Object.keys(SHAPES) as ShapeName[];
const HEIGHT = 1000;

/** Numbers from 0 to 1, the same ones in every run. */
function numbers(seed: number): () => number {
  let state = seed * 7919 + 1;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** A page of columns with paragraphs, pictures and buttons, made at random. */
function randomPage(seed: number) {
  const random = numbers(seed);
  const between = (from: number, to: number) => from + random() * (to - from);
  const width = between(360, 1600);
  const near: Surroundings = {
    words: [],
    controls: [],
    pictures: [],
    frames: [],
    rules: [],
  };
  const lines: Scene["sentence"][] = [];
  const pitch = between(14, 34);
  const high = Math.min(pitch, between(12, 20));
  const columns = Math.ceil(random() * 3);
  const margin = random() < 0.3 ? 4 : between(10, width * 0.2);
  const column = (width - 2 * margin) / columns;

  for (let i = 0; i < columns; i++) {
    const left = margin + i * column;
    const right = left + column - between(4, 60);
    for (let y = 10; y < HEIGHT - 60; ) {
      const thing = random();
      if (thing < 0.06) {
        const box = { left, top: y, right: left + 110, bottom: y + 30 };
        near.controls.push(box);
        y += 44;
      } else if (thing < 0.12) {
        const box = { left, top: y, right, bottom: y + between(90, 200) };
        near.pictures.push({ ...box, isLink: random() < 0.5 });
        y = box.bottom + 10;
      } else {
        for (let n = Math.ceil(random() * 6); n > 0; n--, y += pitch) {
          const end =
            n > 1 ? right - between(0, 30) : between(left + 60, right);
          const line = { left, top: y, right: end, bottom: y + high };
          near.words.push(line);
          const sentence = { ...line, right: between(left + 40, end) };
          lines.push({
            lines: [sentence],
            lineEnd: end,
            endsBlock: n === 1,
          });
        }
        y += between(0, 20);
      }
    }
  }
  const count = Math.ceil(random() ** 2 * 7);
  const scene: Scene = {
    sentence: lines[Math.floor(random() * lines.length)],
    near,
    taken: [],
    bounds: { left: 0, top: 0, right: width, bottom: HEIGHT },
  };
  const shapes = Array.from(
    { length: count },
    () => SHAPE_NAMES[Math.floor(random() * SHAPE_NAMES.length)]
  );
  return { scene, shapes, text: { width: between(60, 300), random } };
}

const PAGES = Array.from({ length: 400 }, (_, i) => randomPage(i + 1));

function coveredBy(parts: Box[], { near, taken }: Scene): Box[] {
  const walls = [...near.words, ...near.controls, ...taken];
  return walls.filter((wall) => parts.some((part) => touch(part, wall)));
}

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
    expect(placed.length).toBeGreaterThan(PAGES.length * 0.75);
    expect(new Set(placed.map(({ pose }) => pose))).toEqual(
      new Set(["stand", "hang", "lean"])
    );
    // Many do not all fit, and then one of them stands for all.
    placed.forEach(({ slots }) => {
      if (slots.length > 1) expect(slots.length).toBeLessThanOrEqual(7);
      else expect(slots[0].scale).toBeGreaterThan(0.8);
    });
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
        hasSteps: false,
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

describe("a crew that has a place", () => {
  const line = { left: 100, top: 300, right: 400, bottom: 318 };
  const scene: Scene = {
    sentence: { lines: [line], lineEnd: 400, endsBlock: true },
    near: { words: [line], controls: [], pictures: [], frames: [], rules: [] },
    taken: [],
    bounds: { left: 0, top: 0, right: 900, bottom: 900 },
  };
  const crew = placeCrew(["egg", "loaf", "tall"], scene)!;

  it("keeps it until something else is there", () => {
    expect(isStillFree(crew, scene)).toBe(true);
    const feet = around(crew.seen);
    const button = { ...feet, top: feet.bottom - 4 };
    const near = { ...scene.near, controls: [button] };
    expect(isStillFree(crew, { ...scene, near })).toBe(false);
  });

  it("moves with everything that belongs to it", () => {
    const moved = moveCrew(crew, 30, -200);
    expect(partsOf(moved)).toEqual(
      partsOf(crew).map((part) => shift(part, 30, -200))
    );
    expect(headOf(moved.slots[0]).y).toBe(headOf(crew.slots[0]).y - 200);
  });
});
