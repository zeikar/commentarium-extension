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

  private left = 0; // of the page's content, from the corner of <html>
  private scale = 1; // of the element, in the window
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
      // Not in the style sheet. The page can take that away, by moving the root
      // into another document and back, and could then measure who is in here.
      Object.assign(this.content.style, {
        position: "absolute",
        overflow: "clip",
      });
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
    const { element, origin, view } = this;
    const { x: left, y: top } = origin;
    if (!element) {
      // A page that is wider than the window mostly is so by mistake.
      const { clientWidth, scrollHeight } = document.documentElement;
      return {
        left,
        top,
        right: left + clientWidth,
        bottom: top + scrollHeight,
      };
    }
    const width = element.scrollWidth * this.scale;
    const bottom = top + element.scrollHeight * this.scale;
    // The other way around, what does not fit is on the left.
    const right = left + view.right - view.left;
    return isRightToLeft(element)
      ? { left: right - width, top, right, bottom }
      : { left, top, right: left + width, bottom };
  }

  /** Lays it over its element again. Its parent has to be done first. */
  sync(): void {
    const { element, parent } = this;
    if (element && parent) this.layOver(element, parent);
    else this.layOverPage();
  }

  /** As high as the page is without it. Any higher and the page would grow. */
  fitPage(): void {
    const { style } = this.content;
    style.height = "0";
    style.height = `${document.documentElement.scrollHeight}px`;
  }

  private layOverPage(): void {
    const { content } = this;
    const { clientWidth } = document.documentElement;
    // Its place is relative to <html>, which some sites put in the middle.
    const off = content.getBoundingClientRect().left + window.scrollX;
    if (Math.abs(off) > 0.5) {
      this.left -= off;
      setSize(content, { left: this.left });
    }
    setSize(content, { width: clientWidth });
    const { left, top } = content.getBoundingClientRect();
    this.origin = { x: left, y: top };
    this.view = {
      left: 0,
      top: 0,
      right: clientWidth,
      bottom: window.innerHeight,
    };
  }

  private layOver(element: Element, parent: ScrollFrame): void {
    const rect = element.getBoundingClientRect();
    const scale = (this.scale = scaleOf(element, rect));
    const left = rect.left + element.clientLeft * scale;
    const top = rect.top + element.clientTop * scale;
    const width = element.clientWidth * scale;
    const height = element.clientHeight * scale;
    const from = this.isFixed ? { x: 0, y: 0 } : parent.origin;
    const at = { left: left - from.x, top: top - from.y, width, height };
    setSize(this.box, at);
    this.view = { left, top, right: left + width, bottom: top + height };
    this.origin = {
      x: left - element.scrollLeft * scale,
      y: top - element.scrollTop * scale,
    };
    this.followScroll(element);
  }

  remove(): void {
    (this.element ? this.box : this.content).remove();
  }

  private followScroll(element: Element): void {
    const { scale } = this;
    if (!("ScrollTimeline" in window)) {
      // Chrome 114. One frame late, after every scroll event.
      const [x, y] = [element.scrollLeft * scale, element.scrollTop * scale];
      this.content.style.translate = `${-x}px ${-y}px`;
      return;
    }
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = element;
    const further = (scrollWidth - clientWidth) * scale;
    const ranges = [
      { axis: "x", to: isRightToLeft(element) ? further : -further },
      { axis: "y", to: (clientHeight - scrollHeight) * scale },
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
          ? { transform: ["none", `translateX(${to}px)`] }
          : { translate: ["none", `0 ${to}px`] },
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
  around(start: Element | null): ScrollFrame {
    for (
      let element = start;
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

  /** After the page has changed. */
  fit(): void {
    this.of(null).fitPage();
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

function isRightToLeft(element: Element): boolean {
  return getComputedStyle(element).direction === "rtl";
}

/** How large its pixels are in the window: the page may be zoomed or scaled. */
function scaleOf(element: Element, { width }: DOMRect): number {
  const scale = width / (element as HTMLElement).offsetWidth;
  // Not for what comes from rounding, and SVG has no such width.
  const isScaled = Number.isFinite(scale) && Math.abs(scale - 1) > 0.01;
  return isScaled ? scale : 1;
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
