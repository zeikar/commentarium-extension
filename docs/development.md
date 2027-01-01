# Development

Build, load, iterate. The boilerplate handles most of this; the notes below are the parts you'll actually trip over.

## Setup

```bash
npm install
cp .env.example .env.local
# fill in real Firebase web SDK config + Web-application OAuth client_id, or
# use placeholder strings if you only need to verify build / test
```

`npm run build` calls `buildManifest(env)` from [manifest.ts](../manifest.ts), which throws if `VITE_GOOGLE_OAUTH_WEB_CLIENT_ID` is missing. The four `VITE_FIREBASE_*` keys are validated at SW startup by [firebase.ts](../src/pages/background/firebase.ts). Placeholder strings work for typecheck / build / test only — any artifact you intend to load or publish needs the real values, or Google sign-in fails at runtime (`redirect_uri_mismatch` from Cloud Console, `auth/invalid-api-key` from Firebase). `.env.local` is gitignored; CI sources these public config values from repo Variables (see [build-zip.yml](../.github/workflows/build-zip.yml)).

Node 22.22.2 or later is required (24.15+ and 26+ also work; see `engines.node` in `package.json`). The floor comes from jsdom: on an older 22.x the tests do not start. CI runs on the latest Node 22.

`package.json` overrides `@grpc/grpc-js` because Firestore 4.17 pins a vulnerable version. The extension only uses Firebase Auth, so gRPC never reaches the bundle; drop the override when moving to a Firebase release that ships a patched version.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the HMR reload websocket server **and** runs `vite build --watch` with `__DEV__=true`. Output is `dist/`, rebuilt on every save. |
| `npm run build` | One-shot production build. Runs `tsc --noEmit` first, so type errors fail the build. |
| `npm run build:watch` | Watch-mode build only (no reload server). Rarely needed directly. |
| `npm run build:hmr` | Builds the HMR reload server and client (`utils/reload/...`) once. `dev` runs this before starting the watcher; `wss` needs it to have run. |
| `npm run wss` | Starts the HMR reload websocket server only. Useful if you want to point a separate watcher at it. |

## Loading the extension

1. `npm run dev` (or `npm run build`).
2. Chrome → `chrome://extensions` → enable **Developer mode**.
3. **Load unpacked** → select the `dist/` folder.
4. Pin the extension to the toolbar (puzzle-piece menu).
5. Click the icon on any page — the panel should slide in from the right with `commentarium.app/comments?url=…` loaded in the iframe (the local one if you [set that](#with-a-local-web-app)).

A welcome page opens in a tab the first time.

## Working on on-page comments

Any build, `npm run dev` included, talks to the real `commentarium.app`, unless you [point it at a local web app](#with-a-local-web-app).

The worker downloads the list of pages with comments only every 6 hours. To get a new one with the next page view, open the worker's console (`chrome://extensions` → "service worker") and run:

```js
chrome.storage.local.remove("commentarium.bubbles.list")
```

The server caches it as well, so a page can take about another hour to be on it.

[page-hash.vectors.json](../src/pages/background/bubbles/page-hash.vectors.json) must stay identical to the file of the same name in the web repo (`src/backend/lib/bubbles/`). Both repos test against it that they give a page the same ID and hash; when they don't, its comments are not found. Change `pageId.ts` or `pageHash.ts` only together with the web app.

## With a local web app

To try a change in both repos together, or to post without touching production. Add to `.env.local` and rebuild:

```bash
VITE_WEB_ORIGIN=http://localhost:3000          # an origin only, no "/" at the end
VITE_AUTH_EMULATOR_URL=http://localhost:9099   # only if the web app uses the emulators
VITE_EXTENSION_KEY=...                         # see docs/auth.md
```

Without `VITE_EXTENSION_KEY`, start the web app with `NEXT_PUBLIC_COMMENTARIUM_EXTENSION_ID=<the ID at chrome://extensions>` instead. In the web repo, with the emulators:

```bash
npm run emulator
FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 FIRESTORE_EMULATOR_HOST=localhost:8080 npm run dev
```

- **Set both sides or neither.** A plain `npm run dev` of the web app uses the Firebase project in its `.env.local`, and the extension's sign-in has to come from the same one.
- **Chrome asks once per site** whether it may reach your local network. Until you allow it, the iframe shows an error page.
- **With the emulators, sign in anonymously.** They don't take the token that Google returns. Google sign-in needs the real Firebase project, and so does "Account Settings" in the iframe: the page it opens signs in with the web app's own Firebase client, which doesn't know the emulators.
- After you change the address, reload the extension, and remove the stored page list as above: it is still the other server's.

`npm run build:release` empties all three, so none of this can get into the store's zip.

## HMR — what reloads automatically vs. what doesn't

The boilerplate's reload system (under `utils/reload/`) covers most of the custom surface, but Chrome extensions have hard limits on what can hot-reload.

| Change | Reload behavior |
|---|---|
| Edit a content-script React component (e.g. `panel/app.tsx`) | Auto-refresh: the page reloads and the new code mounts. |
| Edit `content/style.scss` | Auto-reload — but the CSS filename is fingerprinted (`contentStyle<KEY>.chunk.css`), so the manifest is also rebuilt and the extension reloads. |
| Edit `background/index.ts` | The service worker reloads. Existing tabs keep their old content script — to test, reload the tab. |
| Edit `manifest.ts` | **Manual**: go to `chrome://extensions` and click the reload icon on the extension. The manifest itself can't hot-reload. |
| Add a new permission to `manifest.ts` | Same as above — and Chrome may also require re-acceptance of permission warnings. |
| Edit `vite.config.ts` or `utils/plugins/*` | Restart `npm run dev`. |

If something looks wrong after a code change, the order to try is: (1) reload the page, (2) reload the extension at `chrome://extensions`, (3) restart `npm run dev`.

## Project conventions

### Path aliases

Defined in [vite.config.ts](../vite.config.ts):

| Alias | Resolves to |
|---|---|
| `@src` | `src/` |
| `@assets` | `src/assets/` |
| `@pages` | `src/pages/` |

Use these in imports rather than relative `../../../` chains.

### Content script can't import modules

Chrome extensions don't load content scripts as ES modules. The workaround is in [src/pages/content/index.ts](../src/pages/content/index.ts):

```ts
import("./components/panel");  // dynamic import — bundled into a single chunk
```

Every dynamic import is a chunk of its own, so the ones inside the panel are for what most pages never need: the creatures (`import("./stage")` in [bubbles/layer.tsx](../src/pages/content/components/bubbles/layer.tsx)) are only loaded on a page with comments, or with the panel, or the form in the speech bubble, so that the page can't tell from it when its visitor writes the first one. The ones that offer to comment on a selected sentence and hold the form for it (`import("./selectionButton")`, `import("./composer")`) come with the first such selection. `utils/plugins/custom-dynamic-import.ts` keeps Vite's helper for such imports out of the entry, which would get an `export` from it and not run at all.

### CSS cache invalidation

The content-script CSS is emitted as `assets/css/contentStyle<KEY>.chunk.css` where `<KEY>` is regenerated on every build (timestamp-based — see [vite.config.ts:80-88](../vite.config.ts#L80-L88)). The `<KEY>` is also injected into the manifest's `content_scripts[].css` field by `utils/plugins/make-manifest.ts`. This is the boilerplate's workaround for Chrome's aggressive CSS caching across extension reloads. Don't try to "stabilize" the filename.

## Tests

```bash
npm test              # vitest run — one-shot, what CI runs
npm run test:watch    # vitest watch mode
```

Vitest 4 + jsdom + `@testing-library/react`. The chrome-runtime mock lives in [test-utils/vitest.setup.ts](../test-utils/vitest.setup.ts) — it stubs `chrome.runtime.onMessage.{addListener, removeListener}` and `chrome.runtime.onMessageExternal.{addListener, removeListener}` with `vi.fn()` spies, plus mocks for `chrome.identity` and `chrome.storage.local` (and `chrome.cookies.*`, kept around as regression guards even though no production code path uses them anymore). Helpers `dispatchChromeMessage(msg, sender)` and `dispatchExternalMessage(msg, sender)` synthesize runtime messages into the captured listeners. Extend this file (don't recreate the chrome global per test) when you need broader chrome surface.

Coverage today:
- [panel/app.test.tsx](../src/pages/content/components/panel/app.test.tsx) pins core rule #6 from CLAUDE.md (the panel's message listener registers exactly once and doesn't re-register on `shown` toggles), and that the panel follows navigation and hands over quotes.
- [auth.test.ts](../src/pages/background/auth.test.ts) covers every broker op: sign-in (Google + anonymous), refresh-session (happy + user-gone + best-effort cleanup), sign-out (with seeded `partitionRegistry:` red guard so a regression that re-introduces the cookie path fails loudly), and the handoff `getIdToken`. Plus the sender-gate suite — origin / namespace prefix / `pathAllowedForType` / one-listener invariant.
- [manifest.test.ts](../manifest.test.ts) pins the manifest's CHIPS-contract shape: no hardcoded `key`, env-driven key when `VITE_EXTENSION_KEY` is set, no `host_permissions`, no `cookies` permission, exact `permissions` triplet, `minimum_chrome_version: "114"`, `externally_connectable` pinned to `commentarium.app/*`. Also the store name and Chrome's length limits.
- [iframe/pageUrl.test.ts](../src/pages/content/components/iframe/pageUrl.test.ts) and [iframe/index.test.tsx](../src/pages/content/components/iframe/index.test.tsx) check that the trimmed URL resolves to the same page ID as the full one (against a copy of the web app's `parseUrl`), and that the iframe reloads only when the page changes.

- [background/bubbles/index.test.ts](../src/pages/background/bubbles/index.test.ts) pins the privacy promises: which requests are made and when, and that nothing is sent for a page that is not on the list. [firebase.test.ts](../src/pages/background/firebase.test.ts) adds that a page view doesn't send the user's sign-in to Google.
- `src/pages/content/components/bubbles/*.test.*` cover what is on the page itself. jsdom has no layout, so [fakePage.tsx](../src/pages/content/components/bubbles/fakePage.tsx) stands in for one, and the placement tests run on random pages ([randomPage.ts](../src/pages/content/components/bubbles/randomPage.ts)). [posted.test.tsx](../src/pages/content/components/bubbles/posted.test.tsx) checks that a page gets no direct sign that its visitor has posted.

The tests can't see how anything looks, nor the real web app. For that, rebuild, reload the unpacked extension at `chrome://extensions` and try it on a real page, or go through the [release checklist](#release-checklist).

## Release checklist

About 15 minutes, against production, before `npm version`. Deploy the web app first if it changed too. It has to answer to every parameter of the [iframe address](architecture.md#the-iframe-wrapper), and can't be rolled back to before it did: without `controls=right` our buttons lie over "Sign in", and without `compose=1` all of the comments page is squeezed into the speech bubble. Put `VITE_EXTENSION_KEY` in `.env.local` (the deployed web app only talks to the production ID) and leave `VITE_WEB_ORIGIN` and `VITE_AUTH_EMULATOR_URL` empty, run `npm run build` and load `dist/` in a new Chrome profile. You need an article with comments on a sentence, two of them on the same one, and one on the page as a whole. Change production data only by using the product.

1. Loading `dist/` opens the welcome page. Its text is true for this version, and so are the privacy policy and the [store answers](../console/README.md#privacy-disclosures).
2. On the article, creatures stand by the marked sentences, two by the one with two comments. One looks over an edge, and the keeper is at the bottom left. A click opens and closes a bubble.
3. Resize and scroll: they stay with their sentences and cover no words.
4. `github.com` (strict CSP, no full page loads) and an `http://` page show creatures too; post a comment if there is none. On GitHub, go to another page: they go, and an open panel follows.
5. Open the worker's Network tab, then load pages. The article causes one `/api/bubbles?url=` request, a page without comments none. Only look there: a page that ever had a comment stays on the list.
6. Click the keeper, then "Everywhere": the creatures go in a second open tab too. Turn them back on with the gear in the panel.
7. Close the panel, select a sentence on the article and click "Comment": the bubble shows the quote and the nearby text, and you can type at once. Sign in with Google there and post it: the bubble says so, and your creature appears without a reload. With the panel open, "Comment" puts the quote into the form there. Switch "Comment button on selected text" off with the gear in the panel: nobody asks about a selection any more.
8. Click the quote in the panel: the page scrolls to the sentence. Reload: your creature is still there.
9. If you have three more Google accounts, report the comment from each and reload: its creature is gone. Otherwise delete it, with the same result. Delete your other test comments.
10. The worker's console shows no errors.
11. `npm run build:release` exits 0, and `dist/manifest.json` has no `key` and only `https://commentarium.app/*` under `externally_connectable`.

## Releases

Cutting a release is one command.

```bash
npm version patch   # bumps package.json, commits, tags vX.Y.Z, and (postversion) pushes with --follow-tags
```

`npm version` keeps `package.json` (read by [manifest.ts](../manifest.ts)) and the git tag atomically in sync. The store summary is `description` in `package.json`; the store name is `DISPLAY_NAME` in `manifest.ts`. The `postversion` script pushes the commit and tag; the `v*` tag push then drives [.github/workflows/build-zip.yml](../.github/workflows/build-zip.yml), which runs `build:release` + `npm test` and — only on a tag — publishes a GitHub Release with auto-generated notes and the zipped `dist/` attached.

The one remaining manual step is uploading that zip to the Chrome Web Store (no auto-publish; that would require storing CWS API credentials). Grab it from the GitHub Release assets or rebuild locally. The listing text, images and privacy answers live in [console/](../console/README.md); update the dashboard from there.

`build:release` (not plain `build`) is what the Web Store artifact must go through — it scrubs `VITE_EXTENSION_KEY`, `VITE_WEB_ORIGIN` and `VITE_AUTH_EMULATOR_URL` via `cross-env` so a dev's `.env.local` cannot accidentally bake the unpacked-dev key or a local address into the release.
