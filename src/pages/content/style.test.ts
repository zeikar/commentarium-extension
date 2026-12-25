import { readFileSync } from "node:fs";
import { compileString } from "sass";
import { expect, it } from "vitest";

const FOLDER = "src/pages/content/";

// Vitest leaves style sheets out, so they are compiled here, where Sass can't
// load others. The shared theme has an alias in its path that only Vite knows.
function compile(folder: string, file: string): string {
  const source = readFileSync(folder + file, "utf8").replace(
    /^@import "(.*)";$/gm,
    (_, path) =>
      path.startsWith("@") ? "" : readFileSync(folder + path, "utf8")
  );
  return compileString(source).css;
}
const css = compile(FOLDER, "style.scss");
const bubbles = compile(`${FOLDER}components/bubbles/`, "bubbles.scss");

it("keeps the close button off the menu button on a page that widens buttons", () => {
  document.head.innerHTML = `<style>${css}</style>
    <style>button { min-width: 96px; min-height: 48px }</style>`;
  document.body.innerHTML = '<button class="commentarium-close-button">';
  const { minWidth, minHeight } = getComputedStyle(
    document.querySelector("button")!
  );
  expect([minWidth, minHeight]).toEqual(["0px", "0px"]);
});

it("keeps the close icon visible on a page that restyles every icon", () => {
  document.head.innerHTML = `<style>${css}</style>
    <style>svg { display: none; stroke: none } path { stroke-width: 0 }</style>`;
  document.body.innerHTML =
    '<div class="commentarium-view"><button class="commentarium-close-button">' +
    "<svg><path></path></svg></button></div>";
  const icon = getComputedStyle(document.querySelector("svg")!);
  const line = getComputedStyle(document.querySelector("path")!);
  expect(icon.display).toBe("block");
  expect(icon.getPropertyValue("stroke")).toBe("rgb(20, 18, 16)");
  expect(line.getPropertyValue("stroke-width")).toBe("2");
});

it("leaves the marks out when the page is printed", () => {
  document.head.innerHTML = `<style>${css}</style>`;
  const rules = [...document.styleSheets[0].cssRules];
  const isMark = ({ cssText }: CSSRule) => cssText.includes("::highlight");
  const marks = rules.filter(isMark) as CSSMediaRule[];
  expect(marks.map(({ media }) => media?.mediaText)).toEqual(["screen"]);
});

it("has nothing but colors in the marks, or every frame would be slow", () => {
  const marks = [...css.matchAll(/::highlight\([^{]*\{([^}]*)\}/g)];
  const properties = marks.flatMap(([, body]) =>
    [...body.matchAll(/([\w-]+):/g)].map(([, property]) => property)
  );
  expect(new Set(properties)).toEqual(new Set(["background-color", "color"]));
});

it("lets no page hide the bubbles' root or give it a size", () => {
  const [, host] = /:host \{([^}]*)\}/.exec(bubbles)!;
  // Among important rules those of :host win over the page's.
  expect(host).toContain("all: initial !important");
  expect(host).not.toMatch(/[^t];/);
});

it("lets only the words of the bubble in use be selected and copied", () => {
  document.head.innerHTML = `<style>${bubbles}</style>`;
  const bubble =
    '<div class="bubble"><p class="text" tabindex="-1">Hm <b>YES</b></p>' +
    '<button class="open-panel">Open in panel</button></div>';
  document.body.innerHTML =
    '<button class="creature"><i>z</i></button>' + bubble + bubble;
  document.querySelector<HTMLElement>(".text")!.focus();
  const canBeSelected = [...document.body.querySelectorAll("*")].filter(
    (e) => getComputedStyle(e).getPropertyValue("user-select") !== "none"
  );
  const text = document.querySelector(".text")!;
  expect(canBeSelected).toEqual([text, text.querySelector("b")]);
});

it("opens every bubble as a speck, or the page's loading time would be ours", () => {
  // Chrome counts words by the size at which it first draws them, but not yet
  // while their opacity is 0.
  const [, first] = /@keyframes pop-up \{\s*from \{([^}]*)\}/.exec(bubbles)!;
  expect(first).toContain("scale(0.01)");
  expect(first).toContain("opacity: 0.01");
  const [, reduced] = bubbles.split("(prefers-reduced-motion: reduce)");
  expect(reduced).toMatch(/\.bubble[^{]*\{\s*animation: pop-up 1ms !important/);
  expect(bubbles).not.toMatch(/\.bubble\.settled[^}]*animation: none/);
});
