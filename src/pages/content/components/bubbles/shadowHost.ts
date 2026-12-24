import styles from "./bubbles.scss?inline";
import { attachClosedRoot } from "./closedRoot";

// On <html> for the same reason as the panel's root (../panel/index.tsx).
export const host = document.createElement("div");
host.id = "commentarium-bubbles-root";
document.documentElement.append(host);

/**
 * Where everything shown on the page itself is rendered. This module runs once
 * per content script, so there is one.
 */
export const shadowRoot = attachClosedRoot(host, styles);

// Where the page's scripts can't reach it, unlike a style of the host.
const zoomSheet = new CSSStyleSheet();
shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, zoomSheet];
let undone = 1;

/**
 * What is in there is measured in the window. A zoom of <html> would be put on
 * top of that.
 */
export function undoZoom(): void {
  const { zoom } = getComputedStyle(document.documentElement);
  const factor = 1 / (Number(zoom) || 1);
  if (factor === undone) return;
  undone = factor;
  zoomSheet.replaceSync(`:host { zoom: ${factor} !important }`);
}

undoZoom();
