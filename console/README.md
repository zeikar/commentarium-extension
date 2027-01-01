# Chrome Web Store listing

Everything entered by hand in the [developer dashboard](https://chrome.google.com/webstore/devconsole). Update this folder together with the listing.

## Name and summary

These come from the uploaded zip, not the dashboard: the name is `DISPLAY_NAME` in [manifest.ts](../manifest.ts), the summary is `description` in [package.json](../package.json).

## Description

```
Comment on any web page, and see what others wrote, on the page itself.

Small creatures stand by the sentences people commented on. A couple of them speak up when you get there. The others sleep until you click them.

• Click a creature to read its comment
• Select a sentence and write your comment right there. Your own creature then stands there, for everyone who has Commentarium
• Click the Commentarium icon to open the panel, with all comments, replies, votes and a rating for the page
• Sign in with Google, or join anonymously in one click
• Works on news, docs, videos and blogs

Too much company? Click the pink creature in the bottom left corner. It sends everyone to sleep, or hides them on one site or everywhere. The gear in the panel turns off only the one that offers to comment on selected text.

What is sent: when you open a page that people have commented on, its address goes to commentarium.app by itself, so that the comments can appear. The extension finds out on your device which pages those are, from a list it downloads. The address of any other page is only sent while the panel is open, or when you click “Comment” on text you selected. Where you hide the creatures, no address is sent by itself.

Credits for the screenshots: photos by Agelaia (CC BY 4.0) and H. Osadnik (CC BY-SA 3.0), text from Wikipedia (CC BY-SA 4.0), films by the Blender Foundation (CC BY).
```

## Links

- Homepage: <https://commentarium.app/>
- Support: <https://github.com/zeikar/commentarium-extension/issues>

## Images

| Slot | File | Size |
|---|---|---|
| Store icon | [commentarium-logo-128.png](../public/commentarium-logo-128.png), the one in the zip | 128x128 |
| Screenshot 1 | [screenshot-1-creatures.png](screenshot-1-creatures.png) | 1280x800 |
| Screenshot 2 | [screenshot-2-select.png](screenshot-2-select.png) | 1280x800 |
| Screenshot 3 | [screenshot-3-yours.png](screenshot-3-yours.png) | 1280x800 |
| Screenshot 4 | [screenshot-4-anywhere.png](screenshot-4-anywhere.png) | 1280x800 |
| Screenshot 5 | [screenshot-5-quiet.png](screenshot-5-quiet.png) | 1280x800 |
| Small promo tile | [small-promo-tile.png](small-promo-tile.png) | 440x280 |
| Marquee promo tile | [marquee-promo-tile.png](marquee-promo-tile.png) | 1400x560 |

The screenshots show the real extension on saved copies of real pages. The comments are demo data. Take new ones when what they show changes. The licences of what is on the pages ask for the credits at the end of the description:

- 1: [Sourdough Bread Loaf](https://commons.wikimedia.org/wiki/File:Sourdough_Bread_Loaf.jpg) by Agelaia, CC BY 4.0
- 5: [Graphiurus spec](https://commons.wikimedia.org/wiki/File:Graphiurus_spec_-murinus-1.jpg) by H. Osadnik, CC BY-SA 3.0
- 1 and 5: text from Wikipedia, CC BY-SA 4.0
- 4: Big Buck Bunny and the other open films by the Blender Foundation, CC BY

The tiles are drawn in [small-promo-tile.html](small-promo-tile.html) and [marquee-promo-tile.html](marquee-promo-tile.html). Their creatures are copies and don't follow the extension's. To render them after a change, in this folder (macOS, Chrome, ImageMagick):

```bash
tile() {
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --user-data-dir="$(mktemp -d)" \
    --hide-scrollbars --force-device-scale-factor=4 --window-size=$2,$3 --screenshot="$PWD/$1.png" "file://$PWD/$1.html"
  magick $1.png -alpha off -resize $2x$3 -strip PNG24:$1.png
}
tile small-promo-tile 440 280
tile marquee-promo-tile 1400 560
```

The icon is drawn in [commentarium-logo.svg](../public/commentarium-logo.svg), and with fatter lines for small sizes in [commentarium-logo-small.svg](../public/commentarium-logo-small.svg). To render it after a change, in `public/`:

```bash
icon() {
  local page="$(mktemp -d)"
  echo "<style>body{margin:0}img{display:block;width:1024px}</style><img src='file://$PWD/$1.svg'>" > "$page/icon.html"
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --user-data-dir="$page/profile" \
    --hide-scrollbars --default-background-color=00000000 --window-size=1024,1024 --screenshot="$page/icon.png" "file://$page/icon.html"
  magick "$page/icon.png" -resize $2x$2 -strip PNG32:$3.png
}
icon commentarium-logo-small 32 commentarium-logo-32
icon commentarium-logo 48 commentarium-logo-48
icon commentarium-logo 128 commentarium-logo-128
icon commentarium-logo 800 ../console/commentarium-logo-800 # for other sites
```

The website has its own files, made from the same two drawings: in `public/logo/` the SVG and the 128px PNG, in `public/favicon/` 16px and 32px with the fatter lines and the 180px Apple touch icon on opaque `#2f64ff`, and `src/app/favicon.ico` with 48px, 32px and 16px.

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

**Data use**: tick these five and nothing else.

| Data | What it is, and when it is sent |
|---|---|
| Personally identifiable information | Name, email address and basic profile from Google, when the user signs in with it. |
| Authentication information | The sign-in token, when the user signs in with Google or joins anonymously. It is only used to sign them in to Commentarium. |
| Location | The IP address, which the dashboard counts as location. The server sees it with every request, and the privacy policy names it. The extension never asks for the device's position. |
| Web history | The address of a page, reduced to what [identifies the page](../docs/architecture.md#the-iframe-wrapper). It is sent **without any action of the user** when they open a page that is on the downloaded list of pages that have received comments, and on-page comments are on; a page stays on that list even if its comments were later deleted or hidden. It is also sent when the user opens the panel or moves to another page while it is open, when they click “Comment” on text they selected, once more after they post a comment while on-page comments are on, and again when they turn on-page comments back on while a listed page is open. |
| Website content | A sentence the user chooses to quote in a comment, up to 32 visible characters before and after it, and where it is on the page. The comment form shows the text before it is posted, and the user can remove the nearby text or all of it. |

**Certifications**: all three. Data is not sold, not used for anything but the single purpose, and not used to judge creditworthiness.
