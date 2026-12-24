import { beforeEach, expect, it, vi } from "vitest";

type Details = Partial<chrome.runtime.InstalledDetails>;

const PAGE = { url: "chrome-extension://stub-extension-id/welcome.html" };

function install(details: Details): void {
  const [[listener]] = vi.mocked(chrome.runtime.onInstalled.addListener).mock
    .calls;
  listener(details as chrome.runtime.InstalledDetails);
}

const tabs = () => vi.mocked(chrome.tabs.create).mock.calls;
const windows = () => vi.mocked(chrome.windows.create).mock.calls;

beforeEach(async () => {
  vi.resetModules();
  await import("./welcome");
});

it.each<Details>([
  { reason: "install" },
  { reason: "update", previousVersion: "0.3.3" },
  { reason: "update", previousVersion: "0.3.4" },
])("opens the welcome page: %o", (details) => {
  install(details);
  expect(tabs()).toEqual([[PAGE]]);
});

it.each<Details>([
  { reason: "update", previousVersion: "0.4.0" },
  { reason: "update", previousVersion: "0.30.0" },
  { reason: "update", previousVersion: "1.0.0" },
  { reason: "chrome_update" },
])("opens nothing: %o", (details) => {
  install(details);
  expect(tabs()).toEqual([]);
});

it("opens a window when there is none for the tab", async () => {
  vi.mocked(chrome.tabs.create).mockRejectedValueOnce(
    new Error("No current window")
  );
  install({ reason: "install" });
  await vi.waitFor(() => expect(windows()).toEqual([[PAGE]]));
});
