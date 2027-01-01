import { type RefObject, useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { attachClosedRoot } from "../bubbles/closedRoot";
import SeenButton from "../bubbles/seenButton";
import {
  type BubbleSettings,
  isOnFor,
  setOnEverywhere,
  setOnSelection,
  setOnSite,
} from "../bubbles/settings";
import Icon, { GEAR } from "./icon";
import styles from "./settingsMenu.scss?inline";

/**
 * The on/off switches and the button that opens them. In a shadow root of
 * their own, because the rest of the header is in the page's DOM: there, the
 * page could read them.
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
  const menu = useRef<HTMLDivElement>(null);
  const { offEverywhere } = settings;
  const onHere = isOnFor(settings, location.hostname);
  const onSelection = !offEverywhere && !settings.selectionOff;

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
      >
        <Icon path={GEAR} />
      </button>
      {open && (
        <div ref={menu} className="commentarium-menu">
          <Toggle
            menu={menu}
            what="on-page comments on this site"
            on={onHere}
            // It can't turn anything on while they are off everywhere.
            disabled={offEverywhere}
            onToggle={() => setOnSite(location.hostname, !onHere)}
          />
          <Toggle
            menu={menu}
            what="on-page comments everywhere"
            on={!offEverywhere}
            onToggle={() => setOnEverywhere(offEverywhere)}
          />
          <Toggle
            menu={menu}
            what="comment button on selected text"
            on={onSelection}
            disabled={offEverywhere}
            onToggle={() => setOnSelection(!onSelection)}
          />
        </div>
      )}
    </>
  );
}

interface ToggleProps {
  menu: RefObject<HTMLElement>;
  what: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => Promise<void>;
}

function Toggle({ menu, what, on, disabled, onToggle }: ToggleProps) {
  return (
    <SeenButton
      context={menu}
      question={`${on ? "Hide" : "Show"} ${what}?`}
      className="commentarium-toggle"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
    >
      {what[0].toUpperCase() + what.slice(1)}
    </SeenButton>
  );
}
