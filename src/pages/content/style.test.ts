import { readFileSync } from "node:fs";
import { compileString } from "sass";
import { expect, it } from "vitest";

// Vitest leaves style sheets out, so this one is compiled here. The shared
// theme has an alias in its path that only Vite knows.
const source = readFileSync("src/pages/content/style.scss", "utf8");
const { css } = compileString(source.replace(/^@import .*$/m, ""));

it("keeps the close button off the menu button on a page that widens buttons", () => {
  document.head.innerHTML = `<style>${css}</style>
    <style>button { min-width: 96px; min-height: 48px }</style>`;
  document.body.innerHTML = '<button class="commentarium-close-button">';
  const { minWidth, minHeight } = getComputedStyle(
    document.querySelector("button")!
  );
  expect([minWidth, minHeight]).toEqual(["0px", "0px"]);
});
