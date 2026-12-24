const NEAR = 300; // px
const CLOSE = 48; // px, from where they look straight ahead at it

/** Whoever is near the pointer looks at it. Returns how to stop that. */
export function followPointer(root: ShadowRoot): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  let request = 0;
  let pointer = { x: 0, y: 0 };

  const look = () => {
    request = 0;
    const clips = [...root.querySelectorAll<HTMLElement>(".clip")];
    const heads = clips.map((clip) => clip.getBoundingClientRect());
    clips.forEach(({ style }, i) => {
      const { left, right, top } = heads[i];
      const x = pointer.x - (left + right) / 2;
      const y = pointer.y - (top + 15);
      const distance = Math.hypot(x, y);
      if (distance < NEAR) {
        const reach = Math.max(distance, CLOSE);
        style.setProperty("--look-x", `${x / reach}`);
        style.setProperty("--look-y", `${y / reach}`);
      } else {
        // Back to what is set on the creature around it.
        style.removeProperty("--look-x");
        style.removeProperty("--look-y");
      }
    });
  };
  const onMove = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType === "touch") return;
    pointer = { x: clientX, y: clientY };
    request ||= requestAnimationFrame(look);
  };
  document.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    cancelAnimationFrame(request);
    document.removeEventListener("pointermove", onMove);
  };
}
