import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import {
  button,
  click,
  creatures,
  crowdOn,
  crowds,
  fakeLayout,
  openPage,
  post,
  removePage,
  said,
  wait,
} from "./fakePage";
import { shadowRoot } from "./shadowHost";
import { isTrustedEvent } from "./trusted";

// The real guard unless a test replaces it.
vi.mock("./trusted", { spy: true });

/** What the page shows of a comment that its reader has just posted. */

beforeEach(fakeLayout);
afterEach(() => {
  removePage();
  vi.mocked(isTrustedEvent).mockReset();
});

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
    // Nor with a click, or by looking for the words.
    expect(crowd).toHaveAttribute("inert");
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
    expect(first).not.toHaveAttribute("inert");
    expect(shadowRoot.querySelector("[aria-live]")).toHaveTextContent("Same.");
    await click(button("Next comment"));
    expect(said()).toEqual(["Me too."]);
    expect(mine).toHaveAttribute("inert");
    expect(shadowRoot.querySelector(".bubble .slot")).toHaveAttribute("inert");
    expect(shadowRoot.querySelector("[aria-live]")).toBeEmptyDOMElement();
    expect(visibleMarks()).toEqual(before);
  });

  it("answers the user's clicks, which the page gets as if it weren't there", async () => {
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    await post("Same here.", "It rains");
    const crowd = crowdOn("It rains");
    const { style } = crowd.querySelector<HTMLElement>(".creature")!;
    const at = (side: "left" | "top") =>
      parseFloat(crowd.style[side]) + parseFloat(style[side]) + 5;
    const press = async () => {
      fireEvent.click(document.body, {
        clientX: at("left"),
        clientY: at("top"),
      });
      await wait(1000);
    };
    await press(); // a script
    expect(said()).toEqual(["Same here."]);
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    await press();
    expect(said()).toEqual([]);
    await press();
    expect(said()).toEqual(["Same here."]);
    fireEvent.click(document.body, { clientX: 900, clientY: 700 });
    await wait(1000);
    expect(said()).toEqual(["Same here."]);
  });

  it("is there although someone else has the only place", async () => {
    // Room for one, next to the end of a line that both sentences are in.
    const html =
      "<p>It rains today. Not here.</p>" +
      ["0 0 1024 50", "0 0 38 5000", "310 0 1024 5000", "0 125 1024 5000"]
        .map((at) => `<button at="${at}"></button>`)
        .join("");
    await openPage({ comments: { "It rains today.": ["Yes."] }, html });
    expect(creatures()).toHaveLength(1);
    await post("Mine.", "Not here.");
    expect(crowdOn("Not here.").querySelectorAll(".creature")).toHaveLength(1);
    expect(crowdOn("It rains today.")).toBeUndefined();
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

  it("brings no keeper, who only knows of the others", async () => {
    const keeper = () =>
      [...shadowRoot.querySelectorAll("button")].find((b) =>
        b.ariaLabel?.startsWith("Commentarium:")
      );
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    await post("Same here.", "It rains");
    expect(crowds()).toHaveLength(1);
    expect(keeper()).toBeUndefined();

    removePage();
    fakeLayout();
    await openPage({ comments: { "One.": ["First!"] } });
    await post("Me too.", "One.");
    expect(keeper()?.ariaLabel).toBe("Commentarium: 1 comment on this page");
  });
});
