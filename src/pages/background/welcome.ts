/**
 * Opens public/welcome.html: what the creatures are, and what the extension
 * sends. After an update only for those who come from a version without
 * on-page comments, because 0.4.0 was the first to send the address of a page
 * without its panel being opened.
 */
chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  const isNew =
    reason === "install" ||
    (reason === "update" && /^0\.[0-3]\b/.test(previousVersion!));
  if (!isNew) return;
  const url = chrome.runtime.getURL("welcome.html");
  // Without a window there is nowhere to put a tab: Chrome also updates while
  // it only runs in the background.
  void chrome.tabs.create({ url }).catch(() => chrome.windows.create({ url }));
});

export {};
