import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "./bubbleShape";
import { ledgeLine, measureSentence, survey } from "./survey";

// jsdom has no layout. An element says itself where it is, "left top right
// bottom", and its text fills it.
const boxOf = (element: Element | null) => {
  const [left, top, right, bottom] = element
    ?.getAttribute("at")
    ?.split(" ")
    .map(Number) ?? [0, 0, 1000, 1000];
  return new DOMRect(left, top, right - left, bottom - top);
};

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return boxOf(this);
    }
  );
  vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (
    this: Range
  ) {
    if (this.collapsed || !/\S/.test(this.startContainer.nodeValue!)) {
      return [] as unknown as DOMRectList;
    }
    const { left, top, width, height } = boxOf(
      this.startContainer.parentElement!
    );
    // Every character is as wide as the next.
    const all = this.startContainer.nodeValue!.length;
    const [from, to] = [this.startOffset, this.endOffset];
    return [
      new DOMRect(
        left + (width * from) / all,
        top,
        (width * (to - from)) / all,
        height
      ),
    ] as unknown as DOMRectList;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const REGION = { left: 0, top: 0, right: 1000, bottom: 500 };
const lefts = (boxes: Box[]) => boxes.map(({ left }) => left);

function look(html: string) {
  document.body.innerHTML = html;
  return survey(document.body, REGION);
}

describe("survey", () => {
  it("finds the words that show, and nothing else", () => {
    const { words } = look(`
      <p at="1 0 100 20">Shown</p>
      <p at="2 0 100 20" style="display: none">No</p>
      <p at="3 0 100 20" style="visibility: hidden">No<b at="4 0 9 20" style="visibility: visible">Yes</b></p>
      <p at="5 0 100 20" style="opacity: 0">No</p>
      <p at="6 900 100 920">Further down</p>
      <div at="0 0 200 20" style="overflow: hidden">
        <p at="7 0 100 20">Shown</p>
        <p at="8 40 100 60">Folded away</p>
      </div>
    `);
    expect(lefts(words)).toEqual([1, 4, 7]);
  });

  it("takes what can be used as a whole", () => {
    const { words, controls, pictures } = look(`
      <button at="1 0 100 20">Buy <b at="2 0 9 20">now</b></button>
      <input at="3 0 100 20" />
      <a at="4 0 30 20" href="#"></a>
      <a at="5 0 100 20" href="#">A link is its words</a>
      <img at="6 0 30 20" />
      <img at="7 0 300 200" />
      <a at="0 0 300 200" href="#"><img at="8 0 300 200" /></a>
    `);
    expect(lefts(controls)).toEqual([1, 3, 4, 6]);
    expect(lefts(words)).toEqual([5]);
    expect(pictures.map(({ left, isLink }) => [left, isLink])).toEqual([
      [7, false],
      [8, true],
    ]);
  });

  it("leaves out what does not move with the page", () => {
    const { words } = look(`
      <header at="1 0 900 60" style="position: fixed">Title</header>
      <aside at="2 0 900 60" style="position: sticky">Menu</aside>
      <p at="3 0 100 20">Text</p>
    `);
    expect(lefts(words)).toEqual([3]);
  });

  it("takes a part that scrolls by itself as one", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(2000);
    const { words, controls } = look(`
      <div at="1 0 300 200" style="overflow: hidden auto">
        <p at="2 0 100 20">Now</p><p at="3 400 100 420">Later</p>
      </div>
    `);
    expect(lefts(controls)).toEqual([1]);
    expect(words).toEqual([]);
  });
});

it("finds no frame where a box has the color of what is under it", () => {
  const page = (color: string) =>
    look(`<div at="1 0 300 200" style="background-color: ${color}"></div>`);
  expect(page("white").frames).toEqual([]);
  expect(lefts(page("gray").frames)).toEqual([1]);
});

describe("the ledges", () => {
  const LINE = "1px solid black";
  const ledges = (html: string) =>
    look(html).ledges.map((ledge) => {
      const { left, top } = ledgeLine(ledge);
      return [left, top];
    });

  it("are the tops of boxes and pictures, and the rules under headings", () => {
    expect(
      ledges(`
        <div at="1 100 300 300" style="border: ${LINE}"></div>
        <div at="2 100 300 300" style="background-color: gray"></div>
        <img at="3 100 300 300" />
        <h2 at="4 100 900 140" style="border-bottom: ${LINE}">Heading</h2>
        <footer at="5 100 900 140" style="border-top: ${LINE}"></footer>
      `)
    ).toEqual([
      [1, 100],
      [2, 100],
      [3, 100],
      [4, 139],
      [5, 100],
    ]);
  });

  it("are neither badges and short rules nor half of the page", () => {
    expect(
      ledges(`
        <b at="1 100 60 120" style="border: ${LINE}"></b>
        <main at="2 100 900 480" style="background-color: gray"></main>
        <h3 at="3 100 200 140" style="border-bottom: ${LINE}"></h3>
        <button at="4 100 300 300" style="border: ${LINE}"></button>
      `)
    ).toEqual([]);
  });

  it("are not where the color above is the same", () => {
    const page = (header: string) => `
      <header at="0 0 900 100" style="background-color: ${header}"></header>
      <div at="1 100 500 400" style="background-color: white"></div>`;
    document.body.style.backgroundColor = "gray";
    expect(ledges(page("white"))).toEqual([]);
    expect(ledges(page("black"))).toEqual([[1, 100]]);
    document.body.removeAttribute("style");
  });

  it("show from one end to the other", () => {
    expect(
      ledges(`
        <div at="0 0 200 400" style="overflow: hidden">
          <div at="1 100 300 300" style="border: ${LINE}"></div>
        </div>
      `)
    ).toEqual([]);
  });

  it("are under the caption of a table", () => {
    expect(
      ledges(`
        <table at="1 100 300 400" style="border: ${LINE}">
          <caption at="1 100 300 130">Sourdough</caption>
        </table>
      `)
    ).toEqual([[1, 130]]);
  });
});

describe("measureSentence", () => {
  const sentence = (html: string, isInRow?: boolean) => {
    document.body.innerHTML = html;
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("mark")!.firstChild!);
    return measureSentence(range, isInRow);
  };

  it("follows its last line to the end of the paragraph", () => {
    const measured = sentence(
      `<p at="0 0 300 20"><mark at="0 0 100 20">It rains</mark><i at="100 0 250 20"> today.</i></p>`
    )!;
    expect(measured.lines).toEqual([
      { left: 0, top: 0, right: 100, bottom: 20 },
    ]);
    expect(measured.side).toBe("right");
    expect(measured.ends).toEqual({
      left: { at: 0, x: 0, endsBlock: false },
      right: { at: 0, x: 250, endsBlock: true },
    });
  });

  it("goes on to the end of the row only when told to", () => {
    const row = `<table><tr>
      <td at="0 0 200 20"><mark at="0 0 100 20">It rains</mark></td>
      <td at="200 0 300 20">12 mm</td>
    </tr></table>`;
    expect(sentence(row)!.ends.right.x).toBe(100);
    expect(sentence(row, true)!.ends.right.x).toBe(300);
  });

  it("goes the other way where the text does", () => {
    const { side, ends } = sentence(
      `<p at="0 0 300 20" dir="rtl" style="direction: rtl">
        <mark at="200 0 300 20">It rains</mark><i at="50 0 200 20"> today.</i>
      </p>`
    )!;
    expect(side).toBe("left");
    expect(ends.left).toEqual({ at: 0, x: 50, endsBlock: true });
  });

  it("is nothing where the text is folded away", () => {
    expect(
      sentence(
        `<div at="0 0 300 50" style="overflow: hidden"><p at="0 60 300 80"><mark at="0 60 100 80">It rains</mark></p></div>`
      )
    ).toBeNull();
  });

  it("is nothing where a slider has moved it away", () => {
    expect(
      sentence(
        `<div at="0 0 300 50" style="overflow: hidden"><p at="-300 0 0 20"><mark at="-300 0 -200 20">It rains</mark></p></div>`
      )
    ).toBeNull();
  });
});
