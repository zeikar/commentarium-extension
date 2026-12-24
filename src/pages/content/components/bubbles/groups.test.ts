import { beforeEach, describe, expect, it } from "vitest";
import type { BubbleComment } from "@pages/background/bubbles/api";
import { findCrowds } from "./groups";

beforeEach(() => {
  document.body.innerHTML = `<p>It rains <b>today</b>.</p><p>It rains.</p>`;
});

const comment = (
  id: string,
  exact: string | null,
  prefix = ""
): BubbleComment => ({
  id,
  text: `On ${exact}`,
  anchor: exact === null ? null : { exact, prefix, suffix: "", path: "" },
});

const crowds = (...comments: BubbleComment[]) =>
  findCrowds(comments).map(({ id, comments, range }) => ({
    id,
    who: comments.map((c) => c.id).join(" "),
    quote: String(range),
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

  it("leaves out what is not on the page, and comments on all of it", () => {
    expect(
      crowds(
        comment("a", "It snows"),
        comment("b", null),
        comment("c", "today")
      )
    ).toEqual([{ id: "c", who: "c", quote: "today" }]);
  });
});
