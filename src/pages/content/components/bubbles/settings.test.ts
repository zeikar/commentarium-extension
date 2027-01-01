import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  type BubbleSettings,
  isOnFor,
  setOnEverywhere,
  setOnSite,
  setQuiet,
} from "./settings";
import { useBubbleSettings } from "./useBubbleSettings";

const SETTINGS_KEY = "commentarium.bubbles.settings";
const HERE = "news.example";
const DEFAULTS: BubbleSettings = {
  offEverywhere: false,
  offSites: [],
  quiet: false,
  introduced: false,
  selectionOff: false,
};

// Straight to the storage, as another tab's write looks from here.
const store = (value: unknown) =>
  chrome.storage.local.set({ [SETTINGS_KEY]: value });

const stored = async () =>
  (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];

/** Mounts the hook and records what every single render reported. */
async function mountHook() {
  const reported: BubbleSettings[] = [];
  const { result, unmount } = renderHook(() => {
    const settings = useBubbleSettings();
    reported.push(settings);
    return settings;
  });
  await act(async () => {});
  return { result, reported, unmount };
}

afterEach(cleanup);

describe("reading", () => {
  it("is on and not quiet when nothing is stored", async () => {
    const { result } = await mountHook();
    expect(result.current).toEqual(DEFAULTS);
    expect(isOnFor(result.current, HERE)).toBe(true);
  });

  it.each([null, "off", 1, { offEverywhere: 1, offSites: HERE, quiet: "" }])(
    "reads invalid data as the defaults: %j",
    async (value) => {
      await store(value);
      const { result } = await mountHook();
      expect(result.current).toEqual(DEFAULTS);
    }
  );

  it("keeps a saved off when another field is invalid", async () => {
    await store({ offEverywhere: true, offSites: "broken" });
    const { result } = await mountHook();
    expect(result.current).toEqual({ ...DEFAULTS, offEverywhere: true });
  });

  it("is off while the first read is pending", async () => {
    let finishRead!: (items: Record<string, unknown>) => void;
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = resolve))
    );
    const { result } = await mountHook();
    expect(isOnFor(result.current, HERE)).toBe(false);

    await act(async () => finishRead({}));
    expect(isOnFor(result.current, HERE)).toBe(true);
  });

  it("never reports on, not even for one render, when off is saved", async () => {
    await store({ ...DEFAULTS, offEverywhere: true });
    const { reported } = await mountHook();
    expect(reported.length).toBeGreaterThan(1);
    expect(reported.map((s) => isOnFor(s, HERE))).not.toContain(true);
  });

  it("stays off when the read fails", async () => {
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(async () => {
      throw new Error("no storage");
    });
    const { result } = await mountHook();
    expect(isOnFor(result.current, HERE)).toBe(false);
  });

  it("follows a change that this tab did not write", async () => {
    const { result } = await mountHook();

    await act(() => store({ ...DEFAULTS, offEverywhere: true }));
    expect(isOnFor(result.current, HERE)).toBe(false);

    await act(() => store(DEFAULTS));
    expect(isOnFor(result.current, HERE)).toBe(true);
  });

  it("keeps a change that arrived before the first read finished", async () => {
    let finishRead!: (items: Record<string, unknown>) => void;
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = resolve))
    );
    const { result } = await mountHook();
    await act(() => store({ ...DEFAULTS, offEverywhere: true }));
    await act(async () => finishRead({ [SETTINGS_KEY]: DEFAULTS }));
    expect(isOnFor(result.current, HERE)).toBe(false);
  });

  it("ignores changes to other keys and stops listening when unmounted", async () => {
    await store({ ...DEFAULTS, offEverywhere: true });
    const { result, unmount } = await mountHook();
    await act(() =>
      chrome.storage.local.set({ "commentarium.panel.rect": {} })
    );
    expect(isOnFor(result.current, HERE)).toBe(false);

    unmount();
    expect(chrome.storage.onChanged.removeListener).toHaveBeenCalledWith(
      vi.mocked(chrome.storage.onChanged.addListener).mock.calls[0][0]
    );
  });
});

describe("writing", () => {
  it("turns off one site only, with or without www.", async () => {
    const { result } = await mountHook();
    await act(() => setOnSite(`www.${HERE}`, false));

    expect(isOnFor(result.current, HERE)).toBe(false);
    expect(isOnFor(result.current, `www.${HERE}`)).toBe(false);
    expect(isOnFor(result.current, `sub.${HERE}`)).toBe(true);
    expect(isOnFor(result.current, "other.example")).toBe(true);
  });

  it("turns a site back on without touching the others", async () => {
    await store({ ...DEFAULTS, offSites: ["other.example", HERE] });
    await setOnSite(HERE, true);
    expect(await stored()).toEqual({
      ...DEFAULTS,
      offSites: ["other.example"],
    });
  });

  it("lets off everywhere win over a site that is on", async () => {
    const { result } = await mountHook();
    await act(() => setOnSite(HERE, true));
    await act(() => setOnEverywhere(false));
    expect(isOnFor(result.current, HERE)).toBe(false);
  });

  it("keeps the sites that are off when switching everywhere on again", async () => {
    await store({ ...DEFAULTS, offEverywhere: true, offSites: [HERE] });
    await setOnEverywhere(true);
    expect(await stored()).toEqual({ ...DEFAULTS, offSites: [HERE] });
  });

  it("stores quiet and keeps the rest", async () => {
    const { result } = await mountHook();
    await act(() => setOnSite(HERE, false));
    await act(() => setQuiet(true));
    expect(result.current).toEqual({
      ...DEFAULTS,
      offSites: [HERE],
      quiet: true,
    });

    await act(() => setQuiet(false));
    expect(result.current.quiet).toBe(false);
  });

  it("writes nothing when what is stored can't be read", async () => {
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(async () => {
      throw new Error("no storage");
    });
    await expect(setQuiet(true)).rejects.toThrow("no storage");
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
  });
});
