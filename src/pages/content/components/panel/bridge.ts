import { type CommentAnchor, readAnchor } from "@pages/background/bubbles/api";
import { isTrustedEvent } from "../bubbles/trusted";

/**
 * Messages between this page and the web app in the panel's iframe. The web
 * app's side is src/app/comments/_lib/host-bridge.ts in its repo, with the same
 * names.
 *
 * The host page's own scripts can read what the iframe sends and forge what it
 * receives. So nothing private goes either way: that the user posted a comment
 * comes through the service worker instead.
 */
const WEB_APP_ORIGIN = "https://commentarium.app";

export type HostMessage =
  | { type: "commentarium.host.compose"; anchor: CommentAnchor }
  | { type: "commentarium.host.anchorMissing" };

export type FrameMessage =
  | { type: "commentarium.frame.ready" }
  | { type: "commentarium.frame.focusAnchor"; anchor: CommentAnchor };

/** Null for anything that the web app in this iframe did not send. */
export function readFrameMessage(
  event: MessageEvent,
  iframeWindow: Window
): FrameMessage | null {
  if (
    !isTrustedEvent(event) ||
    event.origin !== WEB_APP_ORIGIN ||
    event.source !== iframeWindow
  ) {
    return null;
  }
  const data = event.data as { type?: unknown; anchor?: unknown } | null;
  if (data?.type === "commentarium.frame.ready") return { type: data.type };
  if (data?.type !== "commentarium.frame.focusAnchor") return null;
  try {
    return { type: data.type, anchor: readAnchor(data.anchor) };
  } catch {
    return null; // looking for an empty quote, for one, would never end
  }
}

export function postToFrame(iframeWindow: Window, message: HostMessage): void {
  iframeWindow.postMessage(message, WEB_APP_ORIGIN);
}
