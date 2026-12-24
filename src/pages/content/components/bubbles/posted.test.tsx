import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  click,
  creatures,
  crowdOn,
  crowds,
  fakeLayout,
  openPage,
  post,
  removePage,
  said,
} from "./fakePage";
import { shadowRoot } from "./shadowHost";

/** What the page shows of a comment that its reader has just posted. */

beforeEach(fakeLayout);
afterEach(removePage);

/** All that the page's scripts can read of the marks. */
const visibleMarks = () =>
  [...CSS.highlights].map(([name, ranges]) => [name, [...ranges]]);

const BOX = '<div at="500 420 900 700" style="border: 1px solid black"></div>';

describe("a posted comment", () => {
  it("wakes up by its sentence, and the page can't tell", async () => {
    await openPage({ html: "<p>It rains today.</p>" });
    const before = visibleMarks();
    expect(before).not.toEqual([]);
    await post("Same here.", "It rains");

    const crowd = crowdOn("It rains");
    expect(crowd.querySelector(".creature")).toHaveClass("speaking");
    expect(said()).toEqual(["Same here."]);
    expect(crowd.querySelectorAll(".quoted")).toHaveLength(1);
    expect(visibleMarks()).toEqual(before);
  });

  it("is the first one on a page without comments", async () => {
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    await post("Same here.", "It rains");
    expect(said()).toEqual(["Same here."]);
    expect(CSS.highlights.size).toBe(0);
  });

  it("joins those who are on that sentence already", async () => {
    await openPage({ openCount: 0 });
    const before = visibleMarks();
    await post("Me too.", "Two.");
    expect(crowds()).toHaveLength(3);
    expect(crowdOn("Two.").querySelectorAll(".creature")).toHaveLength(2);
    expect(said()).toEqual(["Me too."]);
    expect(visibleMarks()).toEqual(before);

    // Also when the reader asks for it later.
    const [first, mine] = crowdOn("Two.").querySelectorAll(".creature");
    await click(first);
    expect(said()).toEqual(["Same."]);
    expect(visibleMarks()).not.toEqual(before);
    await click(mine);
    expect(said()).toEqual(["Me too."]);
    expect(visibleMarks()).toEqual(before);
  });

  it("has its eyes open but says nothing in quiet", async () => {
    await openPage({ settings: { quiet: true }, openCount: 3 });
    await post("Me too.", "Two.");
    expect(said()).toEqual([]);
    const asleep = [...shadowRoot.querySelectorAll(".spot:has(.asleep)")];
    expect(asleep).toEqual([crowdOn("One."), crowdOn("Three.")]);
    expect(crowdOn("Two.").querySelector(".asleep")).toBeNull();
  });

  it("appears at an edge without a quote, although the corner is full", async () => {
    await openPage({ comments: {}, onAll: [], cornerCount: 0, html: BOX });
    await post("Nice page.");
    expect(crowds().map(({ ariaLabel }) => ariaLabel)).toEqual([
      "Comment about this page",
    ]);
    expect(said()).toEqual(["Nice page.about this page"]);
    expect(CSS.highlights.size).toBe(0);
  });

  it("does not appear for another page or a sentence that is gone", async () => {
    await openPage();
    await post("Me too.", "Two.", "https://example.com/other");
    await post("Me too.", "Four.");
    expect(creatures()).toHaveLength(3);
    expect(said()).toEqual([]);
  });

  it("is not counted by the keeper, who only knows of the others", async () => {
    const keeper = () =>
      [...shadowRoot.querySelectorAll("button")].find((b) =>
        b.ariaLabel?.startsWith("Commentarium:")
      );
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    expect(keeper()).toBeUndefined();
    await post("Same here.", "It rains");
    expect(keeper()?.ariaLabel).toBe("Commentarium: your comment on this page");
  });
});
