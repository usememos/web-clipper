# Store artwork sources

Run `pnpm store:preview`. Open `/tools/store/artboards.html?art=selection` on port 5174. This separate workspace stays out of the shipped extension and does not require OAuth configuration.

The frames import the production `App` and `ClipHistory` components. `ui.tsx` supplies a local browser API fake and the original sample writing in `fixtures.ts`. It does not contact a Memos server or save real data. The person, article, and `.example` destinations are fictional. `/tools/store/ui.html` is the popup alone; `?view=history` and `?view=options` show those pages, the options page with a sample direct connection, for checking UI changes. On the options page, `?connect=<error kind>` (such as `unsupported-version`, `unauthorized` or `unreachable`) is a first run whose direct connection fails that way. `?account=unsupported`, `invalid` or `error` is a signed-in usememos.com account whose saved destination is in that state. On the popup, `?state=signed-out`, `disconnected`, `unsupported` or `error` (a save the server refuses) shows its other states.

## Export

Wait for the interface and fonts to render. Capture the indicated rectangle from the artboard’s top-left corner as an opaque JPEG, at a device scale of 1 and with the light color scheme. The popup’s editor takes focus when it opens: for the selection and marquee images, blur it first so the picture carries no text caret. Fixed artboards prevent focus-triggered page scrolling from moving the composition.

| Query | Rectangle | Output in `assets/store/` |
| --- | --- | --- |
| `?art=selection` | 1280 × 800 | `screenshot-01-selection.jpg` |
| `?art=review` | 1280 × 800 | `screenshot-02-review.jpg` |
| `?art=history` | 1280 × 800 | `screenshot-03-history.jpg` |
| `?art=small` | 440 × 280 | `promo-small.jpg` |
| `?art=marquee` | 1400 × 560 | `promo-marquee.jpg` |

For the review image, edit the real “Memo content” textbox to the `memoContent` fixture, then open the “Visibility: Only me” menu. Wait for the menu to finish opening before capturing. Other views need no interaction.

`pnpm brand:generate` writes `assets/store/store-icon.png` alongside `public/icons/icon-128.png`; the two are identical. Refresh `store-assets.zip` afterwards.

Open `/tools/store/gallery.html` for a contact sheet; capture 1280 × 800 as `assets/store/preview.jpg`. It is for review, not upload. `assets/store/store-assets.zip` contains the six upload files only.

Check this workspace with `pnpm exec tsc -p tools/store/tsconfig.json` and `pnpm exec vite build --config tools/store/vite.config.ts`. Build output goes to ignored `tmp/store-preview/`.

## Brand

Official SVGs live in `assets/brand/`; their geometry, lettering, viewBoxes, and proportions are preserved. Artwork lockups use `lockup.svg` at a minimum width of 145 px, including canvas padding. Embedded extension headers keep their compact 24 or 30 px height. Only the supplied lettering uses Source Serif 4 at weight 550. Other text uses the system interface font, matching the extension. Warm white and ink follow the extension UI; amber indicates selected text.
