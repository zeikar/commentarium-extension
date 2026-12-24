import { describe, expect, it } from "vitest";
import { grow, isInside, touch } from "./boxes";
import type { Box } from "./bubbleShape";
import { KEEPER_REACH, perch, placeKeeper } from "./perch";
import { wordsAndControls } from "./placement";
import { coveredBy, randomPage } from "./randomPage";

const PAGES = Array.from({ length: 300 }, (_, i) => randomPage(i + 1).scene);

describe("on the edges of any page", () => {
  const visits = PAGES.flatMap(({ near, bounds }) =>
    near.pictures.map((picture) => {
      const { left, top, right } = picture;
      const ledge = { left, top, right, bottom: top };
      const scene = { ledge, near, bounds, taken: [], largest: 1.5 };
      return {
        scene,
        // One with legs and one that has none.
        crews: (["egg", "puddle"] as const).map((shape) =>
          perch(shape, scene, () => true)
        ),
      };
    })
  );

  it("no creature covers a word, a link or a button", () => {
    let found = 0;
    for (const { scene, crews } of visits) {
      for (const crew of crews) {
        if (!crew) continue;
        found++;
        expect(coveredBy(crew.seen, scene)).toEqual([]);
        const [{ box }] = crew.slots;
        expect(isInside(box, scene.bounds)).toBe(true);
        expect(box.bottom).toBe(scene.ledge.top);
      }
    }
    expect(found).toBeGreaterThan(50);
  });

  it("it is not there without room for its bubble", () => {
    const { scene } = visits.find(({ crews: [crew] }) => crew)!;
    expect(perch("egg", scene, () => false)).toBeNull();
  });

  it("two keep out of each other's way", () => {
    for (const { scene, crews } of visits) {
      if (!crews[0]) continue;
      const taken = crews[0].seen;
      const other = perch("loaf", { ...scene, taken }, () => true);
      if (other) expect(coveredBy(other.seen, { ...scene, taken })).toEqual([]);
    }
  });
});

describe("the keeper", () => {
  const HEIGHT = 800;
  const shown = ({ left, top, right, bottom }: Box): Box => ({
    left: Math.max(0, left),
    top,
    right,
    bottom: Math.min(HEIGHT, bottom),
  });
  const line = (left: number, top: number) => ({
    left,
    top,
    right: left + 200,
    bottom: top + 18,
  });

  it("looks over the bottom edge where nothing is in the way", () => {
    const article = [line(KEEPER_REACH + 1, 300), line(300, 780)];
    const { pose, box } = placeKeeper(article, [line(10, 700)], HEIGHT);
    expect(pose).toBe("peek");
    expect(box.bottom).toBeCloseTo(HEIGHT);
  });

  it("leans into the margin where words come by, as far as it goes", () => {
    const wide = placeKeeper([line(60, 300)], [], HEIGHT);
    expect(wide).toMatchObject({ pose: "lean", fromLeft: true });
    expect(wide.box.left).toBe(0);

    const narrow = placeKeeper([line(12, 300)], [], HEIGHT);
    expect(narrow.pose).toBe("lean");
    expect(narrow.box.left).toBeLessThan(0);
    expect(narrow.box.right).toBeGreaterThan(0);
  });

  it("covers no word of any page, wherever that is scrolled to", () => {
    for (const { near } of PAGES) {
      const words = wordsAndControls(near);
      const { box } = placeKeeper(words, [], HEIGHT);
      const passed = { ...shown(box), top: 0, bottom: HEIGHT };
      const isSeen = box.right > 0 && box.top < HEIGHT;
      if (isSeen) expect(words.some((word) => touch(word, passed))).toBe(false);
    }
  });

  it("covers nothing that stays in the window", () => {
    for (const { near } of PAGES) {
      const words = wordsAndControls(near);
      const { box } = placeKeeper([], words, HEIGHT);
      const seen = grow(shown(box), -0.01);
      const isSeen = box.right > 0 && box.top < HEIGHT;
      if (isSeen) expect(words.filter((word) => touch(word, seen))).toEqual([]);
    }
  });
});
