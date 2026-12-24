import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import {
  buildTextIndex,
  describeRange,
  lastCharacter,
  resolveAnchor,
} from "./anchor";
import { setHighlight } from "./highlights";

beforeEach(() => {
  document.body.innerHTML = "";
});

/** The text node with this text in it. */
function textNode(text: string, occurrence = 0): Text {
  const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.includes(text) && occurrence-- === 0) return node;
  }
  throw new Error(`no text node with "${text}"`);
}

/** A range over a text that sits in one text node. */
function rangeOf(text: string, occurrence = 0): Range {
  const node = textNode(text, occurrence);
  const range = document.createRange();
  range.setStart(node, node.data.indexOf(text));
  range.setEnd(node, node.data.indexOf(text) + text.length);
  return range;
}

function anchorOf(range: Range): CommentAnchor {
  const anchor = describeRange(range, buildTextIndex());
  if (!anchor) throw new Error("the range has no anchor");
  return anchor;
}

const resolve = (anchor: CommentAnchor) =>
  resolveAnchor(anchor, buildTextIndex());

describe("buildTextIndex", () => {
  it("collapses whitespace across elements and maps back to raw offsets", () => {
    document.body.innerHTML = "<span>one </span><span>  two</span>";
    const [first, second] = document.querySelectorAll("span");

    const index = buildTextIndex();
    expect(index.text).toBe("one two");

    const anchor = { exact: "two", prefix: "", suffix: "", path: "" };
    const range = resolveAnchor(anchor, index);
    expect(range?.startContainer).toBe(second.firstChild);
    expect(range?.startOffset).toBe(2);
    expect(range?.endOffset).toBe(5);

    const both = resolveAnchor({ ...anchor, exact: "one two" }, index);
    expect(both?.startContainer).toBe(first.firstChild);
    expect(both?.endContainer).toBe(second.firstChild);
  });

  it("maps offsets behind a collapsed gap inside one text node", () => {
    document.body.innerHTML = "<p>\n   one\n   two   three\n</p>";
    expect(buildTextIndex().text).toBe("one two three ");
    expect(resolve(anchorOf(rangeOf("three")))?.toString()).toBe("three");
  });

  it.each([
    ["<p>I came.<br>I saw.<br>I conquered.</p>", "I came. I saw. I conquered."],
    ["<h2>Title</h2><p>First.</p><p>Second.</p>", "Title First. Second."],
    ["<ul><li>one</li><li>two</li></ul>", "one two"],
    [
      "<table><tr><td>Revenue</td><td>100</td><td>200</td></tr></table>",
      "Revenue 100 200",
    ],
    ["<div><b>one</b></div><!-- --><i>two</i>", "one two"],
    ["one<hr>two", "one two"],
    ['one<div contenteditable="">typed</div>two', "one two"],
  ])("puts a space where the reader sees a break: %s", (html, text) => {
    document.body.innerHTML = html;
    expect(buildTextIndex().text).toBe(text);

    // It is not in the page, so the way to a range and back goes around it.
    const range = document.createRange();
    range.selectNodeContents(document.body);
    const anchor = anchorOf(range);
    expect(anchor.exact).toBe(text);
    expect(resolve(anchor)?.toString()).toBe(range.toString());
  });

  it("adds no space inside a word", () => {
    document.body.innerHTML = `
      <p><span style="float: left">O</span>nce</p>
      <p>bo<b>ld</b><wbr>er</p>
      <p><i style="display: inline-block">S</i><i style="display: inline-block">ale</i></p>
      <p>al<br style="display: none"><b hidden><i style="display: block">x</i></b>so</p>
      <p>a<span style="display: contents">ny</span></p>`;
    expect(buildTextIndex().text.trim()).toBe("Once bolder Sale also any");
  });

  it("maps positions beside a space that it added", () => {
    document.body.innerHTML = "<p>one</p><p>two</p><p>three</p>";
    const [one, two, three] = document.querySelectorAll("p");
    const index = buildTextIndex();
    const range = document.createRange();

    // A triple click selects up to the start of the next paragraph.
    range.setStart(two, 0);
    range.setEnd(three, 0);
    expect(describeRange(range, index)).toMatchObject({
      exact: "two",
      prefix: "one ",
      suffix: " three",
    });

    range.setStart(one.firstChild!, 3);
    range.setEnd(two.firstChild!, 2);
    const anchor = anchorOf(range);
    expect(anchor).toMatchObject({
      exact: "tw",
      prefix: "one ",
      suffix: "o three",
    });
    expect(resolve(anchor)?.startContainer).toBe(two.firstChild);
  });

  it("indexes text directly inside a display: contents wrapper", () => {
    document.body.innerHTML = `
      <div style="display: contents">shown
        <div style="display: contents">nested</div>
      </div>
      <div style="display: contents; visibility: hidden">invisible</div>
      <div style="display: none">
        <div style="display: contents">not rendered</div>
      </div>
      <div style="opacity: 0">
        <div style="display: contents">transparent</div>
      </div>
      <div style="visibility: hidden">
        <div style="display: contents; visibility: visible">visible again</div>
      </div>`;
    expect(buildTextIndex().text.trim()).toBe("shown nested visible again");
  });
});

describe("describeRange", () => {
  it("describes the quote with 32 characters around it and its path", () => {
    document.body.innerHTML =
      "<h1>Title</h1><div><p>First.</p><p>0123456789 0123456789 0123456789 " +
      "<em>the quote</em> 9876543210 9876543210 9876543210</p></div>";
    expect(anchorOf(rangeOf("the quote"))).toEqual({
      exact: "the quote",
      prefix: "23456789 0123456789 0123456789 ".padStart(32, "1"),
      suffix: " 9876543210 9876543210 987654321",
      path: "body>div:1>p:2>em:1",
    });
  });

  it("trims the quote and keeps the outer space around it", () => {
    document.body.innerHTML = "<p>before  the quote  after</p>";
    expect(anchorOf(rangeOf("  the quote  "))).toMatchObject({
      exact: "the quote",
      prefix: "before ",
      suffix: " after",
    });
  });

  it("keeps text the reader can't see or typed out of the nearby text", () => {
    const around = (text: string) => `
      <span hidden>${text}</span>
      <span hidden="until-found">${text}</span>
      <span style="display: none"><b>${text}</b></span>
      <span style="visibility: hidden">${text}</span>
      <span style="opacity: 0"><b>${text}</b></span>
      <details>${text}</details>
      <video>${text}</video>
      <progress>${text}</progress>
      <script type="text/plain" style="display: block">${text}</script>
      <style style="display: block">/* ${text} */</style>
      <noscript style="display: block">${text}</noscript>
      <textarea>${text}</textarea>
      <select><option>${text}</option></select>
      <div contenteditable>${text} <i contenteditable="false">${text}</i></div>
      <div contenteditable="plaintext-only">${text}</div>`;
    document.body.innerHTML = `<div>before ${around("SECRET")}
      the quote ${around("SECRET")} after</div>`;

    expect(anchorOf(rangeOf("the quote"))).toMatchObject({
      prefix: "before ",
      suffix: " after",
    });

    // Not even a selection across hidden text quotes it.
    const range = document.createRange();
    range.selectNodeContents(document.body);
    expect(anchorOf(range).exact).toBe("before the quote after");
  });

  it("returns null for a range without indexed text", () => {
    document.body.innerHTML =
      "<p>one</p> <p hidden>unseen</p><textarea>typed</textarea><p>two</p>";
    const panel = document.createElement("div");
    panel.textContent = "our own panel";
    document.documentElement.append(panel);

    const index = buildTextIndex();
    expect(index.text).toBe("one two");
    expect(describeRange(rangeOf("unseen"), index)).toBeNull();
    expect(describeRange(rangeOf("typed"), index)).toBeNull();
    expect(describeRange(rangeOf("our own panel"), index)).toBeNull();
    expect(describeRange(rangeOf(" "), index)).toBeNull();
    panel.remove();
  });

  it("never cuts an emoji in half", () => {
    // 31 characters and half an emoji fit on each side.
    const filler = "x".repeat(31);
    document.body.innerHTML = `<p>😀${filler}<b>quote</b>${filler}😀</p>`;
    expect(anchorOf(rangeOf("quote"))).toMatchObject({
      prefix: filler,
      suffix: filler,
    });

    // One character less, and the whole emoji fits.
    const shorter = "x".repeat(30);
    document.body.innerHTML = `<p>😀${shorter}<b>quote</b>${shorter}😀</p>`;
    expect(anchorOf(rangeOf("quote"))).toMatchObject({
      prefix: `😀${shorter}`,
      suffix: `${shorter}😀`,
    });

    // A range that itself ends inside an emoji.
    document.body.innerHTML = "<p>😀quote😀</p>";
    const range = rangeOf("quote");
    range.setStart(range.startContainer, 1);
    range.setEnd(range.endContainer, 8);
    expect(anchorOf(range)).toMatchObject({
      exact: "quote",
      prefix: "",
      suffix: "",
    });
  });

  it("replaces half an emoji that the page itself left behind", () => {
    const teaser = document.createElement("p");
    teaser.textContent = "A long title " + "😀"[0] + "… the quote";
    document.body.append(teaser);

    const anchor = anchorOf(rangeOf("the quote"));
    expect(anchor.prefix).toBe("A long title \uFFFD… ");
    expect(resolve(anchor)?.toString()).toBe("the quote");
  });

  it("leaves out a path over 512 characters", () => {
    const deep = (levels: number) => {
      document.body.innerHTML =
        "<div>".repeat(levels) + "the quote" + "</div>".repeat(levels);
      return anchorOf(rangeOf("the quote")).path;
    };
    // "body" and 6 characters a level.
    expect(deep(84)).toHaveLength(508);
    expect(deep(85)).toBe("");
  });
});

describe("lastCharacter", () => {
  // A click on a paragraph's last line three times selects up to the next one.
  it("is the last one that is quoted, wherever the range ends", () => {
    document.body.innerHTML =
      "<p>It rains <b>today. </b></p>\n<p>The sun shines.</p>";
    const range = document.createRange();
    range.setStart(textNode("It rains"), 0);
    range.setEnd(textNode("The sun").parentElement!, 0);
    const last = lastCharacter(range, buildTextIndex())!;
    expect(String(last)).toBe(".");
    expect(last.startContainer).toBe(textNode("today"));
  });

  it("is null for a range without indexed text", () => {
    document.body.innerHTML = "<p>a <button hidden>b</button></p>";
    expect(lastCharacter(rangeOf("b"), buildTextIndex())).toBeNull();
  });
});

describe("resolveAnchor", () => {
  it("does not look at half a million places", () => {
    const text = "a".repeat(500_000);
    document.body.innerHTML = `<p>${text}</p>`;
    const index = buildTextIndex();
    const indexOf = vi.spyOn(String.prototype, "indexOf");
    const anchor = { exact: "aaa", prefix: "b", suffix: "b", path: "" };
    expect(String(resolveAnchor(anchor, index))).toBe("aaa");
    expect(indexOf.mock.calls.length).toBeLessThan(10_000);
    indexOf.mockRestore();
  });

  it("finds nothing quickly either, whatever the quote", () => {
    document.body.innerHTML = `<p>${"a".repeat(1_000_000)}</p>`;
    const index = buildTextIndex();
    // V8 took 0.1 s for each of them.
    const exact = `${"a".repeat(20)}b${"a".repeat(279)}`;
    const startedAt = performance.now();
    for (let i = 0; i < 30; i++) {
      const anchor = { exact, prefix: "", suffix: "", path: "" };
      expect(resolveAnchor(anchor, index)).toBeNull();
    }
    expect(performance.now() - startedAt).toBeLessThan(500);
  });

  it("compares also what is far behind in a long quote", () => {
    const start = "It rains. ".repeat(25);
    document.body.innerHTML = `<p>${start}Not today.</p><p>${start}Today.</p>`;
    const exact = `${start}Today.`;
    const anchor = { exact, prefix: "", suffix: "", path: "" };
    expect(String(resolveAnchor(anchor, buildTextIndex()))).toBe(exact);
  });

  it("finds a quote that spans elements", () => {
    document.body.innerHTML =
      "<p>One <b>bold claim</b> here.</p>\n<p>Another one.</p>";
    const range = document.createRange();
    range.setStart(textNode("bold claim"), 5);
    range.setEnd(textNode("Another one."), 7);

    const anchor = anchorOf(range);
    expect(anchor.exact).toBe("claim here. Another");

    const resolved = resolve(anchor);
    expect(resolved?.startContainer).toBe(range.startContainer);
    expect(resolved?.startOffset).toBe(5);
    expect(resolved?.endContainer).toBe(range.endContainer);
    expect(resolved?.endOffset).toBe(7);
  });

  it("tells repeats apart by the text around them, before the path", () => {
    document.body.innerHTML =
      "<p>In spring it rains.</p><p>In autumn it rains.</p><p>Here it rains.</p>";
    const anchors = [0, 1, 2].map((i) => anchorOf(rangeOf("it rains.", i)));

    anchors.forEach((anchor, i) => {
      const path = anchors[(i + 1) % 3].path;
      expect(resolve({ ...anchor, path })?.startContainer).toBe(
        textNode("it rains.", i)
      );
    });

    // Still found by what is left of the context after an edit.
    textNode("In autumn").data = "Late autumn it rains.";
    expect(resolve(anchors[1])?.startContainer).toBe(textNode("Late autumn"));
  });

  it("tells repeats with the same text around them apart by path", () => {
    const row = `<li>${"x".repeat(40)} <b>it rains</b> ${"y".repeat(40)}</li>`;
    document.body.innerHTML = `<ul>${row.repeat(4)}</ul>`;
    const anchors = [0, 1, 2, 3].map((i) => anchorOf(rangeOf("it rains", i)));
    expect(new Set(anchors.map(({ prefix }) => prefix)).size).toBe(1);

    anchors.forEach((anchor, i) => {
      expect(resolve(anchor)?.startContainer).toBe(textNode("it rains", i));
    });

    // Without a usable path, the first one.
    for (const path of ["", "body>ul:1>li:9>b:1", "body>[>:", "html>body:1"]) {
      expect(resolve({ ...anchors[2], path })?.startContainer).toBe(
        textNode("it rains", 0)
      );
    }
  });

  it("returns null once the text is gone or hidden", () => {
    document.body.innerHTML = "<p>It rains.</p><p>The end.</p>";
    const anchor = anchorOf(rangeOf("It rains."));
    const sentence = document.querySelector("p")!;

    sentence.hidden = true;
    expect(resolve(anchor)).toBeNull();
    sentence.hidden = false;
    expect(resolve(anchor)).not.toBeNull();
    sentence.remove();
    expect(resolve(anchor)).toBeNull();
  });
});

describe("setHighlight", () => {
  it("replaces the ranges under one name and clears them", () => {
    document.body.innerHTML = "<p>one</p><p>two</p>";
    const [one, two] = [rangeOf("one"), rangeOf("two")];

    setHighlight("commentarium-quote", [one]);
    setHighlight("commentarium-quote-focus", [one]);
    setHighlight("commentarium-quote", [two]);
    const quote = CSS.highlights.get("commentarium-quote")!;
    const focus = CSS.highlights.get("commentarium-quote-focus")!;
    expect([...quote]).toEqual([two]);
    expect(focus.priority).toBeGreaterThan(quote.priority);

    setHighlight("commentarium-quote", []);
    expect([...CSS.highlights.keys()]).toEqual(["commentarium-quote-focus"]);
  });
});
