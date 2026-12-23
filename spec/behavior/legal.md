# Legal rules (Terms of Service, Privacy Policy, FERPA)

What someone changing the legal pages, the acceptance flow or account age has to know and cannot get from the code or the tests, which are the record of everything else. The old text is in Git history at `c731e38`.

The pages themselves are the record of what they say. Their wording is approved by the owner and changes only with his approval.

## Terms of Service

- Every path that creates a membership must call `LegalAcceptanceService.requireOrAccept` before the membership exists: joining by invite, and creating a chapter or a council. A new path has to call it too, because nothing in the database refuses a member who never agreed.
- The join screens have no checkbox, only one line under the buttons (Paul, 2026-11-19, as Discord's and Slack's invite pages read). Tapping a button under that line is the acceptance, so the client always sends it, and no button that joins may appear without the line.
- The minimum age is 17, and Frapp Intelligence is for 18 and older (Paul, 2026-11-19). The shared constants, the Terms' Eligibility section and Meet Frapp Intelligence have to say the same ages *(untested)*.
- Google Play's target audience is still declared as 18 and over. Whether to add 16 to 17 is pending Paul (#5707). The iOS rating of 13+ is not a mistake, because it rates the content and not who may sign up.
- The Terms promise zero tolerance for abusive content and users because App Review Guideline 1.2 expects it, so members must always be able to report and block in the app.

## Privacy Policy

- Section 3 is meant to name every service provider and section 4 the AI providers. Section 3 is out of date: it still names Render, and leaves out Google Cloud, which has run the API since 2026-11-17, and KLIPY, which serves GIF search. Changing it is Paul's call. When an AI provider changes, section 4 and `AI_CONSENT_SHEET` change together *(untested)*. Don't copy either list anywhere else, because the last copy went stale.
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
- A locked chapter is answered with its lock before the Terms, and a join refused for the Terms leaves the invite usable.
- Accepted risk: the server does not refuse writes from an older member who hasn't accepted. Only the Terms page stands in the way, because refusing would need a user read in `ChapterGuard` on every request.

### Changing a page

- Every change to a legal page needs a decision, material or not, and Paul makes it. A material change moves the page's date and `LEGAL_POLICY_VERSION`, and asks every member to accept again once. Any other change moves only the page's pin in `legal-policy-version.test.mjs`.
- A second material change in the same month keeps the true date and takes the next suffix (`2026-11.2`), because leaving the version alone would ask nobody and leave older acceptances naming text that was replaced.
- The FERPA notice has a date and no version, because nobody accepts it.
- Paul has ruled material: nudges on by default (2026-11-17), and keeping meeting recordings until the minutes are posted (2026-11-17). He has ruled non-material: renames, the chapter logo, document and service proof photo uses, saving a chapter photo, the dictation microphone in Ask, the officer's phone location at check-in, the reason for more time on a task in place of the removed Activity notes (2026-12-22), naming the rest of what Frapp Intelligence stores and is sent (2026-12-22, #8686), and the move to age 17 (2026-11-20, because everyone who accepted before had confirmed 18). His other rulings are in that test's header.
- These wording changes moved only the pin and are still pending Paul's ruling. If he rules one material, the date and the version move:
  - the meeting recorder's microphone and the Scan code camera (2026-11-13, #4763), moved on the logo's precedent
  - tap recording and photos on Ask questions (both 2026-12-19, #8469)
  - who reads a suggestion and who sees the name on it (2026-12-23, #8869)
  - the pass of 2026-11-16: push-token device details, task photos, the study zone map's providers, Ask's 90-day record, and more kinds of data sent to AI
  - dictation in chat (2026-11-21)
  - the record of what a member changed in a suggestion (2026-11-22)
  - the camera for chat and album photos and the library for albums and documents (2026-12-01)
  - saved Ask chats (2026-12-08)
  - the website waitlist (2026-12-09)
