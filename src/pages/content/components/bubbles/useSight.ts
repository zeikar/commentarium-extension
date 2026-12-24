import { type RefObject, useEffect, useRef } from "react";

const SEEN_MS = 500; // or the page could slip it under a click

const SMALLEST = 0.7; // share of its size. Some pages have a zoom of 0.8

/**
 * Whether the reader has been able to see all of an element, in one place.
 * Chrome only says so when nothing lies on it or makes it transparent. The
 * element must not have an animation of its own, or that counts as moving.
 */
export function useSight(element: RefObject<HTMLElement>): () => boolean {
  const sight = useRef({ isVisible: false, place: "", since: 0 });
  const look = () => {
    const now = performance.now();
    const { offsetWidth } = element.current!;
    const { left, top, right, bottom } =
      element.current!.getBoundingClientRect();
    const place = `${[left, top, right, bottom]}`;
    const { current } = sight;
    // A page can zoom it down to a speck, or take our styles away by moving us
    // to another document and back.
    const root = element.current!.getRootNode() as ShadowRoot;
    const isItself =
      right - left >= offsetWidth * SMALLEST &&
      root.adoptedStyleSheets.length > 0;
    if (!current.isVisible || !isItself || current.place !== place) {
      Object.assign(current, { place, since: now });
    }
    return now - current.since > SEEN_MS;
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        sight.current.isVisible = entries[entries.length - 1].isVisible;
      },
      // Not 1: where a side of it is between two pixels it never gets there.
      { trackVisibility: true, delay: 100, threshold: 0.99 }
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
