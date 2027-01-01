import { useEffect, useState } from "react";
import {
  type BubbleSettings,
  SETTINGS_KEY,
  parseSettings,
  readSettings,
} from "./settings";

// What the hook reports before the first read has finished: a saved "off" is
// not known yet, and an address that was sent can't be taken back.
const NOT_READ: BubbleSettings = {
  offEverywhere: true,
  offSites: [],
  quiet: false,
  introduced: true,
  selectionOff: true,
};

/**
 * The stored settings. Only `chrome.storage.onChanged` updates them, so a
 * switch flipped in any tab, this one included, reaches every open tab the
 * same way.
 */
export function useBubbleSettings(): BubbleSettings {
  const [settings, setSettings] = useState<BubbleSettings | null>(null);

  useEffect(() => {
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>
    ) => {
      const change = changes[SETTINGS_KEY];
      if (change) setSettings(parseSettings(change.newValue));
    };
    chrome.storage.onChanged.addListener(onChanged);

    readSettings().then(
      // A change that got here first is newer than what was read.
      (stored) => setSettings((changed) => changed ?? stored),
      (e) => {
        // Stays off: there may be a saved "off" that could not be read.
        if (__DEV__) console.log("[settings] read failed", e);
      }
    );
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  return settings ?? NOT_READ;
}
