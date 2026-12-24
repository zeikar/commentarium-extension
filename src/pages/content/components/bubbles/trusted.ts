/**
 * False for an event that a script made, like those of the host page, whose
 * scripts reach whatever the extension puts in the page's DOM. React copies
 * the flag from the native event, so this takes either kind. In a module of
 * its own so that tests can replace it: jsdom's events are never trusted.
 */
export function isTrustedEvent(event: { isTrusted: boolean }): boolean {
  return event.isTrusted;
}
