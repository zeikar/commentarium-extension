const SPECIAL_PARAMS = ["q", "v", "id", "search"];

/**
 * Port of `parseUrl` in the web app's src/common/lib/url/parser.ts, which
 * turns a URL into the ID a page's comments are stored under. A difference
 * looks up the wrong page, or none; page-hash.vectors.json checks for one.
 * Throws on an invalid URL, like the original.
 */
export function pageId(url: string): string {
  const parsed = new URL(url.trim());

  const path = encodeURIComponent(
    decodeURIComponent(parsed.pathname.replace(/\/$/, ""))
  );

  const params: string[] = [];
  for (const param of SPECIAL_PARAMS) {
    const value = parsed.searchParams.get(param);
    if (value !== null) {
      params.push(`${param}=${value.replaceAll("/", "%2F")}`);
    }
  }

  const host = parsed.hostname.replace(/^www\./, "");
  return host + path + (params.length > 0 ? `?${params.join("&")}` : "");
}
