import { useCallback, useEffect, useState } from "react";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import { buildTextIndex, describeRange, FIELDS, lastCharacter } from "./anchor";

const SETTLED_MS = 250; // since the last change, or since the button was let go
const SHORTEST = 3; // characters

/** The extension's own elements in the page. */
export const OWN_ROOTS =
  "#commentarium-content-view-root, #commentarium-bubbles-root";

/** A sentence on the page that the reader has selected. */
export interface SelectedQuote {
  anchor: CommentAnchor;
  end: Range; // its last character
}

/**
 * What the reader has selected, once they are done with it, and how to forget
 * it. Null when it can't be quoted, or as soon as they do something else.
 */
export function useSelectedQuote(
  maxLength: number // 0 for no quote at all
): [SelectedQuote | null, () => void] {
  const [quote, setQuote] = useState<SelectedQuote | null>(null);
  const forget = useCallback(() => setQuote(null), []);

  useEffect(() => {
    if (maxLength === 0) return;
    let timer: number | undefined;
    let isPressed = false; // and the selection may not be all of it yet
    let isChanged = false; // since it was looked at

    const look = () => {
      isChanged = false;
      setQuote(quoteSelection(maxLength));
    };
    const wait = () => {
      window.clearTimeout(timer);
      if (isChanged && !isPressed) timer = window.setTimeout(look, SETTLED_MS);
    };
    const onSelectionChange = () => {
      isChanged = true;
      forget();
      wait();
    };
    const onPointer = ({ type }: Event) => {
      isPressed = type === "pointerdown";
      wait();
    };
    const onScroll = ({ target }: Event) => {
      const { focusNode = null } = document.getSelection() ?? {};
      if (!(target as Node).contains(focusNode)) return;
      forget();
      wait();
    };
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key !== "Escape") return;
      isChanged = false;
      forget();
      wait();
    };

    // Before the page can keep any of it to itself.
    const early = { capture: true, passive: true };
    const pointerEvents = ["pointerdown", "pointerup", "pointercancel"];
    document.addEventListener("selectionchange", onSelectionChange);
    for (const type of pointerEvents) {
      document.addEventListener(type, onPointer, early);
    }
    document.addEventListener("scroll", onScroll, early);
    document.addEventListener("keydown", onKeyDown, early);
    window.addEventListener("resize", forget);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelectionChange);
      for (const type of pointerEvents) {
        document.removeEventListener(type, onPointer, early);
      }
      document.removeEventListener("scroll", onScroll, early);
      document.removeEventListener("keydown", onKeyDown, early);
      window.removeEventListener("resize", forget);
      forget();
    };
  }, [maxLength, forget]);

  return [quote, forget];
}

function quoteSelection(maxLength: number): SelectedQuote | null {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const { collapsed, commonAncestorContainer: node } = range;
  const element = node instanceof Element ? node : node.parentElement;
  if (collapsed || element?.closest(`${FIELDS}, ${OWN_ROOTS}`)) return null;

  const isLongEnough = ({ length }: string) =>
    length >= SHORTEST && length <= maxLength;
  // Before all of the page's text is read. What is hidden is left out of this
  // one too, so it is as long as the quote will be.
  if (!isLongEnough(String(selection).replace(/\s+/g, " ").trim())) return null;

  const index = buildTextIndex();
  const anchor = describeRange(range, index);
  const end = lastCharacter(range, index);
  return anchor && end && isLongEnough(anchor.exact) ? { anchor, end } : null;
}
