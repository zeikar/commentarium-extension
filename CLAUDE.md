# CLAUDE.md

Brief orientation for agents/people new to this repo. See `docs/` for details.

## One-liner

Chrome extension (Manifest V3), the browser UI for the [commentarium](https://commentarium.app) web app. On every web page it mounts a sliding side panel that embeds `https://commentarium.app/comments?url=<trimmed-page-url>` in an iframe, and on pages with comments it shows them on the page itself: small creatures stand by the quoted sentences and speak (`bubbles` in the code).

Built on [chrome-extension-boilerplate-react-vite](https://github.com/Jonghakseo/chrome-extension-boilerplate-react-vite). The custom part is the background script and one content-script-mounted React app.

## Read these first

- [docs/architecture.md](docs/architecture.md) — what the extension actually does (messaging, sliding panel, iframe lifecycle, on-page comments and what a page can see of them)
- [docs/development.md](docs/development.md) — build / load-unpacked / HMR flow, release checklist
- [docs/auth.md](docs/auth.md) — the auth broker
- [console/README.md](console/README.md) — store listing and privacy answers

## Core rules (must)

1. **The custom code lives under `src/pages/content/components/`** ([panel/app.tsx](src/pages/content/components/panel/app.tsx), [iframe/index.tsx](src/pages/content/components/iframe/index.tsx), [bubbles/layer.tsx](src/pages/content/components/bubbles/layer.tsx)), `src/pages/background/` ([index.ts](src/pages/background/index.ts), [auth.ts](src/pages/background/auth.ts), [firebase.ts](src/pages/background/firebase.ts), [bubbles/](src/pages/background/bubbles/index.ts), [welcome.ts](src/pages/background/welcome.ts)) and [public/welcome.html](public/welcome.html). Everything else (vite plugins, HMR, manifest builder under `utils/`) is boilerplate — don't refactor it without a reason.
2. **Iframe target is `https://commentarium.app/comments?url=<encoded-page-url>&surface=extension&anchors=1&controls=right`** — see `frameAddress()` in [iframe/pageUrl.ts](src/pages/content/components/iframe/pageUrl.ts). The speech bubble that a comment on a selected sentence is written in ([bubbles/composer.tsx](src/pages/content/components/bubbles/composer.tsx)) has an iframe of its own, with `compose=1` instead of `controls=right`. The tab URL must go through `toPageUrl()` ([iframe/pageUrl.ts](src/pages/content/components/iframe/pageUrl.ts)) first: it drops everything the server does not need (other params, hash, credentials). Its kept params must cover `specialParams` in the web app's `src/common/lib/url/parser.ts`. Every write (comment, vote, rating, report) happens in an iframe, and so does all typing: the page could read the keys pressed in a field of ours.
3. **Three message channels**, each with its own check (table in [docs/architecture.md#messaging](docs/architecture.md#messaging)):
   - **Inside the extension**: `toggle` (toolbar button) and `commentarium.bubbles.posted` from the worker to the tab; `commentarium.bubbles.get` from the content script to the worker, which checks `sender.id`.
   - **Web app to worker**, `chrome.runtime.sendMessage(EXT_ID, …)` / `onMessageExternal`: `commentarium.auth.*` (five ops, [docs/auth.md](docs/auth.md)) and `commentarium.bubbles.posted`. Both check the sender's origin and URL, each in its own listener.
   - **Page and iframe**, `postMessage` ([panel/bridge.ts](src/pages/content/components/panel/bridge.ts)): checks `isTrusted`, origin and source. The page's scripts can still read and forge this one, so nothing private goes over it. **That the user has posted a comment travels only over the extension's channel, never through `postMessage`.**
4. **Permissions** are exactly three: `activeTab`, `identity`, `storage`. Identity for `chrome.identity.launchWebAuthFlow` (Google sign-in via OAuth implicit flow); storage for the place of the panel, the settings and the page list (Firebase Auth keeps the sign-in in IndexedDB, which needs no permission). No `host_permissions` — the SW's only requests to the web app are two public GETs without credentials (`/api/bubbles/pages`, `/api/bubbles?url=`), which the server lets any origin read. The content script must never fetch: it would do so as the host page, under its CSP. The iframe handles `/api/login` itself and the server writes the partitioned cookie. Content script `matches: ["http://*/*", "https://*/*"]` is what grants page access for the panel and the creatures — `file://`, `ftp://`, and other non-web schemes are intentionally out of scope.
5. **Iframe is lazy-mounted**: it does not exist in the DOM until the panel is opened for the first time. After that, `key={pageUrl}` is used to force-reload when the page changes (hash or dropped-param changes keep the iframe, and any half-written comment). Don't replace this with `src=` reassignment — see [iframe/index.tsx](src/pages/content/components/iframe/index.tsx) and the commit history for `5932faf`.
6. **Message-listener stability**: [panel/app.tsx](src/pages/content/components/panel/app.tsx) registers `chrome.runtime.onMessage` once on mount with empty deps, and reaches the latest state through refs and functional updates. Don't make the listener depend on state — it would re-register on every render and double-fire.
7. **Auth broker is a thin token vendor**: it returns `{ ok: true, idToken }` (signIn / refresh) or `{ idToken }` (handoff getIdToken) — and never writes cookies, never calls `/api/login`. Cleanup on the signed-out path is best-effort (`performSignOutCleanupBestEffort`) — don't unwrap it without understanding why; a transient cleanup throw must not suppress the `signedOut: true` signal to the iframe.
8. **Navigation is read in one place**: the Navigation API effect in [panel/app.tsx](src/pages/content/components/panel/app.tsx). The panel and the on-page comments both follow from there.
9. **On-page comments live on someone else's page** ([why](docs/architecture.md#on-someone-elses-page)):
   - Never change the page's own elements. Sentences are marked with CSS highlights, and [layer.tsx](src/pages/content/components/bubbles/layer.tsx) is the only one that writes them.
   - Give a page no direct sign that its visitor has just posted: no highlight, no message, no element that it can find, no movement of the others until the next load, and no bubble that closes by itself. That is a limit, not a guarantee.
   - A control that changes a setting is a `SeenButton`, so that no page can press it or trick the user into it.
10. **What is sent, and when, is a promise.** The privacy policy and the home page (`src/app/home.tsx`), both in the web repo, [public/welcome.html](public/welcome.html) and [console/README.md](console/README.md) say it to users; change them together with the code.

## Common pitfalls

- Content scripts can't use ES modules, so [content/index.ts](src/pages/content/index.ts) uses dynamic `import("./components/panel")` to load the React entry.
- The CSS is fingerprinted (`contentStyle<KEY>.chunk.css`) for cache invalidation — if you rename the entry, update the manifest match in [manifest.ts](manifest.ts) and the rollup output rule in [vite.config.ts](vite.config.ts).
- After editing [manifest.ts](manifest.ts) you must reload the extension at `chrome://extensions` (HMR doesn't cover the manifest).

## Code style

- **Language**: write all new comments and git commit messages in **English**.
- **File size**: aim for under ~500 lines per file.
- Match the existing terse style.

## Build / dev

```bash
npm install
npm run dev             # builds to dist/ in watch mode + reload server (load dist/ as unpacked)
npm run build           # tsc --noEmit && vite build
npm run build:release   # what the Web Store artifact must go through — scrubs the dev-only env (VITE_EXTENSION_KEY, VITE_WEB_ORIGIN, VITE_AUTH_EMULATOR_URL)
npm test                # vitest run
```

Details — including the Chrome "Load unpacked" flow, HMR caveats, and release-build flow — in [docs/development.md](docs/development.md).
