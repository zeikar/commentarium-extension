import { beforeEach, describe, expect, it } from "vitest";
import { findCrowds, isNew } from "./groups";
import type { PageComment } from "./usePageBubbles";

beforeEach(() => {
  document.body.innerHTML = `<p>It rains <b>today</b>.</p><p>It rains.</p>`;
});

const comment = (
  id: string,
  exact: string | null,
  prefix = ""
): PageComment => ({
  id,
  text: `On ${exact}`,
  anchor: exact === null ? null : { exact, prefix, suffix: "", path: "" },
});

const posted = (id: string, exact: string | null): PageComment => ({
  ...comment(id, exact),
  isPosted: true,
});

const crowds = (...comments: PageComment[]) =>
  findCrowds(comments, 2).map(({ id, comments, range }) => ({
    id,
    who: comments.map((c) => c.id).join(" "),
    quote: range && String(range),
  }));

describe("findCrowds", () => {
  it("puts the comments on one sentence together, as the server sorts them", () => {
    expect(
      crowds(
        comment("a", "today"),
        comment("b", "It rains"),
        comment("c", "today"),
        comment("d", "today")
      )
    ).toEqual([
      { id: "a", who: "a c d", quote: "today" },
      { id: "b", who: "b", quote: "It rains" },
    ]);
  });

  it("tells apart what only overlaps or reads the same", () => {
    expect(
      crowds(
        comment("a", "It rains"),
        comment("b", "It rains today"),
        comment("c", "It rains", "today. ")
      ).map(({ who }) => who)
    ).toEqual(["a", "b", "c"]);
  });

  it("leaves out what is not on the page", () => {
    expect(crowds(comment("a", "It snows"), comment("c", "today"))).toEqual([
      { id: "c", who: "c", quote: "today" },
    ]);
  });

  it("puts the first few on the whole page last, each by itself", () => {
    expect(
      crowds(
        comment("a", null),
        comment("b", null),
        comment("c", null),
        comment("d", "today")
      )
    ).toEqual([
      { id: "d", who: "d", quote: "today" },
      { id: "a", who: "a", quote: null },
      { id: "b", who: "b", quote: null },
    ]);
  });

  it("always has a place for what the reader posted, apart from the others", () => {
    expect(
      crowds(
        comment("a", null),
        comment("b", null),
        comment("c", null),
        comment("d", "today"),
        posted("e", null),
        posted("f", "today")
      ).map(({ who }) => who)
    ).toEqual(["d", "a", "b", "f", "e"]);
  });
});

it("isNew: a crowd of what was just posted", () => {
  const isNewOn = (...comments: PageComment[]) =>
    findCrowds(comments, 2).map(isNew);
  expect(isNewOn(posted("a", "today"), posted("b", "today"))).toEqual([true]);
  expect(isNewOn(comment("a", "today"), posted("b", "today"))).toEqual([
    false,
    true,
  ]);
});
