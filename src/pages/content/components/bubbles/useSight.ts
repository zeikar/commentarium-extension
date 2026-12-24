import { type RefObject, useEffect, useRef } from "react";

const SEEN_MS = 500; // or the page could slip it under a click

/**
 * Whether the reader has been able to see all of an element, in one place.
 * Chrome only says so when nothing lies on it or makes it transparent.
 */
export function useSight(element: RefObject<Element>): () => boolean {
  const sight = useRef({ isVisible: false, place: "", since: 0 });
  const look = () => {
    const now = performance.now();
    const { left, top, right, bottom } =
      element.current!.getBoundingClientRect();
    const place = `${[left, top, right, bottom]}`;
    const { current } = sight;
    if (!current.isVisible || current.place !== place) {
      Object.assign(current, { place, since: now });
    }
    return now - current.since > SEEN_MS;
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        sight.current.isVisible = entries[entries.length - 1].isVisible;
      },
      { trackVisibility: true, delay: 100, threshold: 1 }
    );
    observer.observe(element.current!);
    // Nothing tells when the page moves it.
    let frame = requestAnimationFrame(function lookAgain() {
      look();
      frame = requestAnimationFrame(lookAgain);
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return look;
}
