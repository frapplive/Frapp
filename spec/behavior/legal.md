# Legal rules (Terms of Service, Privacy Policy, FERPA)

What someone changing the legal pages, the acceptance flow or account age has to know and cannot get from the code or the tests, which are the record of everything else. The old text is in Git history at `c731e38`.

The pages themselves are the record of what they say. Their wording is approved by the owner and changes only with his approval.

## Terms of Service

- Every path that creates a membership must call `LegalAcceptanceService.requireOrAccept` before the membership exists: joining by invite, and creating a chapter or a council. A new path has to call it too, because nothing in the database refuses a member who never agreed.
- Asking to join a council agrees to the Terms too, because its officers' yes makes a member with nothing more to press (#9332). An ask can still reach that yes without the current version agreed to: an app from before the line can't send it, and the version can move while an ask waits. The Terms page then stands before everything in the council, as it does for any member who owes an acceptance.
- The join screens have no checkbox, only one line under the buttons (Paul, 2026-11-19, as Discord's and Slack's invite pages read). Tapping a button under that line is the acceptance, so the client always sends it, and no button that joins, or asks to, may appear without the line.
- The minimum age is 17, and Frapp Intelligence is for 18 and older (Paul, 2026-11-19). The shared constants, the Terms' Eligibility section and Meet Frapp Intelligence have to say the same ages _(untested)_.
- Google Play's target audience is still declared as 18 and over. Whether to add 16 to 17 is pending Paul (#5707). The iOS rating of 13+ is not a mistake, because it rates the content and not who may sign up.
- The Terms promise zero tolerance for abusive content and users because App Review Guideline 1.2 expects it, so members must always be able to report and block in the app.

## Privacy Policy

- Section 3 names every company that handles data for Frapp, and section 4 the AI ones. When one is added or dropped, the page changes in the same pull request, with words Paul approves. When an AI provider changes, section 4 and `AI_CONSENT_SHEET` change together _(untested)_. Don't copy either list anywhere else, because the last copy went stale.
- Section 4 says the AI companies aren't allowed to train on what Frapp sends. Anthropic's and Google Cloud's terms say so. For AssemblyAI it is a setting on our account, on by default, which Paul turned off on 2026-12-23. It covers only recordings sent from then on, so the page gives that date. If the setting is ever turned back on or a company is added, that sentence has to change first _(untested)_.
- The page says what Frapp keeps, who sees it, how long, and what a person can do about it. It never explains how a feature works inside (Paul, 2026-12-23).
- The page promises deletion on request. It grants no right to see or correct data, so don't promise one for it.

## FERPA Notice

- The notice rests on two facts: Frapp is not a school, and Backwork is shared by members by choice, who are responsible for their right to share it. A feature that took student records from a school would break it.

## In-App Placement

- The Terms and the Privacy Policy must be one tap away wherever someone accepts them.

## Acceptance record

- There are two records and they claim different things. The user's row says what that person agreed to, and the chapter's row says the founding officer agreed on the chapter's behalf. Neither stands in for the other.
- The time and version are stamped from the server's clock and constant, never from the client. A request can only claim that the person agreed, and only a JSON `true` counts, because the API's type conversion would turn the text `"false"` into `true`.
- The server decides who has to accept again, and clients never compare versions. An installed app can't be updated, so one with an old constant would disagree with the server for as long as it stays installed.
- Accepting the same version again keeps the first date.
- A join refused for the Terms leaves the invite usable.
- Accepted risk: the server does not refuse writes from an older member who hasn't accepted. Only the Terms page stands in the way, because refusing would need a user read in `ChapterGuard` on every request.

### Changing a page

- Every change to a legal page needs a decision, material or not, and Paul makes it. A material change moves the page's date, and then `LEGAL_POLICY_VERSION`, which asks every member to accept again once. Any other change moves only the page's pin in `legal-policy-version.test.mjs`.
- The version moves only after the changed page is live. A merge puts the API live for everyone, but the landing site moves at Paul's Promote ([`release-rings.md`](release-rings.md#releasing)). Moved together, members would be asked to agree to words the site doesn't show yet, and be recorded as agreeing to them. So the page's pull request names the new version in `VERSION_DUE_ONCE_LIVE`, and a second one moves the constant once frapp.live shows the page.
- A second material change in the same month keeps the true date and takes the next suffix (`2026-11.2`), because leaving the version alone would ask nobody and leave older acceptances naming text that was replaced.
- The FERPA notice has a date and no version, because nobody accepts it.
- Paul has ruled material: nudges on by default (2026-11-17), keeping meeting recordings until the minutes are posted (2026-11-17), and the Privacy Policy rewritten to match what Frapp does (2026-12-23: "Yes, and everyone agrees again"). That last one covers every wording change that was still waiting for a ruling (#8469), because everyone is asked to agree to the whole page. So is what other chapters see of someone, and where reports about them go (2026-12-29, #3740), and the AI apps members connect themselves (2026-12-29, #9371). Neither was live when the other came, so everyone is asked once for both. So is the correction to what those apps get about recruitment (2026-12-30, #9456), which everyone is asked about once more. He has ruled non-material: renames, the chapter logo, document and service proof photo uses, saving a chapter photo, the dictation microphone in Ask, the officer's phone location at check-in, the reason for more time on a task in place of the removed Activity notes (2026-12-22), naming the rest of what Frapp Intelligence stores and is sent (2026-12-22, #8686), naming the web's microphone for recording a meeting (2026-12-23, #8011), naming the files posted in chat among what Frapp Intelligence is sent (2026-12-28, #9330), saying what everyone in a conversation with other chapters sees of someone (2026-12-30, #9344), that such a conversation is deleted a year after everyone in it has left (2026-12-30, #9443), and the move to age 17 (2026-11-20, because everyone who accepted before had confirmed 18). His other rulings are in that test's header.
