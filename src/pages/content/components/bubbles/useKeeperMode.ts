import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { setIntroduced } from "./settings";

const GREETS_AFTER_MS = 700; // when the others have made their entrance
const GREETING_MS = 9000;
const OPENS_AFTER_MS = 90; // or it speaks to every pointer that passes by
const CLOSES_AFTER_MS = 320; // for the way from the creature to its bubble
const SCROLLED_AWAY = 60; // px

/** What the keeper says: nothing, who they are, or that and what it can do. */
export type Mode = "silent" | "intro" | "controls";

/**
 * It introduces itself once, on the first page where there is room for that.
 * After that it only speaks to whoever turns to it.
 */
export function useKeeperMode(
  element: RefObject<HTMLElement>,
  introduced: boolean
) {
  const [mode, setMode] = useState<Mode>("silent");
  const isPinned = useRef(false); // by a click. The pointer may go away
  const timer = useRef<number>();

  const change = useCallback((next: Mode, afterMs = 0) => {
    window.clearTimeout(timer.current);
    if (afterMs > 0) {
      timer.current = window.setTimeout(() => change(next), afterMs);
      return;
    }
    if (next === "silent") isPinned.current = false;
    setMode(next);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onPlaced = useIntroduction(mode, introduced, change);
  useSilenceOnScroll(mode, element, change);

  /** Whether it speaks after that. */
  const toggle = (): boolean => {
    const speaks = !(mode === "controls" && isPinned.current);
    isPinned.current = speaks;
    change(speaks ? "controls" : "silent");
    return speaks;
  };

  const handlers = {
    onPointerEnter: ({ pointerType }: PointerEvent) => {
      if (pointerType === "touch") return; // a click follows
      change("controls", mode === "silent" ? OPENS_AFTER_MS : 0);
    },
    onPointerLeave: () => {
      if (isPinned.current) return;
      change("silent", CLOSES_AFTER_MS);
    },
    onFocus: ({ target }: FocusEvent) => {
      if (target.matches(":focus-visible")) change("controls");
    },
    onBlur: ({ relatedTarget }: FocusEvent) => {
      const { current } = element;
      if (current!.contains(relatedTarget) || current!.matches(":hover"))
        return;
      change("silent");
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Escape" || mode === "silent") return;
      event.preventDefault();
      // First, for it speaks when it gets the focus.
      const creature = element.current!.querySelector<HTMLElement>(".creature");
      creature!.focus({ preventScroll: true });
      change("silent");
    },
  };
  return { mode, toggle, onPlaced, handlers };
}

type Change = (next: Mode, afterMs?: number) => void;

/** Returns what to call when its bubble has or has not found a place. */
function useIntroduction(mode: Mode, introduced: boolean, change: Change) {
  // Whether it has said who they are. False when there was no room for that.
  const [told, setTold] = useState<boolean>();

  useEffect(() => {
    if (!told || introduced) return;
    setIntroduced().catch((e) => {
      if (__DEV__) console.log("[settings] write failed", e);
    });
  }, [told, introduced]);

  useEffect(() => {
    if (mode === "intro") change("silent", GREETING_MS);
  }, [mode, change]);

  useEffect(() => {
    if (mode !== "silent" || introduced || told) return;
    let timer: number;
    const greet = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => change("intro"), GREETS_AFTER_MS);
    };
    // There is no more room than before until something moves.
    if (told === undefined) greet();
    document.addEventListener("scroll", greet, { passive: true });
    window.addEventListener("resize", greet);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("scroll", greet);
      window.removeEventListener("resize", greet);
    };
  }, [mode, introduced, told, change]);

  return useCallback(
    (hasRoom: boolean) => {
      setTold((before) => before || hasRoom);
      if (!hasRoom) change("silent");
    },
    [change]
  );
}

/** The reader has moved on. */
function useSilenceOnScroll(
  mode: Mode,
  element: RefObject<HTMLElement>,
  change: Change
): void {
  useEffect(() => {
    if (mode === "silent") return;
    const from = window.scrollY;
    const onScroll = () => {
      // Not from under someone who is there with the keyboard.
      if (element.current!.querySelector(":focus-visible")) return;
      if (Math.abs(window.scrollY - from) > SCROLLED_AWAY) change("silent");
    };
    document.addEventListener("scroll", onScroll, { passive: true });
    return () => document.removeEventListener("scroll", onScroll);
  }, [mode, element, change]);
}
