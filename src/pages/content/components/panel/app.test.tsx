import { afterEach, beforeEach, describe, it, expect, vi, type Mock } from "vitest";
import { render, act, cleanup, fireEvent } from "@testing-library/react";
import App from "./app";
import BubbleLayer from "../bubbles/layer";
import { isTrustedEvent } from "../bubbles/trusted";
import type { AddPosted } from "../bubbles/usePageBubbles";
import { dispatchChromeMessage } from "../../../../../test-utils/vitest.setup";
import { defaultRect, clampRect, rectToTransform, STORAGE_KEY } from "./geometry";

// Real, but its props can be read.
vi.mock("../bubbles/layer", { spy: true });
// The real guard unless a test replaces it: a test's events are never trusted.
vi.mock("../bubbles/trusted", { spy: true });

/** Goes to another address the way a single-page app does. */
const navigate = (path: string) =>
  act(async () => {
    history.pushState(null, "", path);
    window.navigation.dispatchEvent(new Event("currententrychange"));
  });

describe("App message listener stability", () => {
  it("registers exactly once and does not re-register when shown toggles", () => {
    const { container } = render(<App />);

    // Mount: the listener was registered exactly once.
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);

    const panel = container.querySelector(".commentarium-view");
    expect(panel).not.toBeNull();
    expect(panel).not.toHaveClass("open");

    // First toggle: panel opens.
    act(() => {
      dispatchChromeMessage({ type: "toggle", url: "https://example.com/" });
    });
    expect(panel).toHaveClass("open");

    // Second toggle: panel hides.
    act(() => {
      dispatchChromeMessage({ type: "toggle", url: "https://example.com/" });
    });
    expect(panel).not.toHaveClass("open");

    // The listener was NOT re-registered when shown toggled.
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });
});

describe("App restore-on-mount geometry", () => {
  it("applies defaultRect when nothing is stored", async () => {
    const { container } = render(<App />);

    // Flush async restore effect (microtasks + pending promises).
    await act(async () => {});

    const panel = container.querySelector(".commentarium-view") as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel).not.toHaveClass("restoring");

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const d = defaultRect(vw, vh);

    expect(panel.style.width).toBe(`${d.w}px`);
    expect(panel.style.height).toBe(`${d.h}px`);
    // Panel is closed (shown=false), transform slides off to the right.
    expect(panel.style.transform).toBe(rectToTransform(d, false, vw));

    // Message listener was still registered exactly once.
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });

  it("restores geometry from a stored rect on mount", async () => {
    const storedRect = { x: 100, y: 80, w: 320, h: 420 };
    // Pre-seed storage before render so readStoredRect picks it up.
    await chrome.storage.local.set({ [STORAGE_KEY]: storedRect });

    const { container } = render(<App />);
    await act(async () => {});

    const panel = container.querySelector(".commentarium-view") as HTMLElement;
    expect(panel).not.toHaveClass("restoring");

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const expected = clampRect(storedRect, vw, vh);

    expect(panel.style.width).toBe(`${expected.w}px`);
    expect(panel.style.height).toBe(`${expected.h}px`);
    expect(panel.style.transform).toBe(rectToTransform(expected, false, vw));
  });

  it("clamps an off-screen stored rect back on-screen", async () => {
    const offScreenRect = { x: 99999, y: 50, w: 320, h: 420 };
    await chrome.storage.local.set({ [STORAGE_KEY]: offScreenRect });

    const { container } = render(<App />);
    await act(async () => {});

    const panel = container.querySelector(".commentarium-view") as HTMLElement;
    expect(panel).not.toHaveClass("restoring");

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clamped = clampRect(offScreenRect, vw, vh);

    expect(panel.style.width).toBe(`${clamped.w}px`);
    expect(panel.style.height).toBe(`${clamped.h}px`);

    // Open the panel so shown=true — only then does transform reveal rect.x.
    act(() => {
      dispatchChromeMessage({ type: "toggle", url: "https://example.com/" });
    });
    expect(panel).toHaveClass("open");
    expect(panel.style.transform).toBe(rectToTransform(clamped, true, vw));
    // The creatures keep out from under it.
    const { x, y, w, h } = clamped;
    expect(vi.mocked(BubbleLayer).mock.lastCall![0].panel).toEqual({
      left: x,
      top: y,
      right: x + w,
      bottom: y + h,
    });

    // Parse the RENDERED translateX from the DOM to confirm the panel is
    // actually on-screen, not using the raw 99999 value.
    const txMatch = panel.style.transform.match(/translate\(([-\d.]+)px/);
    expect(txMatch).not.toBeNull();
    const renderedX = Number(txMatch![1]);
    expect(renderedX).toBe(clamped.x);               // rendered uses clamped x
    expect(renderedX).toBeLessThanOrEqual(vw - clamped.w); // and it's on-screen
  });
});

describe("App on-page comment settings", () => {
  it("shows the saved settings in the header menu and follows other tabs", async () => {
    const attachShadow = vi.spyOn(Element.prototype, "attachShadow");
    const save = (offEverywhere: boolean) =>
      chrome.storage.local.set({
        "commentarium.bubbles.settings": { offEverywhere, offSites: [], quiet: false },
      });
    await save(true);
    const { container } = render(<App />);
    await act(async () => {});
    expect(attachShadow).not.toHaveBeenCalled(); // comes with the panel
    act(() => {
      dispatchChromeMessage({ type: "toggle", url: "https://example.com/" });
    });
    const menu = attachShadow.mock.results[0].value as ShadowRoot;
    fireEvent.click(menu.querySelector(".commentarium-menu-button")!);

    const states = () =>
      [...menu.querySelectorAll("[role=switch]")].map((toggle) =>
        toggle.getAttribute("aria-checked"),
      );
    expect(states()).toEqual(["false", "false", "false"]);

    await act(() => save(false));
    expect(states()).toEqual(["true", "true", "true"]);

    fireEvent.click(container.querySelector(".commentarium-close-button")!);
    expect(menu.childElementCount).toBe(0);
  });
});

describe("App on-page comments", () => {
  afterEach(() => {
    cleanup();
    history.replaceState(null, "", "/");
  });

  const saveSettings = (settings: { offEverywhere?: true; offSites?: string[] }) =>
    chrome.storage.local.set({ "commentarium.bubbles.settings": settings });

  const askedAbout = () =>
    (chrome.runtime.sendMessage as unknown as Mock).mock.calls.map(
      ([msg]) => msg.url,
    );

  it("looks up this page by its trimmed address", async () => {
    history.replaceState(null, "", "/article?id=7&token=s3cret#part");
    render(<App />);
    await act(async () => {});
    expect(askedAbout()).toEqual([`${location.origin}/article?id=7`]);
  });

  it.each([{ offEverywhere: true as const }, { offSites: [location.hostname] }])(
    "sends nothing with %j saved, also before the settings are read",
    async (settings) => {
      await saveSettings(settings);
      render(<App />); // reading them takes until after its first effects
      expect(askedAbout()).toEqual([]);
      await navigate("/next");
      expect(askedAbout()).toEqual([]);
    },
  );

  it("looks up the next page, but not a change that stays on the page", async () => {
    render(<App />);
    await act(async () => {});
    await navigate("/next");
    await navigate("/next?utm_source=x");
    await navigate("/next#part");
    expect(askedAbout()).toEqual([
      `${location.origin}/`,
      `${location.origin}/next`,
    ]);
  });

  it("hands a posted comment to the layer", async () => {
    render(<App />);
    await act(async () => {});
    const { postedRef } = vi.mocked(BubbleLayer).mock.lastCall![0];
    const addPosted = vi.fn<AddPosted>();
    (postedRef as React.MutableRefObject<AddPosted>).current = addPosted;
    const msg = {
      type: "commentarium.bubbles.posted",
      pageUrl: `${location.origin}/`,
      comment: { id: "mine", text: "Same.", anchor: null },
    };
    act(() => {
      dispatchChromeMessage(msg);
    });
    expect(addPosted).toHaveBeenCalledExactlyOnceWith(msg);
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledOnce();
  });

  it("lets the layer open the panel, and never close it", async () => {
    const { container } = render(<App />);
    await act(async () => {});
    const { onOpenPanel } = vi.mocked(BubbleLayer).mock.lastCall![0];
    for (let i = 0; i < 2; i++) {
      act(() => onOpenPanel());
      expect(container.querySelector(".commentarium-view")).toHaveClass("open");
      expect(container.querySelector("iframe")).not.toBeNull();
    }
  });
});

describe("App and the web app in its iframe", () => {
  const WEB_APP = "https://commentarium.app";
  const quote = (exact: string) => ({ exact, prefix: "", suffix: "", path: "" });
  const compose = (exact: string) => [
    { type: "commentarium.host.compose", anchor: quote(exact) },
    WEB_APP,
  ];
  const focusAnchor = (exact: string) => ({
    type: "commentarium.frame.focusAnchor",
    anchor: quote(exact),
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.mocked(isTrustedEvent).mockReturnValue(true);
    document.body.innerHTML = "<p>It rains today. The sun shines.</p>";
    render(<App />);
    await wait(0);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.mocked(isTrustedEvent).mockReset();
    document.body.innerHTML = "";
    history.replaceState(null, "", "/");
  });

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  const toggle = () =>
    act(() => {
      dispatchChromeMessage({ type: "toggle", url: location.href });
    });

  const openPanel = (exact?: string) =>
    act(() => {
      const { onOpenPanel } = vi.mocked(BubbleLayer).mock.lastCall![0];
      onOpenPanel(exact === undefined ? undefined : quote(exact));
    });

  const iframe = () => document.querySelector("iframe")!;
  const shownPage = () => new URL(iframe().src).searchParams.get("url");

  /** Collects what the iframe there is now gets to see. */
  const listen = () =>
    vi
      .spyOn(iframe().contentWindow!, "postMessage")
      .mockImplementation(() => {});

  const say = (data: unknown, from: MessageEventInit = {}) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data,
          origin: WEB_APP,
          source: iframe().contentWindow,
          ...from,
        }),
      );
    });
  const sayReady = (from?: MessageEventInit) =>
    say({ type: "commentarium.frame.ready" }, from);

  const focused = () =>
    [...(CSS.highlights.get("commentarium-quote-focus") ?? [])].map(String);

  it("holds a quote until the web app is ready, then hands it over once", () => {
    openPanel("It rains");
    const inbox = listen();
    let focused: Element | null = null;
    inbox.mockImplementation(() => (focused = document.activeElement));
    expect(inbox).not.toHaveBeenCalled();

    sayReady();
    sayReady();
    expect(inbox.mock.calls).toEqual([compose("It rains")]);
    // The editor can't take the focus into an iframe that doesn't have it.
    expect(focused).toBe(iframe());

    openPanel("The sun shines");
    expect(inbox).toHaveBeenLastCalledWith(...compose("The sun shines"));
    // Not again later: the user may have posted or removed it by then.
    toggle();
    openPanel();
    expect(inbox).toHaveBeenCalledTimes(2);
  });

  it("does not take the focus into a panel that was closed meanwhile", () => {
    openPanel("It rains");
    const inbox = listen();
    toggle();
    sayReady();
    expect(document.activeElement).not.toBe(iframe());
    toggle();
    expect(inbox.mock.calls).toEqual([compose("It rains")]);
  });

  it("never hands a quote to the iframe of the page before", async () => {
    openPanel();
    sayReady();
    const oldFrame = iframe().contentWindow;
    const oldInbox = listen();
    toggle();
    await navigate("/next");

    openPanel("It rains");
    const inbox = listen();
    sayReady({ source: oldFrame });
    expect(inbox).not.toHaveBeenCalled();
    sayReady();
    expect(inbox.mock.calls).toEqual([compose("It rains")]);
    expect(oldInbox).not.toHaveBeenCalled();
  });

  it("follows a navigation while open, and drops the waiting quote", async () => {
    openPanel("It rains");
    const before = iframe();
    await navigate("/next#part");
    expect(iframe()).not.toBe(before);
    expect(shownPage()).toBe(`${location.origin}/next`);

    const inbox = listen();
    sayReady();
    expect(inbox).not.toHaveBeenCalled();
  });

  it("loads nothing for a navigation while closed", async () => {
    await navigate("/next");
    expect(iframe()).toBeNull();

    toggle();
    toggle();
    await navigate("/later");
    expect(shownPage()).toBe(`${location.origin}/next`);
  });

  it("keeps the iframe while closed, so a half-written comment survives", async () => {
    openPanel();
    const before = iframe();
    toggle();
    expect(iframe()).toBe(before);
    toggle();
    await navigate("/#part");
    openPanel("It rains");
    expect(iframe()).toBe(before);
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });

  it("scrolls to a quote for the web app, or tells it that it is gone", () => {
    openPanel();
    const inbox = listen();
    say(focusAnchor("It rains"));
    expect(focused()).toEqual(["It rains"]);
    expect(inbox).not.toHaveBeenCalled();

    say(focusAnchor("It snows"));
    expect(inbox.mock.calls).toEqual([
      [{ type: "commentarium.host.anchorMissing" }, WEB_APP],
    ]);
  });

  it.each([
    ["another origin", () => ({ origin: location.origin })],
    ["another window", () => ({ source: window })],
    [
      "a script, with the right origin and source",
      () => {
        vi.mocked(isTrustedEvent).mockReset(); // back to the real one
        return {};
      },
    ],
  ])("ignores messages from %s", (_name, from) => {
    openPanel("It rains");
    const inbox = listen();
    sayReady(from());
    say(focusAnchor("It rains"), from());
    say(focusAnchor("It snows"), from());
    expect(inbox).not.toHaveBeenCalled();
    expect(focused()).toEqual([]);
  });
});

// Pointer capture is stubbed in vitest.setup.ts and gestures are driven by
// dispatching MouseEvents typed as pointer events (they carry
// clientX/clientY/button). This exercises the handler wiring + delta math +
// edge anchoring — NOT real browser pointer capture or the iframe pointer-
// events shield, which stay manual / e2e.
describe("App drag/resize interaction", () => {
  // height stays >= MIN_H so clampRect leaves the seed unchanged on restore
  const SEED = { x: 100, y: 100, w: 320, h: 460 };

  async function mountOpened() {
    const utils = render(<App />);
    await act(async () => {}); // flush async restore
    act(() => {
      // open so shown=true reveals x/y in the transform
      dispatchChromeMessage({ type: "toggle", url: "https://example.com/" });
    });
    const panel = utils.container.querySelector(
      ".commentarium-view",
    ) as HTMLElement;
    return { ...utils, panel };
  }

  function firePointer(
    target: EventTarget,
    type: string,
    clientX: number,
    clientY: number,
  ) {
    act(() => {
      target.dispatchEvent(
        new MouseEvent(type, {
          clientX,
          clientY,
          button: 0,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  }

  // Read the rendered geometry back out of the inline style.
  function readGeom(panel: HTMLElement) {
    const m = panel.style.transform.match(
      /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/,
    );
    return {
      x: m ? Number(m[1]) : NaN,
      y: m ? Number(m[2]) : NaN,
      w: parseFloat(panel.style.width),
      h: parseFloat(panel.style.height),
    };
  }

  it("drags the panel by the header and persists the new position on release", async () => {
    await chrome.storage.local.set({ [STORAGE_KEY]: SEED });
    const { container, panel } = await mountOpened();
    (chrome.storage.local.set as unknown as Mock).mockClear();

    const handle = container.querySelector(
      ".commentarium-drag-area",
    ) as HTMLElement;

    firePointer(handle, "pointerdown", 500, 500);
    // gesture active → the shield class is applied
    expect(panel).toHaveClass("dragging");

    firePointer(window, "pointermove", 560, 540); // dx=60, dy=40
    const g = readGeom(panel);
    expect(g.x).toBe(SEED.x + 60);
    expect(g.y).toBe(SEED.y + 40);
    expect(g.w).toBe(SEED.w); // a move never changes size
    expect(g.h).toBe(SEED.h);

    firePointer(window, "pointerup", 560, 540);
    expect(panel).not.toHaveClass("dragging");
    // final geometry persisted exactly once on gesture end (reads latestRectRef)
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(1);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      [STORAGE_KEY]: { x: SEED.x + 60, y: SEED.y + 40, w: SEED.w, h: SEED.h },
    });
  });

  it("resizes from the bottom-left handle keeping the top and right edges anchored", async () => {
    await chrome.storage.local.set({ [STORAGE_KEY]: SEED });
    const { container, panel } = await mountOpened();

    const handle = container.querySelector(
      ".commentarium-resize-sw",
    ) as HTMLElement;
    const startRight = SEED.x + SEED.w; // 420
    const startTop = SEED.y; // 100

    firePointer(handle, "pointerdown", 100, 520);
    // dy large enough that the bottom would exceed the viewport — exactly the
    // case where the pre-fix code let clampRect pull the TOP edge up to ~32.
    firePointer(window, "pointermove", 100, 920); // dx=0, dy=400

    const g = readGeom(panel);
    // TOP edge stays anchored (regression guard for the resize-anchor bug).
    expect(g.y).toBe(startTop);
    // RIGHT edge stays anchored.
    expect(g.x + g.w).toBe(startRight);
    // width unchanged (dx=0); height grew but is capped at the space below the top.
    expect(g.w).toBe(SEED.w);
    expect(g.h).toBe(window.innerHeight - startTop); // 768 - 100 = 668

    firePointer(window, "pointerup", 100, 920);
    expect(panel).not.toHaveClass("dragging");
  });

  it("resizes by the edge that was grabbed, each time", async () => {
    await chrome.storage.local.set({ [STORAGE_KEY]: SEED });
    const { container, panel } = await mountOpened();
    const drag = (edge: string, dx: number, dy: number) => {
      const handle = container.querySelector(`.commentarium-resize-${edge}`)!;
      firePointer(handle, "pointerdown", 0, 0);
      firePointer(window, "pointermove", dx, dy);
      firePointer(window, "pointerup", dx, dy);
      return readGeom(panel);
    };
    expect(drag("e", 50, 50)).toEqual({ ...SEED, w: 370 });
    expect(drag("w", 20, 50)).toEqual({ ...SEED, x: 120, w: 350 });
    expect(drag("s", 50, 50)).toEqual({ ...SEED, x: 120, w: 350, h: 510 });
    expect(drag("se", 10, 10)).toEqual({ ...SEED, x: 120, w: 360, h: 520 });
  });
});
