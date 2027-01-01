# Architecture

What the extension actually does: a panel with the web app in an iframe, creatures on the page that say what people commented there, and a service worker that signs the user in and fetches the comments for the creatures. The rest is boilerplate scaffolding.

## High-level

```
 toolbar button
     │ action.onClicked
     ▼
┌──────────────────┐   GET, public, no cookies   ┌──────────────────┐
│  Service worker  │ ──────────────────────────► │ commentarium.app │
└──┬───────▲─────▲─┘                             └────────┬─────────┘
   │       │     └─────── auth.*, posted ───────┐         │ /comments?url=…
   │toggle,│get                                 │         │
   │posted │                                    │         │
┌──▼───────┴────────────────────┐             ┌─┴─────────▼─┐
│  Content script               │ postMessage │  <iframe>   │
│  ├─ panel, in the page's DOM  │ ◄─────────► │  in the     │
│  └─ creatures, in a closed    │             │  panel      │
│     shadow root               │             └─────────────┘
└───────────────────────────────┘
```

All reading and writing in the panel happens in the iframe. The extension decides **when** and **where** to show it, and hands it a quote from the page.

## Two entry points

| Entry | File | Role |
|---|---|---|
| Background service worker | [src/pages/background/index.ts](../src/pages/background/index.ts) | Sends `toggle` when the toolbar button is clicked. Imports [auth.ts](../src/pages/background/auth.ts) (the auth broker), [bubbles/](../src/pages/background/bubbles/index.ts) (which pages have comments, and what they say) and [welcome.ts](../src/pages/background/welcome.ts). |
| Content script | [src/pages/content/index.ts](../src/pages/content/index.ts) | Mounts one React root on every page (id `commentarium-content-view-root`, on `<html>` because some sites replace `<body>`) |

The manifest is generated from [manifest.ts](../manifest.ts) by a vite plugin under `utils/plugins/`.

## The sliding panel

[src/pages/content/components/panel/app.tsx](../src/pages/content/components/panel/app.tsx) renders:

- A fixed-position container (`.commentarium-view`), docked to the right at first. The user can drag and resize it; [geometry.ts](../src/pages/content/components/panel/geometry.ts) keeps it on the screen and stores where it was. It slides in and out by its `transform`, and is `visibility: hidden` while closed, so that restoring its place or widening the window never shows it moving ([style.scss](../src/pages/content/style.scss)).
- A header without a look of its own: the close button, the menu with the on/off switches and an unseen area to drag the panel by, all laid over the bar that the web app draws at the top of the iframe. The two have to agree on its height (46px) and on the 80px at its right end ([comments-navbar.tsx](https://github.com/zeikar/commentarium/blob/main/src/app/comments/components/navbar/comments-navbar.tsx) in the web repo).
- Unseen handles on all edges but the top one, to resize it.
- The iframe (lazy-mounted when the panel opens for the first time).
- The layer for what is on the page itself, see [On-page comments](#on-page-comments).

### Refs in the listeners

Each listener is registered once on mount (`useEffect` with `[]`) and reads what it needs from refs such as `shownRef`. If one depended on state, every change would tear it down and register it again, and messages in between could be dropped or handled twice.

### Navigation

Sites that swap the page without loading a new one don't start the content script again. One effect in `app.tsx` listens to the Navigation API (`currententrychange`) and is the only place that notices: an open panel follows to the new page, and the creatures are loaded for it. A closed panel stays as it is, because nobody has asked for that page's comments.

The worker can't do this: without the `tabs` permission `chrome.tabs.onUpdated` has the address only after a click on the toolbar button, and a message that arrives late could replace the iframe and lose a half-written comment.

## The iframe wrapper

[src/pages/content/components/iframe/index.tsx](../src/pages/content/components/iframe/index.tsx).

- `src` = `https://commentarium.app/comments?url=<encodeURIComponent(pageUrl)>&surface=extension&anchors=1&controls=right` (`frameAddress()` in [pageUrl.ts](../src/pages/content/components/iframe/pageUrl.ts)). `anchors=1` tells the web app that this version takes part in the [bridge](#messaging), `controls=right` that its buttons lie at the right end of the web app's bar, which then stays free there.
- `pageUrl` is the tab URL reduced by [pageUrl.ts](../src/pages/content/components/iframe/pageUrl.ts) to origin + path + the first `q`, `v`, `id` and `search` params. Other params, the hash and credentials can hold tokens, and the web app ignores them when it builds the page ID, so they are never sent. The kept params must cover `specialParams` in the web app's `src/common/lib/url/parser.ts`: when adding one there, release the extension first, or the panel shows a different page's comments.
- `referrerPolicy="strict-origin"` keeps the full URL out of the `Referer` header even when the host page sets a lax policy such as `unsafe-url`.
- `key={pageUrl}` forces React to unmount/remount the `<iframe>` element when the page changes. This is the cheapest way to guarantee a clean reload — `src=` reassignment can leave the old document loaded under some browser conditions, and history-state pollution becomes possible. (See commit `5932faf` "Optimize iframe URL reload performance" for the prior tradeoff.) Hash-only and dropped-param changes keep the loaded iframe, so a half-written comment survives them.
- Local `loading` state shows a spinner ([loading.tsx](../src/pages/content/components/iframe/loading.tsx)) above the iframe until `onLoad` fires. The iframe itself is never hidden: it may have to take the keyboard focus before that. The spinner re-shows whenever `pageUrl` changes.

The speech bubble for a [comment on a selected sentence](#commenting-on-a-selected-sentence) has an iframe of its own, with `compose=1` instead of `controls=right`: the web app then shows only the comment form.

The iframe is **lazy-mounted**: `iframeRendered` is false on initial page load. The iframe doesn't exist until the user opens the panel for the first time after the page was loaded. This avoids a request to `commentarium.app` on every page navigation.

## Messaging

| Message | Way | Accepted when |
|---|---|---|
| `toggle` `{ url }` | worker → content script, `chrome.tabs.sendMessage` | always, only the extension can send there |
| `commentarium.bubbles.get` `{ url }` | content script → worker, `chrome.runtime.sendMessage` | `sender.id` is the extension's own. The answer is `hit` with comments, `miss`, `off` or `error` |
| `commentarium.bubbles.posted` `{ commentId }` | iframe → worker, `onMessageExternal` | `sender.origin` is the web app and `sender.url` one of our iframes. The page is taken from that URL, never from the message |
| `commentarium.bubbles.posted` `{ pageUrl, comment }` | worker → content script, `chrome.tabs.sendMessage` | the tab still shows that page, with on-page comments on |
| `commentarium.auth.*` | web app → worker, `onMessageExternal` | see [auth.md](auth.md#channel--sender-gating) |
| `commentarium.frame.ready`, `commentarium.frame.focusAnchor` `{ anchor }` | iframe → page, `postMessage` | `isTrusted`, the web app's origin, and `source` is our own iframe. The one in the speech bubble only sends `ready` |
| `commentarium.host.compose` `{ anchor }`, `commentarium.host.anchorMissing` | page → iframe, `postMessage` | the web app checks origin, source and shape, and posts nothing without the user |

The two `postMessage` rows are the bridge ([panel/bridge.ts](../src/pages/content/components/panel/bridge.ts)): `compose` puts a selected sentence into the comment form, in the panel or in the speech bubble, as soon as the iframe is `ready`; `focusAnchor` scrolls to a quote that was clicked in the panel. The web app's side is described in `docs/frontend.md` ("Quotes and the host bridge") of its repo.

**The page's own scripts can read and forge everything on the bridge.** So it carries nothing private, and above all not that the user has posted a comment: a page would learn which comment its visitor wrote. "Posted" travels only over the extension's own channel.

## On-page comments

On a page people have commented on, a small creature stands by each quoted sentence and says what was written about it. Comments on the page as a whole look over the edge of a box or a picture. The pink one in the bottom left corner, the keeper, says how many comments there are and has the switches. The code calls all of this *bubbles*, after what the creatures speak in.

It starts in [bubbles/layer.tsx](../src/pages/content/components/bubbles/layer.tsx) (what to show, and which words it is about) and goes on in `stage.tsx` and `director.ts` (where everyone stands, and who speaks). Those two are a chunk of their own that most pages never load.

### Which pages, and when

The server must not learn which pages people visit. So the worker downloads a list of hashed IDs of all pages that ever received a comment, and compares on the device. Only for a page on the list does it ask for the comments, which sends the page's address (trimmed by `toPageUrl()`, without cookies).

- **The list** is kept in `chrome.storage.local`. A page view that finds it too old (6 hours, set by the server) starts a new download and goes on with the old one; a timer would need the `alarms` permission. After a failed download the next try is 10 minutes later. Where on-page comments are off everywhere there is no download at all.
- **Local addresses never count as listed**: IP addresses, `localhost`, names without a dot and endings such as `.local`. The panel works there, and posting still shows the new creature until the next load.
- **A page stays on it for good**, also when its comments were deleted or hidden. A page that has just got its first comment is missing from it for some hours.
- **The comments** (at most 100, cut at 280 characters; the panel has the rest) are asked for once per page view, and again when on-page comments are switched back on, but never before the tab is visible. Whatever changes after that shows on the next load, also when a comment is hidden after reports or the server switches everything off.
- **The server's `config`** comes with the list and with the comments: how many speak by themselves, how many comments on the whole page get a creature, whether a selection can be commented on (`selectionEnabled`), and whether comments are shown on pages at all (`enabled`). `enabled: false` is the kill switch, see `docs/development.md` in the web repo. Until its next list download, an install still asks about listed pages and gets nothing back.
- **After a comment was posted**, in the panel or in the speech bubble, and on-page comments are on for that site, the worker reads the page's comments once more, whether the page is on the list or not, and sends the new one to the tab. A reply doesn't count.

The content script never fetches. Its requests would come from the page's origin and fall under the page's CSP.

### Finding the words again

A quote is stored as its text, up to 32 characters on either side, and the position of its element. [anchor.ts](../src/pages/content/components/bubbles/anchor.ts) looks for that exact text in what is visible on the page:

1. The place where most of the text around it is the same.
2. Among equals, the one in the element at the stored position, or else the first.

There is no approximate match. When the sentence has been edited or is gone, the comment has no creature and can only be read in the panel. Comments that resolve to the same range share a sentence, and one marker.

The page's text is read only when there is a quote to look for: on a page with quoted comments, again after the page has changed (never more than 5% of the time), after a selection of 3 to 300 characters, and after a click on a quote in the panel. To place the creatures only the position of the text is measured. A page without comments is not even watched for changes until the panel or the form in the speech bubble is opened.

### Commenting on a selected sentence

Whoever selects 3 to 300 characters is asked for a comment by a creature without a color ([selectionButton.tsx](../src/pages/content/components/bubbles/selectionButton.tsx)). Clicked, its bubble grows, and the comment is written in there ([composer.tsx](../src/pages/content/components/bubbles/composer.tsx)). While the panel is open, the quote goes to the form in the panel instead.

- **The form is the web app's, in an iframe.** The page gets every key that is pressed in a field of ours, also in a closed shadow root. Signing in and posting work as in the panel, and the worker sends the new comment to the tab in the same way.
- **Only the reader closes it**, with its close button, which also drops the draft. Otherwise it goes only when on-page comments are switched off. A new address does not close it, for some sites change theirs while the reader scrolls: the draft stays with the page it was begun on. After posting it says so and stays: a page would notice a bubble that closes without a click, and learn that its visitor wrote the new comment.
- **It stays where it was opened** in the window while the page scrolls, so that a draft is never out of sight. Nobody asks about another selection meanwhile, unless the panel is open. The panel lies over it, so it moves to the side of that.

### On someone else's page

- **The page's own elements are never changed.** Sentences are marked with the CSS Custom Highlight API, and the creatures are in a closed shadow root on `<html>`. That is styled by a constructed style sheet, and the font comes as bytes from the bundle, because the page's CSP could forbid a `<style>` or a request.
- **No creature covers words, links or buttons**, and neither does a bubble that opens by itself. Where there is no room they are smaller, fewer (`+3`) or on the other side, or say "…" until they are asked.
- **They scroll with the page without a script**, in boxes that lie over the parts of the page that scroll. Moving them in a scroll event would always be a frame late.
- **A page can't switch anything.** Every setting that outlasts the page view needs a real click on something that has been in full sight, and not shrunk, for half a second (`SeenButton`); otherwise the browser asks. The panel's menu exists only while the panel is open.
- **We stay out of what is copied from the page, and out of the site's figures.** Select all takes only the words of a bubble that is in use, not the others. And bubbles begin as a speck, because Chrome would otherwise count them in its loading time.
- **We give a page no direct sign that its visitor has just posted.** It can read the highlights, measure its own layout, search for text and look up what is under a point. So until the next load a new comment gets no highlight and joins nobody, no one else moves for it, and its elements are `inert`; `director.ts` handles clicks on it by their coordinates. The creatures' chunk is loaded with the form, in the panel or in the bubble, not with the first comment. `posted.test.tsx` holds all that. It is a limit, not a guarantee: a new comment makes us measure everyone's place again, and a page that provokes and watches for that can work out what has happened. It could learn as much from the public API, by looking for new comments while the panel or the form is open.

What a page can do: see that the extension is there, whether the panel is open and which sentences are marked, and remove or cover our elements. The panel's header is in the page's DOM, so a script can also close the panel or drag it, and where it was dragged to is stored.

Accepted: with the panel open, the reader's own creature often finds only a narrow margin and says "…" until it is clicked. A click on its words over a link of the page is swallowed, which a page could notice.

### Settings

"Off on this site", "off everywhere", "quiet", "no comment button on selected text" and whether the keeper has introduced itself are in `chrome.storage.local`, and every open tab follows a change at once. Until they have been read they count as off, because an address that was sent can't be taken back. A tab that was open while Chrome updated the extension can't save them any more; whoever tries is told to reload the page. "Quiet" only puts the creatures to sleep: addresses of listed pages are still sent. The comment button has its switch in the panel's menu, for all sites at once; without it a sentence can't be quoted.

## The welcome page

[welcome.ts](../src/pages/background/welcome.ts) opens [public/welcome.html](../public/welcome.html) on install, and once for everyone who updates from 0.3 or older: 0.4.0 was the first to send an address without the panel being opened, and nobody should have to find that out by themselves. The page has no script and makes no request. No test ties its text to the code. When what is sent, or the name of a button or switch changes, change it there, in the web app's privacy policy and in [console/README.md](../console/README.md) too.

## Auth broker (service worker)

The iframe (running on `commentarium.app`) talks to the SW via `chrome.runtime.sendMessage(EXT_ID, …)` to authenticate. This is the **`onMessageExternal` channel** — different API, different listener, different sender semantics from `onMessage`. Only "posted" (see [Messaging](#messaging)) uses it as well, with a listener of its own.

The SW is a *thin token vendor*: it holds Firebase Auth state via the [`firebase/auth/web-extension`](https://firebase.google.com/docs/auth/web/manage-users#web-extension) build and hands out ID tokens. It does **not** write cookies and does **not** call `/api/login` — the iframe (1st-party `commentarium.app` context, even when embedded) does that itself, and the server writes the partitioned (CHIPS) session cookie.

The full broker contract — sender gating, op surface, Google sign-in flow (`launchWebAuthFlow` + state check + error code taxonomy), sign-out cleanup contract, Cloud Console setup, and the `VITE_EXTENSION_KEY` dual-role caveat — lives in [docs/auth.md](auth.md).

For the design rationale, see the two posts:

- [From chrome.cookies to CHIPS](https://zeikar.dev/blog/from-chrome-cookies-to-chips/) — why the SW vends ID tokens instead of writing cookies itself.
- [From getAuthToken to launchWebAuthFlow](https://zeikar.dev/blog/from-getauthtoken-to-launchwebauthflow/) — why the Google sign-in flow uses `launchWebAuthFlow` for reliable cancel detection.

## Permissions

Manifest declares exactly three ([manifest.ts](../manifest.ts)):

| Permission | Used for |
|---|---|
| `activeTab` | The tab's address when the toolbar button is clicked, which goes into `toggle` |
| `identity` | `chrome.identity.launchWebAuthFlow` (+ `getRedirectURL`, `clearAllCachedAuthTokens`) for the Google sign-in flow — see [docs/auth.md](auth.md) |
| `storage` | `chrome.storage.local`: the place of the panel, the on-page comment settings and the page list. Not the sign-in: `firebase/auth/web-extension` keeps that in the extension's IndexedDB, where it survives an SW restart |

No `host_permissions`. The content script's `matches: ["http://*/*", "https://*/*"]` is what grants page access for the panel and the creatures — `file://`, `ftp://`, and other non-web schemes are intentionally out of scope. The SW needs none for its two GETs to the web app (`/api/bubbles/pages` and `/api/bubbles?url=`): they are public, go out without credentials, and the server allows any origin to read them. The browser writes the partitioned session cookie via `Set-Cookie: ...; Partitioned` from `commentarium.app`'s server.

`externally_connectable.matches: ["https://commentarium.app/*"]` is what locks the auth broker channel down to the webapp. A dev build can have a [local web app](development.md#with-a-local-web-app) there instead.

Min Chrome version: `114` (when CHIPS — the `Partitioned` cookie attribute — reached stable).

## File map

```
src/
├── pages/
│   ├── webOrigin.ts                  # the web app's address, one place for all
│   ├── background/
│   │   ├── index.ts                  # service worker entry — toolbar button; imports auth, bubbles and welcome
│   │   ├── auth.ts                   # auth broker — onMessageExternal listener + 5 op handlers
│   │   ├── firebase.ts               # Firebase web-extension Auth init
│   │   ├── bubbles/                  # page list, comments of a page, "posted" relay
│   │   └── welcome.ts                # opens public/welcome.html
│   └── content/
│       ├── index.ts                  # entry: dynamic-imports the panel
│       ├── style.scss                # panel styles, colors of the marked sentences
│       └── components/
│           ├── panel/
│           │   ├── index.tsx         # createRoot bootstrap (called via dynamic import)
│           │   ├── app.tsx           # panel state, navigation, message listeners
│           │   ├── bridge.ts         # postMessage to and from the iframe
│           │   ├── header.tsx        # close button, settingsMenu.tsx, drag area
│           │   └── geometry.ts       # where the panel is
│           ├── iframe/
│           │   ├── index.tsx         # iframe + loading wrapper
│           │   ├── pageUrl.ts        # trims the tab URL to what the server needs
│           │   └── loading.tsx       # spinner
│           └── bubbles/              # on-page comments; start with layer.tsx
├── assets/style/theme.scss           # shared SCSS (currently a single placeholder rule)
└── global.d.ts                       # virtual:reload-on-update-* + asset module decls

public/                                # copied as is: icons, welcome.html, the creatures' font
manifest.ts                            # generated → dist/manifest.json by vite plugin
manifest.test.ts                       # pins manifest shape (CHIPS contract regression guard)
vite.config.ts                         # input map + custom plugins (manifest, HMR, dynamic-import)
test-utils/vitest.setup.ts             # chrome.runtime + chrome.identity + chrome.storage + chrome.cookies mocks
utils/plugins/                         # boilerplate vite plugins — leave alone
utils/reload/                          # boilerplate HMR reload server — leave alone
```
