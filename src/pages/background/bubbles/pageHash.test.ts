import { describe, expect, it } from "vitest";
import { toPageUrl } from "@pages/content/components/iframe/pageUrl";
import { pageHash } from "./pageHash";
import { pageId } from "./pageId";
import vectors from "./page-hash.vectors.json";

describe("page-hash.vectors.json", () => {
  // Through toPageUrl, because only the trimmed URL is ever sent: it has to
  // name the same page as the full one.
  it.each(vectors)("matches pageId and pageHash for $url", async (row) => {
    if (row.pageId === null) {
      expect(() => pageId(toPageUrl(row.url))).toThrow();
      return;
    }
    expect(pageId(toPageUrl(row.url))).toBe(row.pageId);
    expect(await pageHash(row.pageId)).toBe(row.hash);
  });
});
