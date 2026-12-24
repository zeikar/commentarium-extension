# Chrome Web Store listing

Everything entered by hand in the [developer dashboard](https://chrome.google.com/webstore/devconsole). Update this folder together with the listing.

## Name and summary

These come from the uploaded zip, not the dashboard: the name is `DISPLAY_NAME` in [manifest.ts](../manifest.ts), the summary is `description` in [package.json](../package.json).

## Description

```
See what people wrote about a web page, on the page itself.

Small creatures stand by the sentences people commented on. A couple of them speak up when you get there. The others sleep until you click them.

• Click a creature to read its comment
• Select a sentence to comment on it. Your own creature then stands there, for everyone who has Commentarium
• Click the Commentarium icon to open the panel, with all comments, replies, votes and a rating for the page
• Sign in with Google, or join anonymously in one click
• Works on news, docs, videos and blogs

Too much company? Click the pink creature in the bottom left corner. It sends everyone to sleep, or hides them on one site or everywhere.

What is sent: when you open a page that people have commented on, its address goes to commentarium.app by itself, so that the comments can appear. The extension finds out on your device which pages those are, from a list it downloads. The address of any other page is only sent while the panel is open. Where you hide the creatures, no address is sent by itself.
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

Comments in the screenshots are demo data. These show only the panel. Before 0.4.0 goes to the store, new ones are needed: the first should show creatures on a page, and one the button on a selected sentence.

## Privacy disclosures

What to enter in the dashboard's privacy form. Keep it, the [privacy policy](https://commentarium.app/privacy-policy) and [welcome.html](../public/welcome.html) in line with what the extension sends; [docs/architecture.md](../docs/architecture.md#which-pages-and-when) says how that works. The new policy has to be online before a version that needs it is submitted.

**Single purpose**

```
Read and write comments and ratings about the web page you are on, on the page itself and in a side panel.
```

**Permission justifications** (0.4.0 adds no permission, but `storage` and host access are used for more than before)

| Field | Answer |
|---|---|
| `activeTab` | When the user clicks the toolbar button, the extension reads the address of that tab, to open the panel with the comments of that page. |
| `identity` | Sign-in with Google (chrome.identity.launchWebAuthFlow), when the user chooses it, and sign-out. |
| `storage` | Keeps on the device: the position of the panel, the on/off settings, and the downloaded list of pages that have comments. |
| Host access (content script on all http and https pages) | Comments can be about any web page, so the panel and the comments on the page have to work on all of them. The extension reads a page's text on the device, to find the sentences people have quoted or the one the user selects. Page text is sent only as part of a comment the user posts. |
| Remote code | No. The panel shows commentarium.app in an iframe. Apart from that, the extension only downloads data: text, numbers and on/off values. |

**Data use**: tick these three and nothing else.

| Data | What it is, and when it is sent |
|---|---|
| Personally identifiable information | Name, email address and basic profile from Google, when the user signs in with it. |
| Web history | The address of a page, reduced to what [identifies the page](../docs/architecture.md#the-iframe-wrapper). It is sent **without any action of the user** when they open a page that is on the downloaded list of pages that have received comments, and on-page comments are on; a page stays on that list even if its comments were later deleted or hidden. It is also sent when the user opens the panel or moves to another page while it is open, once more after they post a comment while on-page comments are on, and again when they turn on-page comments back on while a listed page is open. |
| Website content | A sentence the user chooses to quote in a comment, up to 32 visible characters before and after it, and where it is on the page. The comment form shows the text before it is posted, and the user can remove the nearby text or all of it. |

**Certifications**: all three. Data is not sold, not used for anything but the single purpose, and not used to judge creditworthiness.
