import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import {
  click,
  creatures,
  crowdOn,
  crowds,
  fakeLayout,
  openPage,
  post,
  posted,
  removePage,
  said,
  scrollTo,
  visible,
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

/** What the page's scripts can tell apart, when they look again and again. */
const visibleToPage = () => ({
  marks: [...CSS.highlights].flatMap(([name, mark]) => [name, mark, ...mark]),
  // By the points that hit them. Nobody of the reader's own can be hit.
  others: crowds()
    .filter((crowd) => !posted().includes(crowd))
    .flatMap((crowd) => [
      crowd,
      crowd.style.cssText,
      ...[...crowd.querySelectorAll<HTMLElement>("button, .bubble")].map(
        ({ style }) => [style.left, style.top, style.width].join()
      ),
    ]),
});
const expectNoChange = (before: ReturnType<typeof visibleToPage>) => {
  const now = visibleToPage();
  expect(now).toEqual(before);
  // The same objects, and not only equal ones.
  for (const [i, mark] of now.marks.entries()) {
    expect(mark).toBe(before.marks[i]);
  }
};

/** Where something of a crowd is in the window. */
const boxOf = (crowd: HTMLElement, selector: string) => {
  const { style } = crowd.querySelector<HTMLElement>(selector)!;
  const px = (name: "left" | "top" | "width" | "height") =>
    parseFloat(style[name]);
  const left = parseFloat(crowd.style.left) + px("left");
  const top = parseFloat(crowd.style.top) + px("top");
  return new DOMRect(left, top, px("width"), px("height"));
};

/** A click in the middle of what the page doesn't see. */
const pressOn = async (element: Element, target = document.body as Element) => {
  const crowd = element.closest<HTMLElement>(".spot")!;
  const { left, top, width, height } = boxOf(crowd, `.${element.classList[0]}`);
  const event = new MouseEvent("click", {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: left + width / 2,
    clientY: top + height / 2,
  });
  target.dispatchEvent(event);
  await wait(1000);
  return event;
};
const mine = (selector: string) => posted()[0].querySelector(selector)!;

const PANEL = { left: 600, top: 16, right: 1000, bottom: 700 };
const BOX = '<div at="500 420 900 700" style="border: 1px solid black"></div>';

describe("a posted comment", () => {
  it("wakes up by its sentence, and the page can't tell", async () => {
    await openPage({ html: "<p>It rains today.</p>" });
    const before = visibleToPage();
    expect(before.marks).not.toEqual([]);
    await post("Same here.", "It rains");

    // Inert, so the page finds it neither with a click nor by its words.
    const [crowd] = posted();
    expect(crowd.ariaLabel).toContain("It rains");
    expect(crowd.querySelector(".creature")).toHaveClass("speaking");
    expect(said()).toEqual(["Same here."]);
    expect(crowd.querySelectorAll(".quoted")).toHaveLength(1);
    expectNoChange(before);
  });

  it("is the first one on a page without comments", async () => {
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    await post("Same here.", "It rains");
    expect(said()).toEqual(["Same here."]);
    expect(CSS.highlights.size).toBe(0);
  });

  it("stands by itself where others are already, who don't move", async () => {
    await openPage({ openCount: 1, onAll: ["Whole page."], cornerCount: 1 });
    const before = visibleToPage();
    await post("Me too.", "Two.");
    expect(posted()).toHaveLength(1);
    expect(crowdOn("Two.").querySelectorAll(".creature")).toHaveLength(1);
    // Its bubble lies on the other one.
    expect(said()).toEqual(["First!", "Me too."]);
    expectNoChange(before);

    // Nor does anyone fall silent when it is asked.
    const region = shadowRoot.querySelector("[aria-live]");
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(region).toHaveTextContent("Same.");
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    await pressOn(mine(".creature"));
    expect(said()).toEqual(["First!", "Same."]);
    await pressOn(mine(".creature"));
    expect(said()).toEqual(["First!", "Same.", "Me too."]);
    expect(region).toBeEmptyDOMElement();
  });

  it("makes nobody look again for a place on the page", async () => {
    // A ledge that is not in the window that was looked at.
    const html = '<div at="500 1950 900 2200" style="border: 1px solid"></div>';
    await openPage({ onAll: ["Whole page."], cornerCount: 1, html });
    await scrollTo(250);
    const before = visibleToPage();
    expect(crowds()).toHaveLength(3);
    await post("Me too.", "Two.");
    await post("Nice page.");
    expectNoChange(before);
  });

  it("comes to a stage that is there since the panel is open", async () => {
    const { update } = await openPage({ comments: {}, html: "<p>Rain.</p>" });
    const { host } = shadowRoot;
    expect(shadowRoot.querySelector(".page")).toBeNull();
    update({ panel: PANEL });
    await act(() => vi.dynamicImportSettled());
    await wait(1000);
    const page = shadowRoot.querySelector<HTMLElement>(".page")!;
    // By itself, for the page can take the style sheets away.
    expect(page.style).toMatchObject({
      position: "absolute",
      overflow: "clip",
    });
    const size = page.style.height;
    document.documentElement.style.zoom = "2";
    await wait(100);
    const zoom = getComputedStyle(host).zoom;

    await post("Same here.", "Rain.");
    expect(posted()).toHaveLength(1);
    expect(getComputedStyle(host).zoom).toBe(zoom);
    update({ panel: undefined });
    await wait(1000);
    expect(shadowRoot.querySelector(".page")).toBe(page);
    expect(page.style.height).toBe(size);
    document.documentElement.style.zoom = "";
  });

  it("is not under the panel, where the others are", async () => {
    const { update } = await openPage({ openCount: 1 });
    const places = () => crowds().map((crowd) => boxOf(crowd, ".creature"));
    const before = places();
    const panel = { left: 76, top: 0, right: 1024, bottom: 700 };
    update({ panel });
    await wait(1000);
    expect(places()).toEqual(before);
    expect(visible(crowds().map((c) => c.querySelector(".creature")!))).toEqual(
      []
    );

    await post("Me too.", "Two.");
    expect(visible([mine(".creature")])).toHaveLength(1);
    expect(boxOf(posted()[0], ".creature").right).toBeLessThan(76);
    expect(places().slice(0, 3)).toEqual(before);

    // Also when that is opened again, or moved, after the comment.
    update({ panel: { ...panel, left: 0, right: 40 } });
    await wait(1000);
    expect(boxOf(posted()[0], ".creature").left).toBeGreaterThan(40);
  });

  it("without a quote is beside the panel as well", async () => {
    const { update } = await openPage({ html: BOX });
    const panel = { left: 700, top: 0, right: 1000, bottom: 700 };
    update({ panel });
    await post("Nice page.");
    expect(boxOf(posted()[0], ".creature").right).toBeLessThan(700);
    expect(said()).toEqual(["Nice page.about this page"]);
  });

  it("answers the user's clicks, which the page gets as if it weren't there", async () => {
    await openPage({ comments: {}, html: "<p>It rains today.</p>" });
    await post("Same here.", "It rains");
    await pressOn(mine(".creature")); // a script
    expect(said()).toEqual(["Same here."]);
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    await pressOn(mine(".creature"));
    expect(said()).toEqual([]);
    await pressOn(mine(".creature"));
    expect(said()).toEqual(["Same here."]);
    fireEvent.click(document.body, { clientX: 900, clientY: 700 });
    await wait(1000);
    expect(said()).toEqual(["Same here."]);
  });

  it("opens where it says “…”, and presses no button under it", async () => {
    // Room for that, but not for any words.
    const html =
      "<p>It rains today.</p>" +
      ["0 0 1024 60", "240 0 1024 5000", "0 165 1024 5000"]
        .map((at) => `<button at="${at}"></button>`)
        .join("");
    await openPage({ comments: {}, html });
    await post("Same here.", "It rains today.");
    expect(said()).toEqual(["…"]);
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    const opened = await pressOn(mine(".bubble"));
    expect(said()).toEqual(["Same here."]);
    expect(opened.defaultPrevented).toBe(false); // the page must not know

    const below = document.querySelector("button")!;
    const onButton = await pressOn(mine(".bubble"), below);
    expect(onButton.defaultPrevented).toBe(true);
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
    const before = visibleToPage();
    expect(creatures()).toHaveLength(1);
    await post("Mine.", "Not here.");
    expect(posted()[0].querySelectorAll(".creature")).toHaveLength(1);
    expectNoChange(before);

    // And in front of them, so it is the one that is clicked.
    const [other] = crowdOn("It rains today.").querySelectorAll(".creature");
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    const saidBefore = said();
    await pressOn(mine(".creature"), other);
    expect(other).toHaveClass("asleep");
    expect(said()).not.toEqual(saidBefore);
  });

  it("has its eyes open but says nothing in quiet", async () => {
    await openPage({ settings: { quiet: true }, openCount: 3 });
    await post("Me too.", "Two.");
    expect(said()).toEqual([]);
    const asleep = [...shadowRoot.querySelectorAll(".spot:has(.asleep)")];
    expect(asleep).toEqual(["One.", "Two.", "Three."].map(crowdOn));
    expect(mine(".creature")).toHaveClass("listening");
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
