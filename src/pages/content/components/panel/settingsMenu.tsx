import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { attachClosedRoot } from "../bubbles/closedRoot";
import {
  type BubbleSettings,
  isOnFor,
  setOnEverywhere,
  setOnSite,
} from "../bubbles/settings";
import { isTrustedEvent } from "../bubbles/trusted";
import styles from "./settingsMenu.scss?inline";

/**
 * The on/off switches and the button that opens them. In a shadow root of
 * their own, because the rest of the header is in the page's DOM: there, the
 * page could read them, or lay one unseen under the visitor's next click or
 * key press and so switch on again what the visitor switched off.
 */
export default function SettingsMenu({
  settings,
}: {
  settings: BubbleSettings;
}) {
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  const attach = useCallback((host: HTMLElement | null) => {
    if (host) setRoot(attachClosedRoot(host, styles));
  }, []);

  return (
    <div ref={attach}>
      {root && createPortal(<Menu settings={settings} />, root)}
    </div>
  );
}

function Menu({ settings }: { settings: BubbleSettings }) {
  const [open, setOpen] = useState(false);
  const onHere = isOnFor(settings, location.hostname);

  return (
    <>
      {open && (
        // A click in the iframe never reaches this document, so something has
        // to lie over it for a click beside the menu to close the menu.
        <div
          className="commentarium-menu-backdrop"
          onClick={() => setOpen(false)}
        />
      )}
      <button
        className="commentarium-menu-button"
        aria-label="On-page comment settings"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div className="commentarium-menu">
          <Toggle
            label="On-page comments on this site"
            on={onHere}
            // It can't turn anything on while they are off everywhere.
            disabled={settings.offEverywhere}
            onToggle={() => setOnSite(location.hostname, !onHere)}
          />
          <Toggle
            label="On-page comments everywhere"
            on={!settings.offEverywhere}
            onToggle={() => setOnEverywhere(settings.offEverywhere)}
          />
        </div>
      )}
    </>
  );
}

interface ToggleProps {
  label: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

function Toggle({ label, on, disabled, onToggle }: ToggleProps) {
  return (
    <button
      className="commentarium-toggle"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={(event) => {
        // Only the user may switch anything back on, never a script.
        if (isTrustedEvent(event)) onToggle();
      }}
    >
      {label}
    </button>
  );
}
