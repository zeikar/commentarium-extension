import { useEffect, useState } from "react";
import font from "../../../../../public/voice.woff2?inline";

/**
 * Loads the font of the bubbles: Grandstander, cut down to Latin letters. It
 * is in public/ with its license, for the welcome page needs it as a file.
 *
 * Bytes from the bundle and not an address, which would be a request, and one
 * that the page's CSP may forbid. Even fetching a data: URL falls under it.
 */
async function loadVoice(): Promise<void> {
  const bytes = Uint8Array.from(atob(font.split(",")[1]), (c) =>
    c.charCodeAt(0)
  );
  // The name is in bubbles.scss as well.
  const face = new FontFace("Commentarium Voice", bytes, {
    weight: "500 800",
  });
  document.fonts.add(await face.load());
}

// At once, for the page can tell. With the first comment it would know that its
// visitor wrote it (layer.tsx). They speak in another font if it can't be loaded.
const voice = loadVoice().catch((e) => {
  if (__DEV__) console.log("[bubbles] no font", e);
});

/** Whether the words can be laid out now. */
export function useVoice(): boolean {
  const [isLoaded, setIsLoaded] = useState(false);
  useEffect(() => {
    let isMounted = true;
    void voice.then(() => {
      if (isMounted) setIsLoaded(true);
    });
    return () => {
      isMounted = false;
    };
  }, []);
  return isLoaded;
}
