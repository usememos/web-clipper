# Changelog

## [0.7.0](https://github.com/usememos/web-clipper/compare/v0.6.1...v0.7.0) (2026-11-29)

### Features

- Clear the saved-clips list from its page, after a confirmation. Your memos stay in Memos.
- Save from the popup's editor with Ctrl+Enter or Cmd+Enter. The editor takes focus when the popup opens.
- Save the clip template with Ctrl+Enter or Cmd+Enter, and show its preview and Save button before the placeholder reference.
- Move through the saved-clips list with the arrow keys, Home, and End.

### Improvements

- Run nothing in a page until you open the clipper there or save from it. The right-click save now loads its in-page part into the tab you clicked, instead of every page carrying it, and websites can no longer detect that the clipper is installed. Right-click saves also keep their formatting, images, and in-page confirmation on tabs that were open before the clipper was installed or updated.
- Name each visibility choice in the popup by who can see the memo, as Memos does: "Only me", "Space members", "Signed-in users", and "Everyone", under the heading "Who can see this?".
- List the direct connection first when choosing how to connect, marked Recommended; signing in with usememos.com follows as the second option.
- Accept a Memos address typed without `https://`, such as `memos.example.com`, when connecting directly, and submit the form with Enter. A missing or invalid value is reported under its own field.
- Show a failed direct connection with its fix as a button: check again, open the instance, or create a token.
- Confirm a disconnect in a dialog, and offer "Keep current connection" when you change a working one.
- Make the popup taller, so the editor keeps several lines beside a save error.
- Keep saved clips within a fixed share of the browser's extension storage, so a long history can never block sign-in or saving. When the history outgrows it, the oldest clips keep their title, source, date, and link to the memo, and give up the copy of their text kept in this browser.
- Show loading indicators only when a wait lasts longer than a moment, so a fast load never flashes one.
- Load a language chosen in settings only when it is needed, instead of reading all nine every time the clipper starts.
- Update the shared Memos design system to 26.11.26, the refreshed interface of Memos 26.11: flat controls with fine edges in place of shadows and a warmer light theme.
- Update the Memos Markdown editor to 26.11.7, which keeps text and the caret through Japanese and Korean input and keeps inline code when pasting a URL.
- Verify the API contract against the published 26.11 OpenAPI snapshot.

### Bug Fixes

- Save a relative link in a selection as its full address, so it still opens from the memo. This applies to selections saved from the popup and from the right-click menu.
- Keep comments out of the check for a save whose response was lost on Memos 26.11.2 and later, where the memo list includes comments.

## [0.6.1](https://github.com/usememos/web-clipper/compare/v0.6.0...v0.6.1) (2026-11-01)

### Improvements

- Explain a save that Memos 26.10 refuses for a usage limit, naming the memo's size and the instance's per-memo limit, or the memo count limit, instead of reporting an unexpected response. Rate-limited saves say how long to wait.
- Verify the API contract against the published 0.31 and 26.10 OpenAPI snapshots as well as the earlier 0.x series.
- Update the Memos Markdown editor to 26.10.30.

## [0.6.0](https://github.com/usememos/web-clipper/compare/v0.5.3...v0.6.0) (2026-10-30)

### Features

- Edit clips in the popup with the Memos Markdown editor. The memo stays visible as Markdown text with its syntax highlighted, and quoted clips stay editable.
- Let templates control quotation: `> {{content}}` quotes the captured content, and `{{content}}` keeps its original Markdown. The default template still quotes.

### Improvements

- Rebuild the popup, settings, and saved-clips pages on the shared Memos design system (`@usememos/ui`), with the system font, matching light and dark themes, visible keyboard focus, and tooltips on icon buttons.
- Show errors, warnings, and their fixes as consistent inline notices.
- Style the in-page save notice and the toolbar badge with the same design colors; the notice follows the system light or dark setting.

## [0.5.3](https://github.com/usememos/web-clipper/compare/v0.5.2...v0.5.3) (2026-10-21)

### Bug Fixes

- Preserve confirmed HTTP connections in Firefox instead of silently upgrading them to HTTPS.
- Show connected HTTP instances with an amber warning and clearer copy instead of an error notice.

## [0.5.1](https://github.com/usememos/web-clipper/compare/v0.5.0...v0.5.1) (2026-10-18)

### Improvements

- Use the official Memos bird icons and wordmark across the extension, with updated store graphics and localized descriptions.
- Match the default Space icon to Memos with the Astroid mark.

### Bug Fixes

- Accept current Memos calendar releases ending in `.0` and dated development builds such as `26.10.18-dev.3bea6df`.
- Show the detected server version when a connection is rejected as unsupported.
- Show a persistent access-token error in the popup, keep drafts editable, and disable saving until the connection is repaired.
- Validate saved tokens for both connection methods and stop showing a completed connection check when verification fails.

## [0.5.0](https://github.com/usememos/web-clipper/compare/v0.4.1...v0.5.0) (2026-10-15)

### Features

- Save clips to a Memos Space and optionally limit visibility to its members on Memos 0.31 or later. The popup remembers the last successful Space and visibility for each connection.

### Improvements

- Connect to Memos instances using the new unversioned `/api` routes while retaining support for older `/api/v1` instances.
- Recognize Memos calendar versions, including release candidates, when checking instance compatibility.
- Keep visibility descriptions on one line in the popup menu and show the Space title in saved-clip details.

### Bug Fixes

- Prevent duplicate context menu registration during extension startup.
- Show a failure message when a context menu quick save cannot complete.

## [0.4.1](https://github.com/usememos/web-clipper/compare/v0.4.0...v0.4.1) (2026-09-14)


### Bug Fixes

* **deps:** bump @xmldom/xmldom to 0.9.12 to clear audit findings ([ebbfff7](https://github.com/usememos/web-clipper/commit/ebbfff7a9cea8d104e9bf1ba44274428e5b62e49))
* skipping non-clipper visibilities ([aa31cb7](https://github.com/usememos/web-clipper/commit/aa31cb7e72b4976e37f4ae707351c8df9327297d))

## [0.4.0](https://github.com/usememos/web-clipper/compare/v0.3.0...v0.4.0) (2026-08-26)


### Features

* **capture:** extract page main content as Markdown ([b1b25ab](https://github.com/usememos/web-clipper/commit/b1b25ab7f069938245efe83fd94396da6d308b4b))
* **i18n:** add Russian and Korean locales ([28a1859](https://github.com/usememos/web-clipper/commit/28a18593c1fd08e3dd95ded60d63ab5754841917))

## [0.3.0](https://github.com/usememos/web-clipper/compare/v0.2.0...v0.3.0) (2026-07-29)


### Features

* **clips:** add local history and duplicate-save warning ([c27f1fe](https://github.com/usememos/web-clipper/commit/c27f1fecf44185d059dd819fed8fe16aa70d0d14))


### Bug Fixes

* publish verified Firefox downloads reliably ([84af3cc](https://github.com/usememos/web-clipper/commit/84af3ccbaf39bb1f0b2a4295b5b824f2257bfa96))
* **release:** publish complete assets before store submission ([e087d08](https://github.com/usememos/web-clipper/commit/e087d08410ec38b8dd0c687f8f324aea868bc33f))

## [0.2.0](https://github.com/usememos/web-clipper/compare/v0.1.0...v0.2.0) (2026-07-23)

### What's new

- Connect directly to a Memos instance with its URL and a personal access token—no usememos.com account required.
- Choose between usememos.com and a direct connection with a new guided setup experience.
- Customize how clipped content is formatted with reusable templates, placeholders, and a live preview.
- Use the extension in English, Chinese (Simplified and Traditional), French, German, Japanese, or Spanish.

### Improvements

- Connection details are validated before they are saved, with clearer guidance when something goes wrong.
- Access tokens and sign-in credentials receive stronger protection throughout connection and clipping.
- Visibility options are easier to read and explain who can see each memo.
