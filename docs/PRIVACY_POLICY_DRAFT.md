# Privacy policy draft: Web Clipper and usememos.com accounts

Drafted 2026-11-29 for https://usememos.com/privacy, whose source is `src/app/(public)/(site)/privacy/page.tsx` in the `dotcom` repository. Nothing here is published. It is written from the clipper's code and the website's code, and it is not legal advice.

The page today describes self-hosted Memos and the public website. It says nothing about the Web Clipper or the optional usememos.com account, and four of its sentences no longer hold now that the account exists. The Chrome Web Store listing links to this page as the clipper's privacy policy, so the page has to cover both.

## Confirm before publishing

These could not be settled from the code:

- **What an account holds.** The website reads a username, full name, primary email address, and profile picture from the account. Which of these a person actually provides depends on the sign-in methods enabled in Clerk. Adjust the list in the section below to match.
- **How someone deletes their account.** The website's code has a sign-out control and a way to remove the saved connection, but no account deletion. The draft says to write to the contact address; replace that if there is a self-service way.
- **A contact address for privacy questions.** The draft has a placeholder.
- **The link to Clerk's privacy policy.** The draft uses https://clerk.com/legal/privacy.

## Section to add

Plain text, to be set in the page's own layout.

> **Memos Web Clipper**
>
> The Web Clipper is a browser extension that saves pages, selections, and images to your Memos. It has no analytics, telemetry, or advertising.
>
> **What it reads, and when**
>
> The clipper reads a page only when you open it on that page or choose "Save selection to Memos" from the right-click menu. It reads the page's title and address, your selection or the page's main content, and the images in your selection. Nothing leaves your browser until you save.
>
> **Where a clip goes**
>
> When you save, the clip goes from your browser straight to the Memos server you connected: its text, the page's title and address, and any images. It does not pass through usememos.com. To attach an image, the clipper downloads it from the site that hosts it, without cookies, and uploads it to your Memos server.
>
> **What stays in your browser**
>
> - Your connection to Memos.
> - Your clip template and language choice.
> - A list of clips you saved from the clipper's window: the page's title and address, the text you saved, the date, and a link to the memo. The oldest entries may keep these details without the text. Clips saved from the right-click menu are not listed.
>
> This is kept in the browser profile where you installed the clipper. It is not synced, and removing the extension removes it.
>
> **Two ways to connect**
>
> *Direct connection.* You enter your Memos address and a personal access token. Both are kept in your browser, and the token is sent only to that Memos server. No account is involved and the Memos project receives nothing.
>
> *usememos.com account.* This is optional. You sign in to usememos.com and save your Memos address and access token on your account, so the clipper can use them after you sign in on another browser. Your account then holds:
>
> - the sign-in details you provide, such as your name, email address, and profile picture;
> - one Memos address and its access token.
>
> Accounts are provided through Clerk, which stores this data on our behalf under [its own privacy policy](https://clerk.com/legal/privacy). The clipper keeps a sign-in session in your browser and reads your name, picture, and saved connection from your account. It never changes them.
>
> **How account data is used**
>
> Only to sign you in and to give your browsers the connection you saved. It is not sold, not used for advertising, and not shared with anyone except Clerk as the account provider.
>
> **Removing your data**
>
> - Disconnect in the clipper's settings to remove the connection from that browser.
> - Remove the saved connection at usememos.com under Settings, Connections.
> - Revoke the access token in your Memos instance to end its access everywhere.
> - To delete your usememos.com account, write to [contact address].
> - Clear the saved-clips list from its page in the clipper.
> - Removing the extension removes everything it kept in that browser.
>
> **Chrome Web Store limited use**
>
> The Web Clipper's use of information it handles complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.
>
> **Questions**
>
> Write to [contact address] or open an issue at https://github.com/usememos/web-clipper/issues.

## Existing sentences to reword

Each of these is true of self-hosted Memos and untrue of the site as a whole, because the account exists. Suggested wording keeps the claim and scopes it.

| Where | Now | Suggested |
| --- | --- | --- |
| Headline | We collect nothing. Your data stays yours. | We never see your notes. Your data stays yours. |
| Paragraph under the headline | Memos has no hosted account service, product telemetry, or data pipeline for your notes. A self-hosted instance stores everything on infrastructure you control. | Self-hosted Memos needs no account with us and sends the project no telemetry and no notes. It stores everything on infrastructure you control. The optional usememos.com account and the Web Clipper are covered below. |
| Page description and structured data | Memos is self-hosted and does not collect your information, note content, product analytics, or telemetry. / Memos does not collect personal information, note content, product analytics, or telemetry. | Memos is self-hosted and does not collect your note content, product analytics, or telemetry. An optional usememos.com account holds only what you give it. |
| First question, "Does Memos collect my personal information?" | No. The Memos project does not require a hosted account and does not collect names, email addresses, note content, or product usage profiles from self-hosted instances. | Not from self-hosted Memos. The project does not require an account and does not collect names, email addresses, note content, or usage profiles from instances. If you create an optional usememos.com account, it holds the sign-in details you provide and the Memos connection you save. |

Also update "Last updated" and `dateModified` on the page. `page.test.tsx` beside it asserts the headline, the page title, the description, and the date, so it changes with them. The page title, "Privacy Policy: No Tracking or Data Collection", can stay if the description is scoped as above; that is a judgement call.

## What stays as it is

The rest of the page is accurate: no telemetry from instances, no note content held by the project, no tracking or advertising on the website, and no account needed to read its public pages or to run Memos.
