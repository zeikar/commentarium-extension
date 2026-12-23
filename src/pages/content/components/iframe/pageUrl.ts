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
