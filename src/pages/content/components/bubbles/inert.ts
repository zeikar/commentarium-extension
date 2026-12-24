import type { HTMLAttributes } from "react";

/**
 * For what the reader has just posted, and what counts it. A page finds text in
 * a closed root with window.find(), and whatever a click can hit with
 * elementsFromPoint(), but nothing that is inert. This React has no such prop
 * yet.
 */
export const INERT = { inert: "" } as HTMLAttributes<HTMLElement>;
