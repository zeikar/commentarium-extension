import type { BubbleSettings } from "../bubbles/settings";
import Icon, { CLOSE } from "./icon";
import SettingsMenu from "./settingsMenu";

interface HeaderProps {
  settings: BubbleSettings;
  shown: boolean; // whether the panel is open
  onClick: () => void;
  onDragPointerDown: React.PointerEventHandler;
}

export default function Header({
  settings,
  shown,
  onClick,
  onDragPointerDown,
}: HeaderProps) {
  return (
    <div className="commentarium-header">
      {/* The bar itself is the web app's, in the iframe. This lies over the part
          of it that has nothing to click. */}
      <div
        className="commentarium-drag-area"
        onPointerDown={onDragPointerDown}
        aria-hidden="true"
      />
      <button
        className="commentarium-close-button"
        aria-label="Close comments"
        onClick={onClick}
      >
        <Icon path={CLOSE} />
      </button>
      {/* Only then: the page can still move the element it is in, and must
          not find a switch there on a visit without the panel. */}
      {shown && <SettingsMenu settings={settings} />}
    </div>
  );
}
