import { useState } from "react";
import {
  type BubbleSettings,
  isOnFor,
  setOnEverywhere,
  setOnSite,
} from "../bubbles/settings";
import { isTrustedEvent } from "../bubbles/trusted";

interface HeaderProps {
  settings: BubbleSettings;
  onClick: () => void;
  onDragPointerDown: React.PointerEventHandler;
}

export default function Header({
  settings,
  onClick,
  onDragPointerDown,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const onHere = isOnFor(settings, location.hostname);

  return (
    <div className="commentarium-header">
      {menuOpen && (
        // A click in the iframe never reaches this document, so something has
        // to lie over it for a click beside the menu to close the menu.
        <div
          className="commentarium-menu-backdrop"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <div
        className="commentarium-drag-handle"
        onPointerDown={onDragPointerDown}
        aria-hidden="true"
      />
      <button
        className="commentarium-close-button"
        onClick={() => {
          setMenuOpen(false);
          onClick();
        }}
      >
        <svg
          width="30px"
          height="30px"
          viewBox="0 0 20 20"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
        >
          <path
            fill="#000000"
            fillRule="evenodd"
            d="M2.293 15.293a1 1 0 101.414 1.414l6-6a1 1 0 000-1.414l-6-6a1 1 0 00-1.414 1.414L7.586 10l-5.293 5.293zm8 0a1 1 0 101.414 1.414l6-6a1 1 0 000-1.414l-6-6a1 1 0 10-1.414 1.414L15.586 10l-5.293 5.293z"
          />
        </svg>
      </button>
      <button
        className="commentarium-menu-button"
        aria-label="On-page comment settings"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen(!menuOpen)}
      />
      {menuOpen && (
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
    </div>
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
        // The header is in the host page's DOM, so the page's scripts can
        // click here too. They must not switch anything back on.
        if (isTrustedEvent(event)) onToggle();
      }}
    >
      {label}
    </button>
  );
}
