import type { Box } from "./bubbleShape";
import { SHAPES, type ShapeName } from "./creatureShapes";
import type { Scene, Surroundings } from "./placement";
import { touch } from "./boxes";

/** Pages for the tests of what is placed on them. */

const SHAPE_NAMES = Object.keys(SHAPES) as ShapeName[];
const HEIGHT = 1000;

/** Numbers from 0 to 1, the same ones in every run. */
function numbers(seed: number): () => number {
  let state = seed * 7919 + 1;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** A page of columns with paragraphs, pictures and buttons, made at random. */
export function randomPage(seed: number) {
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
            side: "right",
            ends: {
              left: { at: 0, x: left, endsBlock: false },
              right: { at: 0, x: end, endsBlock: n === 1 },
            },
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
    columns: [],
    taken: [],
    bounds: { left: 0, top: 0, right: width, bottom: HEIGHT },
  };
  const shapes = Array.from(
    { length: count },
    () => SHAPE_NAMES[Math.floor(random() * SHAPE_NAMES.length)]
  );
  return { scene, shapes, text: { width: between(60, 300), random } };
}

/** What anybody may read or use there, as far as it is under these. */
export function coveredBy(
  parts: Box[],
  { near, taken }: Pick<Scene, "near" | "taken">
): Box[] {
  const walls = [...near.words, ...near.controls, ...taken];
  return walls.filter((wall) => parts.some((part) => touch(part, wall)));
}
