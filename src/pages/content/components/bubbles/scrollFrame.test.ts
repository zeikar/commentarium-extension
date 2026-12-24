import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScrollFrames } from "./scrollFrame";

// jsdom has no layout. Here every element has what its test gives it.
type Layout = Record<string, number | DOMRect>;
const layouts = new Map<Element, Layout>();
const layOut = (element: Element, layout: Layout) =>
  layouts.set(element, layout);

const SIZES = [
  "clientLeft",
  "clientTop",
  "clientWidth",
  "clientHeight",
  "scrollWidth",
  "scrollHeight",
  "scrollLeft",
  "scrollTop",
] as const;

beforeEach(() => {
  for (const size of SIZES) {
    vi.spyOn(Element.prototype, size, "get").mockImplementation(function (
      this: Element
    ) {
      return Number(layouts.get(this)?.[size] ?? 0);
    });
  }
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return Number(layouts.get(this)?.offsetWidth ?? 0);
    }
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return (layouts.get(this)?.rect as DOMRect) ?? new DOMRect();
    }
  );
});

afterEach(() => {
  layouts.clear();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** The frame around the words in an element that scrolls. */
function frameAround(scroller: string, layout: Layout) {
  document.body.innerHTML = scroller;
  const element = document.body.firstElementChild!;
  layOut(element, layout);
  layOut(document.documentElement, { clientWidth: 1000, scrollHeight: 3000 });
  const root = document.createElement("div");
  return new ScrollFrames(root).around(element.firstElementChild);
}

const SCROLLER = `<div style="overflow: auto"><p>Words</p></div>`;
const LAYOUT = {
  rect: new DOMRect(100, 50, 400, 200),
  offsetWidth: 400,
  clientWidth: 400,
  clientHeight: 200,
  scrollWidth: 900,
  scrollHeight: 1000,
  scrollTop: 60,
};

describe("the frame of an element that scrolls", () => {
  it("is as far up as the reader has scrolled", () => {
    const { origin, bounds } = frameAround(SCROLLER, LAYOUT);
    expect(origin).toEqual({ x: 100, y: -10 });
    expect(bounds).toEqual({ left: 100, top: -10, right: 1000, bottom: 990 });
  });

  it("is so on a page that is zoomed, where its pixels are smaller", () => {
    const rect = new DOMRect(100, 50, 200, 100);
    const { origin, view, bounds } = frameAround(SCROLLER, { ...LAYOUT, rect });
    expect(origin).toEqual({ x: 100, y: 20 });
    expect(view).toEqual({ left: 100, top: 50, right: 300, bottom: 150 });
    expect(bounds).toEqual({ left: 100, top: 20, right: 550, bottom: 520 });
  });

  it("goes on to the left where the text does", () => {
    const { bounds } = frameAround(
      SCROLLER.replace("auto", "auto; direction: rtl"),
      LAYOUT
    );
    expect([bounds.left, bounds.right]).toEqual([-400, 500]);
  });
});

describe("the frame of the page", () => {
  const frame = () => {
    layOut(document.documentElement, { clientWidth: 1000, scrollHeight: 3000 });
    const frames = new ScrollFrames(document.createElement("div"));
    return { frames, page: frames.around(document.body) };
  };

  it("begins at the edge of the window, wherever <html> does", () => {
    const { frames, page } = frame();
    layOut(page.content, { rect: new DOMRect(140, 0, 1000, 3000) });
    frames.sync();
    expect(page.content.style.left).toBe("-140px");
  });

  it("ends where the page does, or the page would grow", () => {
    const { frames, page } = frame();
    frames.fit();
    expect(page.content.style.height).toBe("3000px");
  });
});
