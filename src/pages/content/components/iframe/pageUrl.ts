import { WEB_ORIGIN } from "@pages/webOrigin";

// Must cover `specialParams` in the web app's src/common/lib/url/parser.ts:
// a parameter missing here points the panel at a different page's comments.
const KEPT_PARAMS = ["q", "v", "id", "search"];

/**
 * Reduces a tab URL to what the web app needs to identify the page, so tokens
 * in other params, the hash, or credentials never leave the browser.
 * Returns "" when there is no usable URL, rather than passing it on untrimmed.
 */
export function toPageUrl(url: string | undefined): string {
  let parsed: URL;
  try {
    parsed = new URL(url ?? "");
  } catch {
    return "";
  }

  const kept = new URLSearchParams();
  for (const param of KEPT_PARAMS) {
    // First value only, like the web app.
    const value = parsed.searchParams.get(param);
    if (value !== null) kept.set(param, value);
  }

  const query = kept.toString();
  return parsed.origin + parsed.pathname + (query && `?${query}`);
}

/**
 * The web app's address for an iframe. anchors=1 says that this version has the
 * bridge (../panel/bridge.ts), controls=right where the panel's buttons lie over
 * the web app's bar, and compose=1 that there is only room for the comment form.
 */
export function frameAddress(
  pageUrl: string,
  { compose = false } = {}
): string {
  return (
    WEB_ORIGIN +
    "/comments?url=" +
    encodeURIComponent(pageUrl) +
    "&surface=extension&anchors=1" +
    (compose ? "&compose=1" : "&controls=right")
  );
}
