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
const bubble = () => shadowRoot.querySelector(".spot .bubble")!;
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
    // Over everyone, and too late for them to go elsewhere.
    document.body.insertAdjacentHTML(
      "beforeend",
      `<aside at="60 0 460 700" style="position: sticky">
        <button at="60 0 460 700"></button>
      </aside>`
    );
    await wait(2000);
    expect(visible(creatures())).toEqual([creatureOn("Two.")]);
    expect(said()).toEqual(["Same."]);
    expect(visible([bubble()])).toHaveLength(1);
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
