import styles from "./bubbles.scss?inline";
import { attachClosedRoot } from "./closedRoot";

// On <html> for the same reason as the panel's root (../panel/index.tsx).
const host = document.createElement("div");
host.id = "commentarium-bubbles-root";
document.documentElement.append(host);

/**
 * Where everything shown on the page itself is rendered. This module runs once
 * per content script, so there is one.
 */
export const shadowRoot = attachClosedRoot(host, styles);
