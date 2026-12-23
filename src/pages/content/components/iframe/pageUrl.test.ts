import { describe, expect, it } from "vitest";
import { toPageUrl } from "./pageUrl";

// Verbatim logic of `parseUrl` in the commentarium web app
// (src/common/lib/url/parser.ts), which turns a URL into the ID comments and
// ratings are stored under. Copied because CI only checks out this repo.
const specialParams = ["q", "v", "id", "search"];
function parseUrl(url: string): string {
  const parsedUrl = new URL(url.trim());
  const path = encodeURIComponent(
    decodeURIComponent(parsedUrl.pathname.replace(/\/$/, ""))
  );
  const includedParams: string[] = [];
  specialParams.forEach((param) => {
    const value = parsedUrl.searchParams.get(param.toLowerCase());
    if (value !== null) includedParams.push(`${param}=${value}`);
  });
  let finalUrl = parsedUrl.hostname.replace(/^www\./, "") + path;
  if (includedParams.length > 0) finalUrl += "?" + includedParams.join("&");
  return finalUrl;
}

describe("toPageUrl", () => {
  it.each([
    [
      "other params",
      "https://example.com/a?token=s3cret&utm_source=x",
      "https://example.com/a",
    ],
    [
      "the hash",
      "https://example.com/a#access_token=s3cret",
      "https://example.com/a",
    ],
    ["credentials", "https://user:pass@example.com/a", "https://example.com/a"],
    [
      "all but the kept params",
      "https://example.com/a?token=s3cret&v=1&x=2#t",
      "https://example.com/a?v=1",
    ],
    [
      "later repeats of a kept param",
      "https://example.com/a?id=1&id=s3cret",
      "https://example.com/a?id=1",
    ],
  ])("drops %s", (_, url, expected) => {
    expect(toPageUrl(url)).toBe(expected);
  });

  it("keeps the port", () => {
    expect(toPageUrl("http://localhost:3000/a?x=1")).toBe(
      "http://localhost:3000/a"
    );
  });

  it.each([undefined, "", "not a url"])(
    "returns an empty string for %j",
    (url) => {
      expect(toPageUrl(url)).toBe("");
    }
  );

  it.each([
    "https://example.com",
    "https://www.example.com/path/?irrelevant=1#section",
    "https://user:pass@example.com/path?q=a",
    "https://example.com/watch?t=10&v=abc&list=x&id=7",
    // repeated params
    "https://example.com/?q=first&q=second",
    "https://example.com/?q=&q=second",
    // empty values
    "https://example.com/?q=",
    "https://example.com/?q",
    "https://example.com/?id=&token=x&search",
    // encoded characters
    "https://example.com/?q=a%26v%3D1%23b",
    "https://example.com/?q=a+b%20c%2Bd",
    "https://example.com/?q=100%25",
    "https://example.com/?q=%ED%85%8C%EC%8A%A4%ED%8A%B8",
    "https://example.com/?q=테스트&x=1",
    "https://example.com/?q=%E0%A4&x=1", // malformed UTF-8
    "https://example.com/?%71=encoded-key",
    "https://example.com/?Q=upper&V=1",
    "https://ko.wikipedia.org/wiki/%ED%85%8C%EC%8A%A4%ED%8A%B8?x=1",
    "https://example.com/a%2Fb%3Fq=1/c?q=2",
    "https://example.com/a//b//?x=1",
    "https://example.com:8080/a?id=1",
    "https://한국.kr/a?x=1",
  ])("resolves to the same page as the full URL: %s", (url) => {
    expect(parseUrl(toPageUrl(url))).toBe(parseUrl(url));
  });
});
