import type { Box, Point } from "./bubbleShape";
import { clips, scrolls, staysPut } from "./survey";

/**
 * A part of the page that moves by itself: the page, an element that scrolls,
 * or one that stays put while the page scrolls. What is in its `content` moves
 * with it without any script, so it never trails behind. The boxes for that
 * are in the shadow root and only lie over the page's elements.
 */
export class ScrollFrame {
  readonly content = document.createElement("div");
  origin: Point = { x: 0, y: 0 }; // of the content, in the window
  view: Box = { left: 0, top: 0, right: 0, bottom: 0 }; // what shows of it

  private readonly box = document.createElement("div");
  private readonly isFixed: boolean;
  private readonly scrollers: { axis: "x" | "y"; to: number }[] = [];

  constructor(
    readonly element: Element | null, // null for the page
    private readonly parent: ScrollFrame | null,
    root: ParentNode
  ) {
    this.content.className = "content";
    if (!element || !parent) {
      this.content.classList.add("page");
      this.isFixed = false;
      root.append(this.content);
      return;
    }
    this.isFixed = getComputedStyle(element).position === "fixed";
    this.box.className = "scroll-frame";
    if (this.isFixed) this.box.style.position = "fixed";
    this.box.append(this.content);
    parent.content.append(this.box);
  }

  /** Where creatures may be, in the window's coordinates. */
  get bounds(): Box {
    const { x: left, y: top } = this.origin;
    const element = this.element ?? document.documentElement;
    // A page that is wider than the window mostly is so by mistake.
    const width = this.element ? element.scrollWidth : element.clientWidth;
    const bottom = top + element.scrollHeight;
    return { left, top, right: left + width, bottom };
  }

  /** Lays it over its element again. Its parent has to be done first. */
  sync(): void {
    const { element, parent, content, box } = this;
    if (!element || !parent) {
      const { clientWidth } = document.documentElement;
      setSize(content, { width: clientWidth });
      const { left, top } = content.getBoundingClientRect();
      this.origin = { x: left, y: top };
      this.view = {
        left: 0,
        top: 0,
        right: clientWidth,
        bottom: window.innerHeight,
      };
      return;
    }
    const rect = element.getBoundingClientRect();
    const left = rect.left + element.clientLeft;
    const top = rect.top + element.clientTop;
    const { clientWidth: width, clientHeight: height } = element;
    const from = this.isFixed ? { x: 0, y: 0 } : parent.origin;
    setSize(box, { left: left - from.x, top: top - from.y, width, height });
    this.view = { left, top, right: left + width, bottom: top + height };
    this.origin = {
      x: left - element.scrollLeft,
      y: top - element.scrollTop,
    };
    this.followScroll(element);
  }

  remove(): void {
    (this.element ? this.box : this.content).remove();
  }

  private followScroll(element: Element): void {
    if (!("ScrollTimeline" in window)) {
      // Chrome 114. One frame late, after every scroll event.
      const { scrollLeft, scrollTop } = element;
      this.content.style.translate = `${-scrollLeft}px ${-scrollTop}px`;
      return;
    }
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = element;
    const ranges = [
      { axis: "x", to: scrollWidth - clientWidth },
      { axis: "y", to: scrollHeight - clientHeight },
    ] as const;
    if (ranges.every(({ to }, i) => to === this.scrollers[i]?.to)) return;
    for (const animation of this.content.getAnimations()) animation.cancel();
    this.scrollers.splice(0, 2, ...ranges);
    for (const { axis, to } of ranges) {
      if (to === 0) continue;
      // Two properties, for two animations of one can't both run outside of
      // the page's thread.
      this.content.animate(
        axis === "x"
          ? { transform: ["none", `translateX(${-to}px)`] }
          : { translate: ["none", `0 ${-to}px`] },
        {
          fill: "both",
          timeline: new ScrollTimeline({ source: element, axis }),
        }
      );
    }
  }
}

/** Keeps one frame per element. */
export class ScrollFrames {
  private readonly frames = new Map<Element | null, ScrollFrame>();

  constructor(private readonly root: ParentNode) {
    this.of(null);
  }

  /** The frame that the content of this element moves with. */
  around(start: Element): ScrollFrame {
    for (
      let element: Element | null = start;
      element && element !== document.documentElement;
      element = element.parentElement
    ) {
      if (isPageScroller(element)) break;
      const style = getComputedStyle(element);
      if (staysPut(style) || (clips(style) && scrolls(element, style))) {
        return this.of(element);
      }
    }
    return this.of(null);
  }

  /** From the outside in. */
  sync(): void {
    for (const frame of this.frames.values()) frame.sync();
  }

  /** Drops those that no longer have a creature in them. */
  keepOnly(used: Set<ScrollFrame>): void {
    for (const [element, frame] of this.frames) {
      if (!element || used.has(frame)) continue;
      const isParent = [...used].some(({ content }) =>
        frame.content.contains(content)
      );
      if (isParent) continue;
      frame.remove();
      this.frames.delete(element);
    }
  }

  remove(): void {
    this.frames.get(null)?.remove();
  }

  private of(element: Element | null): ScrollFrame {
    const known = this.frames.get(element);
    if (known) return known;
    // What is fixed is so in the window, wherever it is in the page.
    const isFixed = element && getComputedStyle(element).position === "fixed";
    const parent = !element
      ? null
      : isFixed || !element.parentElement
      ? this.of(null)
      : this.around(element.parentElement);
    const frame = new ScrollFrame(element, parent, this.root);
    this.frames.set(element, frame);
    frame.sync();
    return frame;
  }
}

/** Whether the overflow of <body> is that of the window, as on most pages. */
function isPageScroller(element: Element): boolean {
  if (element !== document.body) return false;
  const { overflowX, overflowY } = getComputedStyle(document.documentElement);
  return overflowX === "visible" && overflowY === "visible";
}

function setSize(
  { style }: HTMLElement,
  size: { left?: number; top?: number; width?: number; height?: number }
): void {
  for (const [property, value] of Object.entries(size)) {
    const px = `${value}px`;
    if (style.getPropertyValue(property) !== px) {
      style.setProperty(property, px);
    }
  }
}
