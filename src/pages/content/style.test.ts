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

it("keeps the close button off the menu button on a page that widens buttons", () => {
  document.head.innerHTML = `<style>${css}</style>
    <style>button { min-width: 96px; min-height: 48px }</style>`;
  document.body.innerHTML = '<button class="commentarium-close-button">';
  const { minWidth, minHeight } = getComputedStyle(
    document.querySelector("button")!
  );
  expect([minWidth, minHeight]).toEqual(["0px", "0px"]);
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
  const css = compile(`${FOLDER}components/bubbles/`, "bubbles.scss");
  const [, host] = /:host \{([^}]*)\}/.exec(css)!;
  // Among important rules those of :host win over the page's.
  expect(host).toContain("all: initial !important");
  expect(host).not.toMatch(/[^t];/);
});
