import { useEffect, useState } from "react";

const SETTINGS_KEY = "commentarium.bubbles.settings";

export interface BubbleSettings {
  offEverywhere: boolean;
  offSites: string[]; // hostnames without "www."
  quiet: boolean; // comments still load, but every creature starts asleep
}

// What the hook reports before the first read has finished: a saved "off" is
// not known yet, and an address that was sent can't be taken back.
const NOT_READ: BubbleSettings = {
  offEverywhere: true,
  offSites: [],
  quiet: false,
};

export function isOnFor(settings: BubbleSettings, hostname: string): boolean {
  return (
    !settings.offEverywhere && !settings.offSites.includes(siteOf(hostname))
  );
}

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

export function setOnEverywhere(on: boolean): Promise<void> {
  return update(() => ({ offEverywhere: !on }));
}

export function setOnSite(hostname: string, on: boolean): Promise<void> {
  const site = siteOf(hostname);
  return update(({ offSites }) => {
    const others = offSites.filter((offSite) => offSite !== site);
    return { offSites: on ? others : [...others, site] };
  });
}

export function setQuiet(quiet: boolean): Promise<void> {
  return update(() => ({ quiet }));
}

// Starts from what is stored, not from what a tab shows: a tab that could not
// read the settings would otherwise overwrite them.
async function update(
  change: (stored: BubbleSettings) => Partial<BubbleSettings>
): Promise<void> {
  try {
    const stored = await readSettings();
    await chrome.storage.local.set({
      [SETTINGS_KEY]: { ...stored, ...change(stored) },
    });
  } catch (e) {
    if (__DEV__) console.log("[settings] write failed", e);
  }
}

async function readSettings(): Promise<BubbleSettings> {
  const items = await chrome.storage.local.get(SETTINGS_KEY);
  return parseSettings(items[SETTINGS_KEY]);
}

// Field by field, so one bad field can't undo an "off" saved in another.
function parseSettings(raw: unknown): BubbleSettings {
  const { offEverywhere, offSites, quiet } = (raw ?? {}) as Record<
    string,
    unknown
  >;
  return {
    offEverywhere: offEverywhere === true,
    offSites: Array.isArray(offSites) ? offSites : [],
    quiet: quiet === true,
  };
}

function siteOf(hostname: string): string {
  return hostname.replace(/^www\./, "");
}
