import { type RefObject, useCallback, useEffect, useRef } from "react";

const SEEN_MS = 300; // or the page could slip it under a click

/**
 * Whether the reader has been able to see an element. Chrome only says so when
 * nothing lies on it or makes it transparent.
 */
export function useSight(element: RefObject<Element>): () => boolean {
  const since = useRef<number>();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        since.current = entries[entries.length - 1].isVisible
          ? since.current ?? performance.now()
          : undefined;
      },
      { trackVisibility: true, delay: 100, threshold: 1 }
    );
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [element]);
  return useCallback(
    () => performance.now() - (since.current ?? Infinity) > SEEN_MS,
    []
  );
}
