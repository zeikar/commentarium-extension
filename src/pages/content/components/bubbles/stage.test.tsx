import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

beforeEach(fakeLayout);
afterEach(removePage);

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
    expect(CSS.highlights.size).toBeGreaterThan(1);
    await act(() => setOnEverywhere(false));
    await wait(1000);
    expect(shadowRoot.childNodes).toHaveLength(0);
    expect(CSS.highlights.size).toBe(0);
  });
});
