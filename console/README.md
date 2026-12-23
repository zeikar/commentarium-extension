# Chrome Web Store listing

Everything entered by hand in the [developer dashboard](https://chrome.google.com/webstore/devconsole). Update this folder together with the listing.

## Name and summary

These come from the uploaded zip, not the dashboard: the name is `DISPLAY_NAME` in [manifest.ts](../manifest.ts), the summary is `description` in [package.json](../package.json).

## Description

```
Add a comment section to any web page.

Click the Commentarium icon and a panel opens beside the page you're on. Read what others wrote, leave a rating, or post the first comment.

• Works on news, docs, videos and blogs
• Reply and vote on comments
• Sign in with Google, or join anonymously in one click
• Move and resize the panel to fit your screen
```

## Links

- Homepage: <https://commentarium.app/>
- Support: <https://github.com/zeikar/commentarium-extension/issues>

## Images

| Slot | File | Size |
|---|---|---|
| Screenshot 1 | [screenshot-1-write.png](screenshot-1-write.png) | 1280x800 |
| Screenshot 2 | [screenshot-2-video.png](screenshot-2-video.png) | 1280x800 |
| Screenshot 3 | [screenshot-3-article.png](screenshot-3-article.png) | 1280x800 |
| Small promo tile | [small-promo-tile.png](small-promo-tile.png) | 440x280 |
| Marquee promo tile | [marquee-promo-tile.png](marquee-promo-tile.png) | 1400x560 |

Comments in the screenshots are demo data.

## Privacy disclosures

Opening the panel sends the page address to `commentarium.app`, trimmed as described in [docs/architecture.md](../docs/architecture.md#the-iframe-wrapper). Data use is declared as "Personally identifiable information" (Google sign-in) and "Web history" (page address). Keep these answers and the [privacy policy](https://commentarium.app/privacy-policy) consistent with what the extension sends.
