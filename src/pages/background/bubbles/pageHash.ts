/**
 * What the downloaded page list holds instead of page addresses: the first 8
 * bytes of the page ID's SHA-256, in lowercase hex. Must match `pageHash` in
 * the web app's src/backend/lib/bubbles/pageHash.ts. Both repos test against
 * the same page-hash.vectors.json; keep the two files identical.
 */
export async function pageHash(pageId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(pageId)
  );
  return Array.from(new Uint8Array(digest, 0, 8), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
