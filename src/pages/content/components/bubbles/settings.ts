export const SETTINGS_KEY = "commentarium.bubbles.settings";

export interface BubbleSettings {
  offEverywhere: boolean;
  offSites: string[]; // hostnames without "www."
  quiet: boolean; // comments still load, but every creature starts asleep
  introduced: boolean; // the keeper has said once whose creatures these are
}

export function isOnFor(settings: BubbleSettings, hostname: string): boolean {
  return (
    !settings.offEverywhere && !settings.offSites.includes(siteOf(hostname))
  );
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

export function setIntroduced(): Promise<void> {
  return update(() => ({ introduced: true }));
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

export async function readSettings(): Promise<BubbleSettings> {
  const items = await chrome.storage.local.get(SETTINGS_KEY);
  return parseSettings(items[SETTINGS_KEY]);
}

// Field by field, so one bad field can't undo an "off" saved in another.
export function parseSettings(raw: unknown): BubbleSettings {
  const { offEverywhere, offSites, quiet, introduced } = (raw ?? {}) as Record<
    string,
    unknown
  >;
  return {
    offEverywhere: offEverywhere === true,
    offSites: Array.isArray(offSites) ? offSites : [],
    quiet: quiet === true,
    introduced: introduced === true,
  };
}

export function siteOf(hostname: string): string {
  return hostname.replace(/^www\./, "");
}
