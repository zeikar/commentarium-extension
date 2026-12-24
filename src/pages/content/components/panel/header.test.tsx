import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useBubbleSettings } from "../bubbles/settings";
import { isTrustedEvent } from "../bubbles/trusted";
import Header from "./header";

// The real guard unless a test replaces it.
vi.mock("../bubbles/trusted", { spy: true });

const SETTINGS_KEY = "commentarium.bubbles.settings";
const HERE = location.hostname;
const DEFAULTS = { offEverywhere: false, offSites: [], quiet: false };

const store = (value: unknown) =>
  chrome.storage.local.set({ [SETTINGS_KEY]: value });

const onClose = vi.fn();

function HeaderWithSettings() {
  return (
    <Header
      settings={useBubbleSettings()}
      onClick={onClose}
      onDragPointerDown={() => {}}
    />
  );
}

async function openMenu() {
  const { container } = render(<HeaderWithSettings />);
  await act(async () => {});
  fireEvent.click(menuButton());
  vi.mocked(chrome.storage.local.set).mockClear();
  return container;
}

const menuButton = () =>
  screen.getByRole("button", { name: "On-page comment settings" });
const siteToggle = () =>
  screen.getByRole("switch", { name: "On-page comments on this site" });
const everywhereToggle = () =>
  screen.getByRole("switch", { name: "On-page comments everywhere" });

const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });

beforeEach(() => {
  onClose.mockClear();
});

afterEach(() => {
  cleanup();
  vi.mocked(isTrustedEvent).mockReset();
});

describe("clicks made by the host page's scripts", () => {
  it("change no setting", async () => {
    await store({ ...DEFAULTS, offEverywhere: true, offSites: [HERE] });
    await openMenu();
    await click(everywhereToggle());
    await click(siteToggle());

    await act(() => store({ ...DEFAULTS, offSites: [HERE] }));
    vi.mocked(chrome.storage.local.set).mockClear();
    await click(siteToggle());
    await act(async () => siteToggle().click());

    expect(isTrustedEvent).toHaveBeenCalledTimes(3);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
  });
});

describe("the user's clicks", () => {
  beforeEach(() => {
    vi.mocked(isTrustedEvent).mockReturnValue(true);
  });

  it("switch this site off and on", async () => {
    await store({ ...DEFAULTS, offSites: ["other.example"] });
    await openMenu();
    expect(siteToggle()).toBeChecked();

    await click(siteToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: { ...DEFAULTS, offSites: ["other.example", HERE] },
    });
    expect(siteToggle()).not.toBeChecked();
    expect(everywhereToggle()).toBeChecked();

    await click(siteToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: { ...DEFAULTS, offSites: ["other.example"] },
    });
    expect(siteToggle()).toBeChecked();
  });

  it("switch everywhere off and back on", async () => {
    await openMenu();
    expect(everywhereToggle()).toBeChecked();

    await click(everywhereToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: { ...DEFAULTS, offEverywhere: true },
    });
    expect(everywhereToggle()).not.toBeChecked();
    // The site has no "off" of its own, yet nothing shows on it.
    expect(siteToggle()).not.toBeChecked();
    expect(siteToggle()).toBeDisabled();

    await click(everywhereToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: DEFAULTS,
    });
    expect(siteToggle()).toBeChecked();
  });
});

describe("the menu", () => {
  it("opens and closes with its button", async () => {
    await openMenu();
    expect(menuButton()).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("closes on a click beside it, without closing the panel", async () => {
    const container = await openMenu();
    fireEvent.click(container.querySelector(".commentarium-menu-backdrop")!);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is closed together with the panel", async () => {
    const container = await openMenu();
    fireEvent.click(container.querySelector(".commentarium-close-button")!);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
