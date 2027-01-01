import { createRef } from "react";
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import BubbleLayer from "./layer";

const layer = (isPanelOpen: boolean) => (
  <BubbleLayer
    pageUrl="https://example.com/article"
    on
    quiet={false}
    introduced
    selectionOff={false}
    panel={isPanelOpen ? new DOMRect(600, 16, 400, 700) : undefined}
    onOpenPanel={() => {}}
    focusRef={createRef()}
    postedRef={createRef()}
  />
);

// Not with the first comment, which the page would then know its visitor wrote.
it("comes with the panel, on a page without comments", async () => {
  const isThere = async () => {
    await act(() => vi.dynamicImportSettled());
    return !!document.querySelector("#commentarium-bubbles-root");
  };
  const { rerender } = render(layer(false));
  expect(await isThere()).toBe(false);
  expect(document.fonts.size).toBe(0);
  rerender(layer(true));
  expect(await isThere()).toBe(true);
  expect(document.fonts.size).toBe(1);
});
