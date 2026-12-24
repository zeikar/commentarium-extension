import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import {
  click,
  creatures,
  crowdOn,
  fakeLayout,
  openPage,
  removePage,
  said,
  visible,
  wait,
} from "./fakePage";
import { shadowRoot } from "./shadowHost";

/** Who steps aside for what of the page. */

beforeEach(fakeLayout);
afterEach(removePage);

const PAINTED = "background-color: white";
const bubble = () => shadowRoot.querySelector<HTMLElement>(".spot .bubble")!;
const creatureOn = (quote: string) =>
  crowdOn(quote).querySelector(".creature")!;

describe("a header", () => {
  const BAR = `<div at="0 0 1024 40" style="position: fixed; ${PAINTED}"></div>`;

  /** So far that the first sentence is under it. */
  const scrollUnder = async (bar: Element) => {
    expect(visible(creatures())).toHaveLength(creatures().length);
    bar.setAttribute("at", "0 90 1024 130"); // it stays in the window
    window.scrollY = 90;
    fireEvent.scroll(document);
    await wait(100);
    expect(visible(creatures())).not.toContain(creatureOn("One."));
    expect(visible(creatures())).toContain(creatureOn("Two."));
  };

  it("hides those who are under it", async () => {
    await openPage({ html: BAR });
    await scrollUnder(document.querySelector("div")!);
  });

  it("hides also a bubble, but not from who asks for it", async () => {
    await openPage({ html: BAR, openCount: 1 });
    document.querySelector("div")!.setAttribute("at", "0 50 1024 90");
    window.scrollY = 50;
    fireEvent.scroll(document);
    await wait(100);
    expect(visible([bubble()])).toEqual([]);
    expect(visible(creatures())).toHaveLength(3);
    await click(creatureOn("One."));
    expect(visible([bubble()])).toHaveLength(1);
    await click(creatureOn("One."));
    expect(said()).toEqual([]);
  });

  it("does so in a web component as well", async () => {
    class Bar extends HTMLElement {
      connectedCallback() {
        this.attachShadow({ mode: "open" }).innerHTML = BAR;
      }
    }
    customElements.define("x-bar", Bar);
    await openPage({ html: '<x-bar at="0 0 1024 900"></x-bar>' });
    const bar = document.querySelector("x-bar")!;
    await scrollUnder(bar.shadowRoot!.firstElementChild!);
  });

  it("does so in an app that is fixed as a whole", async () => {
    await openPage({
      comments: { "One.": ["First!"], "Two.": ["Same."] },
      html: `<main at="0 0 1024 700" style="position: fixed">
        <p>One.</p><p>Two.</p>${BAR.replace("fixed", "sticky")}
      </main>`,
    });
    await scrollUnder(document.querySelector("div")!);
  });
});

describe("a sidebar", () => {
  it("leaves alone what the reader has asked for", async () => {
    await openPage();
    await click(creatureOn("Two."));
    // Over everyone, with no other place for them.
    document.body.insertAdjacentHTML(
      "beforeend",
      `<aside at="0 0 460 700" style="position: sticky">
        <button at="0 0 460 700"></button>
      </aside>`
    );
    await wait(2000);
    expect(visible(creatures())).toEqual([creatureOn("Two.")]);
    expect(said()).toEqual(["Same."]);
    expect(visible([bubble()])).toHaveLength(1);
  });
});

describe("beside a sidebar", () => {
  /** What there is in it, on what it scrolls along. */
  const sidebar = (at: string, words = at) => {
    document.querySelector("aside")?.remove();
    document.body.insertAdjacentHTML(
      "beforeend",
      `<aside at="${at}" style="position: sticky">
        <button at="${words}"></button>
      </aside>`
    );
  };

  it("nobody stays under it who has another place", async () => {
    await openPage();
    const before = creatureOn("Two.").getAttribute("style");
    sidebar("76 0 476 700");
    await wait(2000);
    expect(visible(creatures())).toHaveLength(3);
    expect(creatureOn("Two.").getAttribute("style")).not.toBe(before);
  });

  it("everyone goes by where it is in a window of another size", async () => {
    await openPage();
    sidebar("0 0 476 700");
    await wait(2000);
    expect(visible(creatures())).toHaveLength(0);
    document.querySelector("aside button")!.setAttribute("at", "400 0 476 700");
    fireEvent(window, new Event("resize"));
    await wait(100); // and not only after the next pass
    expect(visible(creatures())).toHaveLength(3);
  });

  it("the rest of a crowd speaks and says how many are under it", async () => {
    const seven = Array.from({ length: 7 }, (_, i) => `Number ${i}`);
    const html = '<button at="0 0 36 5000"></button>'; // not there
    await openPage({ comments: { "One.": seven }, html });
    expect(visible(creatures())).toHaveLength(7);
    expect(shadowRoot.querySelector(".others")).toBeNull();
    sidebar("150 0 1000 700");
    await wait(2000);
    const { length } = visible(creatures());
    expect(length).toBeGreaterThan(0);
    expect(length).toBeLessThan(7);
    const others = shadowRoot.querySelector(".others");
    expect(others).toHaveTextContent(`+${7 - length}`);
  });
});

describe("our panel", () => {
  it("cuts nothing off that the reader asks for", async () => {
    const { update } = await openPage({ comments: { "Two.": ["Same."] } });
    await click(creatureOn("Two."));
    const right = () => {
      const { left, width } = bubble().style;
      return 40 + parseFloat(left) + parseFloat(width);
    };
    expect(right()).toBeGreaterThan(200);
    update({ panel: { left: 200, top: 0, right: 1000, bottom: 700 } });
    await wait(1000);
    expect(right()).toBeLessThan(200);
    // Nowhere is any room, and there it is all the same.
    update({ panel: { left: 0, top: 0, right: 1000, bottom: 700 } });
    await wait(1000);
    expect(visible([bubble()])).toHaveLength(1);
    expect(said()).toEqual(["Same."]);
  });
});

describe("a menu that opens", () => {
  const MENU = `position: absolute; z-index: 5; ${PAINTED}`;
  const html = `<nav at="0 80 1024 240" style="visibility: hidden; ${MENU}"></nav>`;
  const open = async (isOpen: boolean) => {
    const nav = document.querySelector("nav")!;
    nav.style.visibility = isOpen ? "visible" : "hidden";
    fireEvent.pointerOver(document.body);
    await wait(200);
  };

  it("hides who is under it until it is closed", async () => {
    await openPage({ html });
    await click(creatureOn("One."));
    expect(visible(creatures())).toHaveLength(3);
    await open(true);
    expect(visible(creatures())).toEqual([creatureOn("Three.")]);
    expect(bubble()).toHaveClass("covered");
    await open(false);
    expect(visible(creatures())).toHaveLength(3);
    expect(visible([bubble()])).toHaveLength(1);
  });

  it("is not anything that has always been beside the words", async () => {
    const card = `<nav at="100 80 1024 700" style="position: absolute; ${PAINTED}"></nav>`;
    await openPage({ html: card });
    expect(visible(creatures())).toHaveLength(3);
  });
});
