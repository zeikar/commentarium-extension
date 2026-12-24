import font from "./voice.woff2?inline";

/**
 * Loads the font of the bubbles: Grandstander, cut down to Latin letters. Its
 * license is public/voice-font-license.txt, so that it ships with the font.
 *
 * Bytes from the bundle and not an address, which would be a request, and one
 * that the page's CSP may forbid. Even fetching a data: URL falls under it.
 */
export async function loadVoice(): Promise<void> {
  const bytes = Uint8Array.from(atob(font.split(",")[1]), (c) =>
    c.charCodeAt(0)
  );
  // The name is in bubbles.scss as well.
  const face = new FontFace("Commentarium Voice", bytes, {
    weight: "500 800",
  });
  document.fonts.add(await face.load());
}
