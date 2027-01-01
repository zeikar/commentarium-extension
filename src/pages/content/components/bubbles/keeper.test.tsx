import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import {
  button,
  click,
  creatures,
  crowds,
  fakeLayout,
  openPage,
  post,
  removePage,
  said,
  scrollTo,
  storedSettings,
  wait,
} from "./fakePage";
import { type BubbleSettings, setOnEverywhere } from "./settings";
import { shadowRoot } from "./shadowHost";
import { isTrustedEvent } from "./trusted";

// The real guard unless a test replaces it.
vi.mock("./trusted", { spy: true });

const DEFAULTS: BubbleSettings = {
  offEverywhere: false,
  offSites: [],
  quiet: false,
  introduced: true,
  selectionOff: false,
};
const NEXT_PAGE = "https://example.com/next";

beforeEach(fakeLayout);
afterEach(() => {
  removePage();
  vi.mocked(isTrustedEvent).mockReset();
});

const BOX = 'style="border: 1px solid black"';
const TWO_BOXES = `
  <div at="500 420 900 700" ${BOX}></div>
  <div at="500 1100 900 1400" ${BOX}></div>`;

describe("comments on the whole page", () => {
  const onAll = ["Nice page.", "Too long.", "I was here.", "Why?"];
  const about = () =>
    crowds().filter((crowd) => crowd.ariaLabel === "Comment about this page");

  it.each([
    [0, 0],
    [1, 1],
    [4, 2],
  ])(
    "with cornerCount %i on two boxes: %i creatures",
    async (cornerCount, expected) => {
      await openPage({ onAll, cornerCount, html: TWO_BOXES });
      await scrollTo(400); // now both boxes are in the window
      expect(about()).toHaveLength(expected);
      expect(creatures()).toHaveLength(3 + expected);
    }
  );

  it("are not shown without an edge", async () => {
    await openPage({ comments: {}, onAll, cornerCount: 4 });
    expect(creatures()).toHaveLength(0);
  });

  // Its top left, on a page that is not scrolled.
  const topOf = (crowd: HTMLElement) => parseFloat(crowd.style.top);

  it.each(
    ["sticky", "fixed"].flatMap((position) =>
      [0, 24].flatMap((gap) =>
        ["a stranger", "the reader"].map((who) => ({ position, gap, who }))
      )
    )
  )(
    "by $who are not under a $position header $gap px above a box",
    async ({ position, gap, who }) => {
      const top = 64 + gap;
      const html = `
        <div at="0 0 1024 64" style="position: ${position}; background: red"></div>
        <div at="500 ${top} 900 ${top + 300}" ${BOX}></div>
        <div at="500 600 900 900" ${BOX}></div>`;
      const isStranger = who === "a stranger";
      await openPage({
        comments: { "Gone.": ["Where?"] },
        onAll: isStranger ? ["Nice page."] : [],
        cornerCount: 1,
        html,
      });
      if (!isStranger) await post("Nice page.");
      expect(creatures()).toHaveLength(1);
      expect(creatures()[0]).not.toHaveClass("covered");
      expect(topOf(crowds()[0])).toBe(600);
    }
  );

  it("are not under a header that waits further down either", async () => {
    const html = `
      <div at="0 900 1024 960" style="position: sticky; background: red"></div>
      <div at="500 970 900 1200" ${BOX}></div>
      <div at="500 1300 900 1500" ${BOX}></div>`;
    await openPage({ onAll, cornerCount: 1, html });
    await scrollTo(700);
    expect(topOf(about()[0])).toBe(1300);
  });

  it("keep their place when the reader scrolls them under a header", async () => {
    const html = `
      <div at="0 0 1024 64" style="position: fixed; background: red"></div>
      ${TWO_BOXES}`;
    await openPage({ onAll, cornerCount: 1, html });
    const header = document.querySelector("[at]")!;
    window.scrollY = 380; // the top of the box is at 40
    header.setAttribute("at", "0 380 1024 444");
    fireEvent.scroll(document);
    await wait(500);
    fireEvent(window, new Event("resize"));
    await wait(3000);
    expect(topOf(about()[0]) + about()[0].offsetTop).toBe(420);
    expect(about()[0].querySelector(".creature")).toHaveClass("covered");
  });

  it("say what they are about", async () => {
    await openPage({ onAll, cornerCount: 1, html: TWO_BOXES });
    const creature = about()[0].querySelector(".creature")!;
    expect(creature).toHaveClass("peek", "asleep");
    await click(creature);
    expect(said()).toEqual(["Nice page.about this page"]);
  });

  it.each([
    [3, ["First!", "Same.", "Hm."]],
    [4, ["First!", "Same.", "Hm.", "Nice page.about this page"]],
  ])(
    "with openCount %i begin after those on sentences",
    async (openCount, expected) => {
      const html = TWO_BOXES;
      await openPage({ onAll, cornerCount: 2, openCount, html });
      expect(said().sort()).toEqual(expected.sort());
    }
  );
});

const keeper = () =>
  shadowRoot.querySelector<HTMLElement>(".keeper .creature")!;
const speech = () =>
  shadowRoot.querySelector(".keeper .bubble .voice")?.textContent;

describe("the keeper", () => {
  it("introduces itself once ever", async () => {
    const settings = { introduced: false };
    const { update } = await openPage({ settings });
    expect(speech()).toBe("Strangers left 3 comments on this page.");
    expect(shadowRoot.querySelector(".keeper .product")).toHaveTextContent(
      /^Commentarium$/
    );
    expect(await storedSettings()).toEqual(DEFAULTS);

    await wait(9000);
    expect(speech()).toBeUndefined();
    update({ pageUrl: NEXT_PAGE });
    await wait(5000);
    expect(keeper()).toBeInTheDocument();
    expect(speech()).toBeUndefined();
  });

  it("waits with that until its bubble covers nothing", async () => {
    const html = `<button at="90 400 1024 5000"></button>`;
    await openPage({ html, settings: { introduced: false } });
    expect(speech()).toBeUndefined();
    await scrollTo(100);
    await wait(2000);
    expect(keeper()).toHaveClass("peek");
    expect(speech()).toBeUndefined();
    expect(await storedSettings()).toMatchObject({ introduced: false });

    // Who asks gets an answer in any case, and then knows as well.
    await click(keeper());
    expect(speech()).toBeDefined();
    expect(await storedSettings()).toMatchObject({ introduced: true });
  });

  it("is also there when no comment has a creature", async () => {
    await openPage({ comments: { "Gone.": ["Where?"] } });
    expect(creatures()).toHaveLength(0);
    expect(keeper()).toHaveAccessibleName(
      "Commentarium: 1 comment on this page"
    );
    expect(speech()).toBeUndefined();
  });

  it("speaks to whoever points at it, and stays when clicked", async () => {
    await openPage();
    fireEvent.pointerEnter(keeper());
    await wait(100);
    expect(speech()).toBeDefined();
    fireEvent.pointerLeave(keeper());
    await wait(400);
    expect(speech()).toBeUndefined();

    fireEvent.pointerEnter(keeper());
    await click(keeper());
    fireEvent.pointerLeave(keeper());
    await wait(1000);
    expect(speech()).toBeDefined();
    await click(keeper());
    expect(speech()).toBeUndefined();
  });

  it("closes with Escape and when the reader scrolls on", async () => {
    await openPage();
    await click(keeper());
    button("Open panel").focus();
    fireEvent.keyDown(button("Open panel"), { key: "Escape" });
    await wait(0);
    expect(speech()).toBeUndefined();
    expect(shadowRoot.activeElement).toBe(keeper());

    keeper().blur();
    await click(keeper());
    await scrollTo(300);
    expect(speech()).toBeUndefined();
  });

  it("opens the panel", async () => {
    const { onOpenPanel } = await openPage();
    await click(keeper());
    await click(button("Open panel"));
    expect(onOpenPanel).toHaveBeenCalledOnce();
  });
});

describe("the host page", () => {
  it.each([
    "Wake everyone",
    "Quiet, please",
    "Hide on this site",
    "Hide everywhere",
  ])("can't press %s", async (name) => {
    await openPage({ openCount: 1 });
    await click(keeper());
    vi.mocked(chrome.storage.local.set).mockClear();
    await click(button(name));

    expect(isTrustedEvent).toHaveBeenCalledOnce();
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(said()).toEqual(["First!"]);
    expect(keeper()).toBeInTheDocument();
  });
});

describe("the user's clicks", () => {
  beforeEach(() => {
    vi.mocked(isTrustedEvent).mockReturnValue(true);
  });

  const press = async (name: string) => {
    await click(keeper());
    await click(button(name));
  };

  it("put everyone to sleep, also on the next page", async () => {
    const { update } = await openPage({ openCount: 2 });
    expect(said()).toHaveLength(2);
    await press("Quiet, please");
    expect(said()).toEqual([]);
    expect(shadowRoot.querySelectorAll(".spot .asleep")).toHaveLength(3);
    expect(await storedSettings()).toEqual({ ...DEFAULTS, quiet: true });

    update({ pageUrl: NEXT_PAGE });
    await wait(5000);
    expect(creatures()).toHaveLength(3);
    expect(said()).toEqual([]);
  });

  it("wake everyone, which also ends the quiet", async () => {
    const settings = { quiet: true };
    const { update } = await openPage({ openCount: 1, settings });
    expect(said()).toEqual([]);
    await press("Wake everyone");
    await wait(1000);
    expect(said()).toHaveLength(3);
    expect(await storedSettings()).toEqual(DEFAULTS);

    update({ pageUrl: NEXT_PAGE });
    await wait(5000);
    expect(said()).toEqual(["First!"]);
  });

  it("wake also who has no room to speak", async () => {
    // Around the sentence, with just enough left out for the creature.
    const html = ["0 0 1024 50", "150 50 1024 125", "90 125 1024 5000"]
      .map((at) => `<button at="${at}"></button>`)
      .join("");
    await openPage({ comments: { "One.": ["First!"] }, html });
    expect(creatures()[0]).toHaveClass("asleep");
    await press("Wake everyone");
    expect(creatures()[0]).toHaveClass("listening");
    expect(said()).toEqual([]);
  });

  it("wake everyone at once, before the first of them speaks", async () => {
    await openPage();
    await click(keeper());
    fireEvent.click(button("Wake everyone"));
    await wait(0);
    expect(shadowRoot.querySelectorAll(".spot .asleep")).toHaveLength(0);
    expect(said().length).toBeLessThan(2);
  });

  it("wake also those further down, once they are in sight", async () => {
    const boxes = [
      "0 2900 1024 3050",
      "150 3050 1024 3125",
      "90 3125 1024 5000",
    ]
      .map((at) => `<button at="${at}"></button>`)
      .join("");
    await openPage({
      comments: { "One.": ["First!"], "Late.": ["Same."] },
      html: `<p at="40 3100 72 3120">Late.</p>${boxes}`,
    });
    await press("Wake everyone");
    await scrollTo(2800);
    await wait(2000);
    expect(crowds()).toHaveLength(1);
    expect(creatures()[0]).toHaveClass("listening");
  });

  it.each([
    ["Hide on this site", "Hidden on localhost.", { offSites: ["localhost"] }],
    ["Hide everywhere", "Hidden everywhere.", { offEverywhere: true }],
  ])("%s, and leave nothing behind", async (name, message, change) => {
    const { update } = await openPage({ openCount: 2 });
    await press(name);
    expect(await storedSettings()).toEqual({ ...DEFAULTS, ...change });
    expect(creatures()).toHaveLength(0);
    expect(keeper()).toBeNull();
    expect(CSS.highlights.size).toBe(0);
    const farewell = shadowRoot.querySelector("[role=status]");
    expect(farewell).toHaveTextContent(message);
    expect(farewell).toHaveTextContent("The menu in the panel brings us back.");

    // Not even in the time for second thoughts does it look up another page.
    vi.mocked(chrome.runtime.sendMessage).mockClear();
    update({ pageUrl: NEXT_PAGE });
    await wait(4000);
    expect(farewell).toBeInTheDocument();
    await wait(1500);
    expect(shadowRoot.childNodes).toHaveLength(0);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it.each(["Hide on this site", "Hide everywhere"])(
    "undo %s, and all is as before",
    async (name) => {
      const settings = { offSites: ["other.example"], quiet: true };
      await openPage({ settings });
      await press(name);
      expect(creatures()).toHaveLength(0);

      await click(button("Undo"));
      expect(await storedSettings()).toEqual({ ...DEFAULTS, ...settings });
      await wait(4000);
      expect(shadowRoot.querySelector("[role=status]")).toBeNull();
      expect(creatures()).toHaveLength(3);
      expect(keeper()).toBeInTheDocument();
    }
  );

  // Lying on it, or making it transparent.
  const hideFromReader = () =>
    vi.spyOn(IntersectionObserver.prototype, "observe").mockReturnValue();

  it.each([
    ["Wake everyone", "Wake everyone, also on other pages?"],
    ["Quiet, please", "Keep everyone quiet, also on other pages?"],
    ["Hide on this site", "Hide on-page comments on localhost?"],
    ["Hide everywhere", "Hide on-page comments everywhere?"],
  ])("need a yes for %s if they may not have seen it", async (name, asked) => {
    const observe = hideFromReader();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openPage({ openCount: 1 });
    vi.mocked(chrome.storage.local.set).mockClear();
    await press(name);
    expect(confirm.mock.calls).toEqual([[asked]]);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(said()).toEqual(["First!"]);
    // Or anything of what says what it is for.
    const { className } = observe.mock.lastCall![0];
    expect(className).toBe("keeper-front");

    confirm.mockReturnValue(true);
    await click(button(name));
    expect(chrome.storage.local.set).toHaveBeenCalled();
  });

  it("also need one where the page has only just moved the button", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openPage();
    await click(keeper());
    const elsewhere = new DOMRect(300, 300, 236, 150);
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(
      elsewhere
    );
    await click(button("Hide everywhere"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(creatures()).toHaveLength(3);
    // By now it has been there for a second.
    fireEvent.click(button("Hide everywhere"));
    await wait(100);
    expect(confirm).toHaveBeenCalledOnce();
    expect(creatures()).toHaveLength(0);

    await click(button("Undo")); // which is new to the reader
    expect(confirm.mock.lastCall).toEqual([
      "Show on-page comments everywhere?",
    ]);
    expect(creatures()).toHaveLength(0);
  });

  /** Where our elements are drawn, in a layout that has none for them. */
  const drawAs = (rectOf: (element: Element) => DOMRect | undefined) => {
    const { getBoundingClientRect } = Element.prototype;
    const others = vi.mocked(getBoundingClientRect).getMockImplementation()!;
    vi.mocked(getBoundingClientRect).mockImplementation(function (
      this: Element
    ) {
      return rectOf(this) ?? others.call(this);
    });
  };

  it("need none half a second after the bubble has begun to open", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openPage();
    const { getBoundingClientRect } = Element.prototype;
    const others = vi.mocked(getBoundingClientRect).getMockImplementation()!;
    fireEvent.click(keeper());
    const openedAt = performance.now();
    // It pops up for 320 ms, and with it everything that it is made of.
    vi.mocked(getBoundingClientRect).mockImplementation(function (
      this: Element
    ) {
      const share = Math.min(1, (performance.now() - openedAt) / 320);
      if (!this.closest(".bubble")) return others.call(this);
      return new DOMRect(300, 300, 236 * share, 150 * share);
    });
    await wait(600);
    fireEvent.click(button("Hide everywhere"));
    await wait(100);
    expect(confirm).not.toHaveBeenCalled();
    expect(creatures()).toHaveLength(0);
  });

  it("need one where the page has shrunk the button to a speck", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(236);
    await openPage();
    drawAs((e) =>
      e.closest(".keeper") ? new DOMRect(300, 300, 236 / 16, 9) : undefined
    );
    await press("Hide everywhere");
    expect(confirm).toHaveBeenCalledOnce();

    // As with "zoom: 0.8", which some pages have for everything.
    drawAs((e) =>
      e.closest(".keeper") ? new DOMRect(300, 300, 188.6, 150) : undefined
    );
    await wait(1000);
    await click(button("Hide everywhere"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(creatures()).toHaveLength(0);
  });

  it("need one where the page has taken our styles away", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openPage();
    const sheets = [...shadowRoot.adoptedStyleSheets];
    shadowRoot.adoptedStyleSheets = [];
    await press("Hide everywhere");
    shadowRoot.adoptedStyleSheets = sheets;
    expect(confirm).toHaveBeenCalledOnce();
    expect(creatures()).toHaveLength(3);
  });

  it.each([
    "Wake everyone",
    "Quiet, please",
    "Hide on this site",
    "Hide everywhere",
  ])("%s claim nothing when that could not be saved", async (name) => {
    const alert = vi.spyOn(window, "alert").mockReturnValue();
    await openPage();
    // As after an update of the extension under an open page.
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(async () => {
      throw new Error("Extension context invalidated.");
    });
    await press(name);
    expect(alert.mock.calls).toEqual([
      [
        "Commentarium could not save this. Reload the page first, then try again.",
      ],
    ]);
    expect(shadowRoot.querySelector("[role=status]")).toBeNull();
    expect(creatures()).toHaveLength(3);
  });

  it("in the panel's menu undo it as well", async () => {
    await openPage();
    await press("Hide everywhere");
    await act(() => setOnEverywhere(true));
    expect(shadowRoot.querySelector("[role=status]")).toBeNull();
  });

  it("are the only ones that undo", async () => {
    await openPage();
    await press("Hide everywhere");
    vi.mocked(isTrustedEvent).mockReturnValue(false);
    await click(button("Undo"));
    expect(await storedSettings()).toMatchObject({ offEverywhere: true });
  });
});
