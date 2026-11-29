# Chrome Web Store listing — Memos Web Clipper

Last updated: 2026-11-29. Version 0.6.1 is published on Chrome and Firefox: both public listings showed 0.6.1, updated 2026-11-01, when checked on 2026-11-28. See [the release record](docs/releases/0.6.1.md) for package hashes and verification. Version 0.7.0 is prepared locally and not yet submitted; see [its release record](docs/releases/0.7.0.md) for package hashes and verification, and [Next submission](#next-submission) for what it changes in the listing.

## Store listing

**Extension name:** Memos Web Clipper

**Short description** (matches the English manifest description):

Save pages, selections, and images to your memos from Chrome or Firefox, as Markdown with a link to the source.

**Detailed description:**

Save pages, selections, and images to your memos from Chrome or Firefox, as Markdown with a link to the source.

Review and edit a clip before saving. Choose its visibility and, on supported versions of Memos, a space. Keep a local history of clips saved from the popup, search previous saves, and open the source page or saved memo again.

Connect through usememos.com, or use your Memos address and a personal access token. Open the clipper on a page, review the content, and save. You can also save selected text or images from the right-click menu.

Customize the clip template to quote captured content or keep its original Markdown formatting.

Clips go to the Memos connection you choose. Saved-clip history and clip templates stay in this browser profile. Context-menu saves are private and are not added to local history.

Support: https://github.com/usememos/web-clipper/issues

**Category:** Productivity › Tools (the public listing shows Tools)

**Single purpose:** Save web pages, selected text, and images to Memos.

**Primary language:** English; nine locale catalogs are bundled.

## Graphics and assets

| Asset | Dimensions | Status | File |
| --- | --- | --- | --- |
| Store icon | 128 × 128 PNG | Ready locally; indigo mark, transparent background | `assets/store/store-icon.png` |
| Extension icons | 16, 32, 128 px PNG | Updated locally; indigo mark, transparent; no 48 so HiDPI chrome://extensions downsamples the 128 | `public/icons/icon-*.png` |
| Toolbar icons | 16, 32 px PNG | Updated locally; indigo mark filling the canvas height | `public/icons/action-*.png` |
| Screenshot 1: selection capture | 1280 × 800 JPEG | Re-exported 2026-11-29; not yet uploaded. The stores still show the 2026-10-30 export | `assets/store/screenshot-01-selection.jpg` |
| Screenshot 2: review and visibility | 1280 × 800 JPEG | Re-exported 2026-11-29; not yet uploaded. The stores still show the 2026-10-30 export | `assets/store/screenshot-02-review.jpg` |
| Screenshot 3: saved clips | 1280 × 800 JPEG | Re-exported 2026-11-29; not yet uploaded. The stores still show the 2026-10-30 export | `assets/store/screenshot-03-history.jpg` |
| Small promo tile | 440 × 280 JPEG | Re-exported 2026-11-29 in the system font the other images use; not yet uploaded. Chrome still shows the earlier export | `assets/store/promo-small.jpg` |
| Marquee promo tile | 1400 × 560 JPEG | Re-exported 2026-11-29; not yet uploaded. Chrome still shows the 2026-10-30 export | `assets/store/promo-marquee.jpg` |

Upload screenshots in numbered order. JPEGs are opaque; the icon preserves transparency. [Asset instructions and contact sheet](assets/store/README.md) accompany the exports; `assets/store/store-assets.zip` contains only the six upload assets. The screenshots use the current interface with original sample content and fictional destinations. Editable sources are in [tools/store/](tools/store/README.md).

Brand sources and regeneration are documented in [assets/brand/README.md](assets/brand/README.md). The Memos headline, description, and full introduction come from [BRAND.md](https://github.com/usememos/.github/blob/main/BRAND.md); the extension description comes from the [upstream project catalog](https://github.com/usememos/.github/blob/a1230e35ef01969fcb03c46744286d22bb4302fa/profile/README.md).

## Permissions justification

Drafted from the code on 2026-11-28 for the next submission. The text filed in the dashboard could not be read that day (Google asked the publisher to verify their identity first), so compare each entry with the dashboard before submitting. The permission list itself is unchanged since 0.6.1.

| Permission | Type | Justification |
| --- | --- | --- |
| `storage` | permissions | Keeps the user's Memos connection (their Memos address and access token, or their usememos.com sign-in session), their clip template and language choice, and the list of clips they saved from the popup. All of it stays in this browser profile. |
| `identity` | permissions | Opens the usememos.com sign-in window when the user chooses to connect through usememos.com, and receives the result. It is not used to read the user's Google account. |
| `contextMenus` | permissions | Adds one right-click item, "Save selection to Memos", shown on selected text and on images. |
| `activeTab` | permissions | When the user clicks the toolbar button or picks the right-click item, gives access to that one tab so the extension can read what the user is saving and show the save confirmation on the page. |
| `scripting` | permissions | Reads the selected text, images, and page content from the current tab at the moment the user opens the popup or picks the right-click item, and shows the "Saved to Memos" confirmation there. Nothing runs on any page before the user does one of those two things. |
| `https://*/*` | host_permissions | Memos is self-hosted, so the address the user saves to can be any domain, and the extension sends the memo there. When the user saves an image, the extension downloads it from whichever site hosts it and uploads it to their Memos as an attachment; that site cannot be known in advance. The usememos.com sign-in service is also reached over HTTPS. |
| `http://*/*` | host_permissions | Many self-hosted Memos servers on a home network or on the same computer have no HTTPS. This is used only to reach the Memos address the user entered. For an address that is not on the same computer, the user must first confirm sending their access token over an unencrypted connection. Images are never downloaded over HTTP. |

**Remote code:** none. All scripts ship in the package, and the content security policy allows only the extension's own scripts.

## Privacy and data use

### What the stores show today

- **Chrome Web Store** (public listing, 2026-11-28): "The developer has disclosed that it will not collect or use your data", with all three limited-use certifications: not sold, not used for unrelated purposes, not used for creditworthiness or lending.
- **Firefox Add-ons** (public listing, 2026-11-28, from the package manifest): required data collection of authentication information, browsing activity, and website content.

### What the extension handles

Checked against the code on 2026-11-28. There is no analytics, telemetry, advertising, or error reporting, and nothing is written to synced browser storage.

| Data type | Handled? | Leaves the device? | Where it goes and why |
| --- | --- | --- | --- |
| Personally identifiable information | With a usememos.com connection only: the account's display name and profile picture | Read from the usememos.com account service; the name and picture address are kept in this browser profile | Shown in the popup and settings so the user can see which account is connected. |
| Authentication information | Yes | Yes | A direct connection keeps the user's Memos address and access token in this browser profile and sends the token only to that Memos server. A usememos.com connection keeps a sign-in session in this browser profile, exchanges it with the usememos.com account service, and reads the Memos address and access token stored on that account. |
| Website content | Yes | Yes, when the user saves | The selected text, page content, and images the user chooses to save go to the user's own Memos server. Clips saved from the popup also keep a copy in this browser profile as the saved-clips history. Saving an image sends a download request to the site that hosts it, without cookies or a referrer. |
| Web history | Only the pages the user saves | Yes, when the user saves | The address and title of a saved page become part of the memo on the user's own Memos server and of the saved-clips history in this browser profile. The extension does not record other browsing. |
| Health, financial, personal communications, location, user activity | No | No | Not read or stored, unless they are part of a page the user chooses to save, which is covered under website content. |

### Dashboard answers to file

Proposed answers for the dashboard's privacy practices tab, replacing the current "does not collect or use your data". Field names are from memory, because the dashboard could not be opened on 2026-11-28; match them to what the form shows.

Google's [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) counts collecting, transmitting, using, and sharing as handling, names login functionality and clipping page content as examples, and requires disclosure even for data that only stays on the device.

| Data type | Tick? | Reason |
| --- | --- | --- |
| Personally identifiable information | Yes | The name and picture of the connected account are shown in the popup and settings and kept in the browser. This is the one judgement call: nothing is sent anywhere by the clipper, but a name is on Google's list and it is stored. |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | Yes | The Memos access token, or the usememos.com sign-in session. |
| Personal communications | No | |
| Location | No | |
| Web history | Yes | The address and title of each page the user saves, sent to their Memos server and kept in the saved-clips history. Nothing else about browsing is recorded. |
| User activity | No | |
| Website content | Yes | The selection, page content, and images the user saves. |

**Certifications:** keep all three ticked. They remain true.

**Remote code:** No.

**Privacy policy URL:** unchanged, once the page carries the section drafted in [docs/PRIVACY_POLICY_DRAFT.md](docs/PRIVACY_POLICY_DRAFT.md).

The Firefox package needs no change: its three declared types cover what the clipper sends outside the browser, which is what Mozilla asks for.

### Data use certification

- Data is not sold to third parties.
- Data is not used for purposes unrelated to saving clips to Memos.
- Data is not used for creditworthiness or lending.

## Privacy policy

**Privacy policy URL:** https://usememos.com/privacy (live on 2026-11-28; the page says it was last updated August 2, 2026)

The policy covers self-hosted Memos and the usememos.com website. It does not mention the web clipper or the usememos.com account. A section to add, and the existing sentences it conflicts with, are drafted in [docs/PRIVACY_POLICY_DRAFT.md](docs/PRIVACY_POLICY_DRAFT.md). See [Known issues](#known-issues).

## Distribution

**Visibility:** Public

**Regions:** not recorded here; check the dashboard.

## Developer info

**Publisher name:** usememos.com (listed as a non-trader)

**Contact email:** shown on the public listing; not recorded in this repository.

**Support URL:** https://github.com/usememos/web-clipper/issues

**Homepage URL:** https://usememos.com/

## Version history

| Version | Date | Changes | Status |
| --- | --- | --- | --- |
| 0.7.0 | 2026-11-29 | Nothing runs on a page until the user opens the clipper there or saves from it, and websites can no longer detect the extension; a right-click save keeps its formatting, images, and confirmation on tabs opened before install or update; visibility choices named by who can see the memo, as in Memos; save with Ctrl+Enter from the popup and the template editor; clear saved clips, and move through them with the arrow keys; direct connection listed first, accepting a bare host, with failures that offer their fix as a button, and a disconnect confirmed in a dialog; relative links in a selection saved as full addresses; saved-clip history held to a fixed share of browser storage; taller popup and the refreshed interface from the Memos 26.11 design system; Memos Markdown editor 26.11.7 | Prepared locally; not submitted |
| 0.6.1 | 2026-11-01 | Explain saves that Memos 26.10 refuses for a usage limit, naming the memo size against the per-memo limit or the memo count limit, and say how long to wait when rate limited, in all nine languages; Memos Markdown editor 26.10.30 | Chrome published; Firefox approved/live |
| 0.6.0 | 2026-10-30 | Edit clips in the Memos Markdown editor; templates control quotation (`> {{content}}` quotes, `{{content}}` keeps the original Markdown) in all nine languages; popup, settings, saved clips, and the in-page notice rebuilt on the shared Memos design system; refreshed screenshots and marquee tile | Chrome published; Firefox approved/live |
| 0.5.3 | 2026-10-21 | Preserve confirmed HTTP connections in Firefox; show a non-blocking amber HTTP warning with clearer copy in all nine languages | Chrome published; Firefox approved/live |
| 0.5.1 | 2026-10-18 | Indigo bird icons that read on light and dark toolbars and stay sharp on HiDPI screens, serif Memos lockup, aligned extension descriptions in all locales, three store screenshots, both promo tile sizes, compatibility with current Memos calendar releases and development builds, detected versions in unsupported-version connection errors, the Astroid default Space icon, and a persistent popup error with saving disabled when an access token is rejected | Prepared locally; not submitted |

Versions 0.6.0 and 0.6.1 kept the existing permissions, content security policy, and data handling; the editor and design system are bundled code, and the extension loads no remote fonts or scripts.

## Next submission

Version 0.7.0 keeps the same permissions and host permissions, so the install prompt does not change. What does change for the listing:

- **Content script removed.** The package no longer runs a script on every page and no longer exposes any file to websites. The `activeTab` and `scripting` justifications above describe the new behavior; the dashboard text should match them.
- **Screenshots.** The refreshed interface changes the popup, the visibility menu, settings, and saved clips, and the popup is taller. All five images were re-exported on 2026-11-29 and none is uploaded yet. Upload the three screenshots to both stores, and the two promo tiles to Chrome, with the release they show.
- **Data disclosure and privacy policy.** File the answers under [Dashboard answers to file](#dashboard-answers-to-file), and publish the clipper section of the privacy policy, before submitting. See [Known issues](#known-issues).
- **Detailed description.** No feature it lists has changed. One sentence could be added to the privacy paragraph: "The clipper does nothing on a page until you open it or choose Save selection to Memos."
- **Saved-clips history.** Clips beyond the storage budget keep their title, source, date, and memo link, and lose the copy of their text kept in the browser. "Search previous saves" in the description stays accurate for titles and addresses.

## Review notes

### Known issues

- **Chrome data disclosure says no data is handled.** The project receives no clip content, but Google's disclosure covers what the extension handles, including data kept only on the device, and its FAQ names login and clipping page content as examples. The clipper does both. The Firefox package already declares authentication information, browsing activity, and website content. File the answers under [Dashboard answers to file](#dashboard-answers-to-file) before the next submission; Google treats a mismatch between the disclosure, the policy, and the extension's behavior as a policy violation.
- **The privacy policy does not cover the clipper or the account.** It opens with "Memos has no hosted account service", while usememos.com offers an optional account, provided through Clerk, that stores the user's sign-in details and one Memos address and access token, and the clipper signs in to it. The page needs the drafted section and four reworded sentences before the disclosure above is filed.
- **Broad host access.** `https://*/*` and `http://*/*` produce the "read and change all your data on all websites" install warning and draw closer review. The justification is that both the Memos address and image hosts are arbitrary. `http://*/*` could become an optional permission requested for the one Memos address the user enters; that needs a tested migration for existing HTTP connections.
- **Sign-in needed for the core feature.** Saving needs a Memos server and either a usememos.com sign-in or an access token. Reviewers need test access to exercise a save.

### Rejection history

None recorded.
