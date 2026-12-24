import { host } from "./shadowHost";
import { isTrustedEvent } from "./trusted";

const PRESSES = [
  "pointerdown",
  "pointerup",
  "pointercancel",
  // After a context menu some systems don't tell when the button is let go, and
  // none does when that is over a frame, like the panel.
  "contextmenu",
  "pointermove",
];
// Before the page can keep any of it to itself.
const EARLY = { capture: true, passive: true };

/**
 * Lets the pointer through to the page while the reader drags it there. On one
 * of ours a selection would end at the end of the page, where all of it is in
 * the DOM.
 */
export function letDragsThrough(): () => void {
  const onPress = (event: Event) => {
    const { type, target, buttons } = event as PointerEvent;
    if (type === "pointermove" && buttons > 0) return;
    if (!isTrustedEvent(event)) return;
    host.toggleAttribute("inert", type === "pointerdown" && target !== host);
  };
  for (const type of PRESSES) document.addEventListener(type, onPress, EARLY);
  return () => {
    for (const type of PRESSES) {
      document.removeEventListener(type, onPress, EARLY);
    }
    host.removeAttribute("inert");
  };
}
