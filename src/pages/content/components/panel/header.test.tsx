import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from "@testing-library/react";
import { isTrustedEvent } from "../bubbles/trusted";
import { useBubbleSettings } from "../bubbles/useBubbleSettings";
import Header from "./header";

// The real guard unless a test replaces it.
vi.mock("../bubbles/trusted", { spy: true });

const SETTINGS_KEY = "commentarium.bubbles.settings";
const HERE = location.hostname;
const DEFAULTS = {
  offEverywhere: false,
  offSites: [],
  quiet: false,
  introduced: false,
  selectionOff: false,
};

const store = (value: unknown) =>
  chrome.storage.local.set({ [SETTINGS_KEY]: value });

const onClose = vi.fn();

function HeaderWithSettings({ shown = true }) {
  return (
    <Header
      settings={useBubbleSettings()}
      shown={shown}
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

// The only way into a closed root is the return value of the call.
const attachShadow = vi.spyOn(Element.prototype, "attachShadow");
const menu = () =>
  within(attachShadow.mock.results.at(-1)!.value as unknown as HTMLElement);

const menuButton = () =>
  menu().getByRole("button", { name: "On-page comment settings" });
const siteToggle = () =>
  menu().getByRole("switch", { name: "On-page comments on this site" });
const everywhereToggle = () =>
  menu().getByRole("switch", { name: "On-page comments everywhere" });
const selectionToggle = () =>
  menu().getByRole("switch", { name: "Comment button on selected text" });

const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });

beforeEach(() => {
  onClose.mockClear();
  attachShadow.mockClear();
});

afterEach(() => {
  cleanup();
  vi.mocked(isTrustedEvent).mockReset();
});

it("has a close button with an icon and a name", () => {
  const { getByRole } = render(<HeaderWithSettings />);
  const close = getByRole("button", { name: "Close comments" });
  expect(close.querySelector("svg path")).toHaveAttribute("d");
  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledTimes(1);
});

describe("the host page", () => {
  it("can neither read nor reach the switches", async () => {
    const container = await openMenu();
    expect(everywhereToggle()).toBeChecked();

    expect(container.querySelector("[role=switch]")).toBeNull();
    const host = container.querySelector(".commentarium-close-button + *")!;
    expect(host.shadowRoot).toBeNull();
    expect(host.outerHTML).toBe("<div></div>");
  });

  it("has nothing to lay under a click while the panel is closed", async () => {
    const { container, rerender } = render(
      <HeaderWithSettings shown={false} />
    );
    expect(attachShadow).not.toHaveBeenCalled();

    rerender(<HeaderWithSettings />);
    fireEvent.click(menuButton());
    rerender(<HeaderWithSettings shown={false} />);
    expect(menu().queryByRole("button")).toBeNull();
    expect(
      container.querySelector(".commentarium-close-button + *")
    ).toBeNull();

    // Opened again, it does not start with the switches out.
    rerender(<HeaderWithSettings />);
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("changes no setting with a click made by a script", async () => {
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
  const untilSeen = () =>
    act(() => new Promise((resolve) => setTimeout(resolve, 600)));

  it("switch this site off and on", async () => {
    await store({ ...DEFAULTS, offSites: ["other.example"] });
    await openMenu();
    expect(siteToggle()).toBeChecked();

    await untilSeen();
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

  it("need a yes while the page may have slipped the switch under them", async () => {
    await store({ ...DEFAULTS, offEverywhere: true });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openMenu();
    await click(everywhereToggle()); // as soon as it is there
    expect(confirm.mock.calls).toEqual([["Show on-page comments everywhere?"]]);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();

    // Also where Chrome can never tell, as on a page with a filter.
    confirm.mockReturnValue(true);
    await click(everywhereToggle());
    expect(everywhereToggle()).toBeChecked();
  });

  it("say so when they could not be saved", async () => {
    const alert = vi.spyOn(window, "alert").mockReturnValue();
    await openMenu();
    await untilSeen();
    vi.mocked(chrome.storage.local.get).mockImplementationOnce(async () => {
      throw new Error("Extension context invalidated.");
    });
    await click(everywhereToggle());
    expect(alert).toHaveBeenCalledOnce();
    expect(everywhereToggle()).toBeChecked();
  });

  it("switch the button on selected text off and on, and nothing else", async () => {
    await store({ ...DEFAULTS, offSites: ["other.example"] });
    await openMenu();
    expect(selectionToggle()).toBeChecked();

    await untilSeen();
    await click(selectionToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: {
        ...DEFAULTS,
        offSites: ["other.example"],
        selectionOff: true,
      },
    });
    expect(selectionToggle()).not.toBeChecked();
    expect(siteToggle()).toBeChecked();
    expect(everywhereToggle()).toBeChecked();

    await click(selectionToggle());
    expect(selectionToggle()).toBeChecked();
  });

  it("switch everywhere off and back on", async () => {
    await openMenu();
    expect(everywhereToggle()).toBeChecked();

    await untilSeen();
    await click(everywhereToggle());
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_KEY]: { ...DEFAULTS, offEverywhere: true },
    });
    expect(everywhereToggle()).not.toBeChecked();
    // The site has no "off" of its own, yet nothing shows on it.
    expect(siteToggle()).not.toBeChecked();
    expect(siteToggle()).toBeDisabled();
    expect(selectionToggle()).not.toBeChecked();
    expect(selectionToggle()).toBeDisabled();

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
    expect(menu().queryByRole("switch")).toBeNull();
  });

  it("closes on a click beside it, without closing the panel", async () => {
    await openMenu();
    fireEvent.click(menuButton().previousElementSibling!);
    expect(menu().queryByRole("switch")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
