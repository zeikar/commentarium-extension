import styles from "./bubbles.scss?inline";

// On <html> for the same reason as the panel's root (../panel/index.tsx).
const host = document.createElement("div");
host.id = "commentarium-bubbles-root";
document.documentElement.append(host);

// Constructed, because a <style> element would fall under the page's CSP.
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);

/**
 * Where everything shown on the page itself is rendered. The page's styles and
 * scripts don't reach into it. This module runs once per content script, so
 * there is one.
 */
export const shadowRoot = host.attachShadow({ mode: "closed" });
shadowRoot.adoptedStyleSheets = [sheet];
