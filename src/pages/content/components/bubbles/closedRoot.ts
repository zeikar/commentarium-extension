/** Attaches a shadow root that the page's styles and scripts don't reach into. */
export function attachClosedRoot(host: Element, styles: string): ShadowRoot {
  // Constructed, because a <style> element would fall under the page's CSP.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  const root = host.attachShadow({ mode: "closed" });
  root.adoptedStyleSheets = [sheet];
  return root;
}
