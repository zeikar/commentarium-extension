import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import {
  button,
  click,
  creatures,
  crowdOn,
  crowds,
  fakeLayout,
  LINE,
  openPage,
  removePage,
  said,
  scrollTo,
  wait,
} from "./fakePage";
import { setOnEverywhere } from "./settings";
import { shadowRoot } from "./shadowHost";
import { isTrustedEvent } from "./trusted";

// The real guard unless a test replaces it.
vi.mock("./trusted", { spy: true });

beforeEach(fakeLayout);
afterEach(() => {
  removePage();
  vi.mocked(isTrustedEvent).mockReset();
});

describe("who is there", () => {
  it("draws a creature for every sentence that is on the page", async () => {
    await openPage({ comments: { "One.": ["Hi"], "Gone.": ["Where?"] } });
    expect(crowds()).toHaveLength(1);
    expect(crowdOn("One.")).toBeDefined();
    expect(creatures()).toHaveLength(1);
  });

  it("draws up to seven for one sentence, with the others behind", async () => {
    const texts = Array.from({ length: 9 }, (_, i) => `Number ${i + 1}`);
    await openPage({ comments: { "One.": texts } });
    expect(creatures()).toHaveLength(7);
    expect(shadowRoot.querySelectorAll(".creature.crowd")).toHaveLength(4);
  });

  it("follows a page that a script slides along, in the next frame", async () => {
    await openPage();
    const before = parseFloat(crowdOn("One.").style.top);
    const [one] = document.querySelectorAll("p");
    one.setAttribute("at", "40 300 520 320");
    one.style.transform = "translateY(200px)";
    await act(() => vi.advanceTimersByTimeAsync(20));
    expect(parseFloat(crowdOn("One.").style.top)).toBe(before + 200);
  });

  it("draws only those in the window, and finds the others in time", async () => {
    const quotes = Array.from({ length: 40 }, (_, i) => `Sentence ${i}!`);
    const comments = Object.fromEntries(quotes.map((q) => [q, [`On ${q}`]]));
    await openPage({ comments });
    expect(crowdOn("Sentence 3!")).toBeDefined();
    expect(crowdOn("Sentence 30!")).toBeUndefined();

    await scrollTo(2800);
    expect(crowdOn("Sentence 3!")).toBeUndefined();
    expect(crowdOn("Sentence 30!")).toBeDefined();
  });

  it("follows the sentence when the page changes above it", async () => {
    await openPage();
    const before = crowdOn("Two.").style.top;
    document.body.prepend(document.createElement("p"));
    await wait(1500);
    expect(parseFloat(crowdOn("Two.").style.top)).toBe(
      parseFloat(before) + LINE
    );
  });

  it("follows it when that grows in a page that doesn't", async () => {
    const [resizes, observed] = [new Set<ResizeObserverCallback>(), new Set()];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resizes.add(callback);
        }
        observe = (element: Element) => observed.add(element);
        disconnect = () => observed.clear();
      }
    );
    const html =
      '<img at="0 0 300 0"><section><p at="40 100 520 120">Two.</p></section>';
    await openPage({ comments: { "Two.": ["Same."] }, html });
    const before = parseFloat(crowdOn("Two.").style.top);
    // One that has loaded late.
    expect(observed).toContain(document.querySelector("img"));
    document.querySelector("p")!.setAttribute("at", "40 300 520 320");
    for (const callback of resizes) callback([], null!);
    expect(parseFloat(crowdOn("Two.").style.top)).toBe(before + 200);
    vi.unstubAllGlobals();
  });
});

describe("who speaks without being asked", () => {
  it.each([
    [0, false, []],
    [2, false, ["First!", "Same."]],
    [5, false, ["First!", "Same.", "Hm."]],
    [2, true, []],
  ])("with openCount %i, quiet %s", async (openCount, quiet, expected) => {
    await openPage({ openCount, settings: { quiet } });
    expect(said()).toEqual(expected);
    expect(shadowRoot.querySelectorAll(".spot .asleep")).toHaveLength(
      3 - expected.length
    );
  });

  it("is only the first of a crowd, and only once", async () => {
    await openPage({
      comments: { "One.": ["First!", "Second."] },
      openCount: 2,
    });
    expect(said()).toEqual(["First!"]);
    await click(button("Close"));
    fireEvent.scroll(document);
    await wait(3000);
    expect(said()).toEqual([]);
  });

  it("is nobody else in their place", async () => {
    await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await wait(3000);
    expect(said()).toEqual([]);
  });
});

describe("asking", () => {
  it("is answered aloud as well, but nobody else is", async () => {
    await openPage({ openCount: 1 });
    const region = shadowRoot.querySelector("[aria-live=polite]")!;
    expect(said()).toEqual(["First!"]);
    expect(region).toBeEmptyDOMElement();
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(region).toHaveTextContent("Same.");
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(region).toBeEmptyDOMElement();
  });

  it("underlines the sentence without telling the page", async () => {
    await openPage();
    const underlines = () => shadowRoot.querySelectorAll(".quoted");
    expect(underlines()).toHaveLength(0);
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(crowdOn("Two.").querySelectorAll(".quoted")).toHaveLength(1);
    expect(underlines()).toHaveLength(1);
    // Each line under a text that is a highlight makes every frame slower.
    expect([...CSS.highlights.keys()]).toEqual(["commentarium-quote"]);
  });

  it("wakes a sleeper, and puts it back to sleep", async () => {
    await openPage();
    const creature = () => crowdOn("Two.").querySelector(".creature")!;
    expect(creature()).toHaveClass("asleep");
    fireEvent.click(creature());
    expect(creature()).toHaveClass("startled");
    expect(said()).toEqual([]);
    await wait(1000);
    expect(creature()).toHaveClass("speaking");
    expect(said()).toEqual(["Same."]);

    await click(creature());
    expect(creature()).toHaveClass("asleep");
    expect(said()).toEqual([]);
  });

  it("steps through a crowd, or lists all of it", async () => {
    const texts = ["Number 1", "Number 2", "Number 3", "Number 4"];
    const { onOpenPanel } = await openPage({ comments: { "One.": texts } });
    await click(creatures()[1]);
    expect(said()).toEqual(["Number 2"]);
    expect(creatures()[0]).toHaveClass("listening");

    await click(button("Next comment"));
    expect(said()).toEqual(["Number 3"]);
    await click(button("Next comment"));
    await click(button("Next comment"));
    expect(said()).toEqual(["Number 1"]);
    await click(button("Previous comment"));
    expect(said()).toEqual(["Number 4"]);

    await click(button("Show all 4 comments"));
    expect(
      [...shadowRoot.querySelectorAll("li")].map((li) => li.textContent)
    ).toEqual(texts);
    button("Open in panel").click();
    expect(onOpenPanel).toHaveBeenCalledOnce();
  });

  it("shows how many have no room, and all of them when asked", async () => {
    const texts = ["Number 1", "Number 2", "Number 3", "Number 4", "Number 5"];
    // Just enough left out for one or two of them.
    const html = ["0 0 1024 50", "165 50 1024 5000", "0 125 1024 5000"]
      .map((at) => `<button at="${at}"></button>`)
      .join("");
    await openPage({ comments: { "One.": texts }, html });
    const count = creatures().length;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(4);
    const others = button("Show all 5 comments");
    expect(others).toHaveTextContent(`+${5 - count}`);
    // It knows where the window ends. The sentence begins at 40px.
    const { style } = others;
    const room = parseFloat(style.getPropertyValue("--room"));
    expect(40 + parseFloat(style.left) + room).toBeCloseTo(1024);
    await click(others);
    expect(shadowRoot.querySelectorAll("li")).toHaveLength(5);
  });

  it("closes with Escape and leaves the focus with the creature", async () => {
    await openPage();
    await click(crowdOn("One.").querySelector(".creature")!);
    button("Close").focus();
    fireEvent.keyDown(button("Close"), { key: "Escape" });
    await wait(0);
    expect(said()).toEqual([]);
    expect(shadowRoot.activeElement).toBe(
      crowdOn("One.").querySelector(".creature")
    );
  });
});

describe("the pointer", () => {
  it("goes through everything while the reader drags it over the page", async () => {
    await openPage();
    const { host } = shadowRoot;
    // A script would find out whether there is anything.
    fireEvent.pointerDown(document.body);
    expect(host).not.toHaveAttribute("inert");
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    fireEvent.pointerDown(document.body);
    expect(host).toHaveAttribute("inert");
    fireEvent.pointerUp(document.body);
    expect(host).not.toHaveAttribute("inert");
    // Let go over a frame, which only the next move tells.
    fireEvent.pointerDown(document.body);
    fireEvent.pointerMove(document.body, { buttons: 1 });
    expect(host).toHaveAttribute("inert");
    fireEvent.pointerMove(document.body);
    expect(host).not.toHaveAttribute("inert");
    fireEvent.pointerDown(host);
    expect(host).not.toHaveAttribute("inert");
  });
});

describe("for one page view", () => {
  it("everyone stays as they are when the page or the panel changes", async () => {
    const { update } = await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await click(crowdOn("Two.").querySelector(".creature")!);
    expect(said()).toEqual(["Same."]);

    const late = document.createElement("aside");
    document.body.append(late);
    await wait(3000);
    update({ onOpenPanel: () => {} });
    fireEvent(window, new Event("resize"));
    await wait(3000);
    expect(said()).toEqual(["Same."]);
  });

  it("starts over on the next page", async () => {
    const { update } = await openPage({ openCount: 1 });
    await click(crowdOn("One.").querySelector(".creature")!);
    await click(crowdOn("Two.").querySelector(".creature")!);
    update({ pageUrl: "https://example.com/next" });
    expect(crowds()).toEqual([]);
    await wait(5000);
    expect(said()).toEqual(["First!"]);
  });

  it("leaves nothing behind when switched off", async () => {
    await openPage({ openCount: 2 });
    expect(CSS.highlights.size).toBe(1);
    await act(() => setOnEverywhere(false));
    await wait(1000);
    expect(shadowRoot.childNodes).toHaveLength(0);
    expect(CSS.highlights.size).toBe(0);
  });
});
