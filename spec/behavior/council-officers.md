# Council officers rules

What someone changing who a council can write to in its chapters has to know and cannot get from the code or the tests. The code owns the list of jobs and the words. Built in [#8921](https://github.com/frapplive/Frapp/issues/8921) on Paul's picks, 2026-12-23: pick and copy first, and names and emails with an off switch.

## Which role does a job

- A council and its chapters use different names for the same officer, so a chapter matches its own roles to the council's jobs. The match is to the role, never to a person: an election changes who the council sees with nothing to update.
- There is one match per chapter, and [council events](council-events.md#in-a-chapter) read the same one. A second one would let the event and the list name different people for the same job.
- A chapter with a confirmed school is asked for its match with no council too, because officers at other chapters find its officers by the same jobs ([`chat/between-chapters.md`](chat/between-chapters.md)). The heading then says other chapters, not a council.
- Until a chapter answers, a job fills itself in from the officer role every chapter has, a role of the same name, or, for the exec board, every role in the top tier.
- "We don't have this" and "not answered yet" are different answers, and the council sees which. Only the second one asks for anything: it shows in Needs you for whoever can answer (`chapter-config:manage`, with `chapter-config:view` to open the page).
- A person already picked for an event still goes when the chapter says it has nobody for the job. Matching never takes a role from someone who checked in: it says nothing about who came.
- A role everyone in the chapter holds can't be matched, because that would hand the council the whole roster.
- A person a chapter picked for one event isn't in the council's list. They were picked for the event.

## What the council sees

- For each job, in each chapter: the person's name, the chapter's own title for them, and their preferred contact email. Nothing else about them, and nobody who does none of the jobs.
- Pressing someone in Officers on the web opens their card. Where the two can't chat it says those same things, with no Message. On a chapter's own page, pressing an officer writes them an email.
- Only an approved council reads it, only for chapters that are members now, and only with `council:chapters_manage`. A chapter that leaves or is suspended is gone from the next read.
- This is the one thing a council reads from a chapter as it stands today (Paul, 2026-12-23). Everything else a council has was sent up to it ([`multi-tenancy.md`](multi-tenancy.md)). Its [job channels](chat/between-chapters.md#a-councils-job-channels) will be filled from the same matches.

## Keeping an email back

- Sharing starts on. Each officer can turn it off in their own Settings, for the chapter they are in, and the council then sees their name without an address.
- An address the council doesn't get never leaves the API, so no screen has to remember to hide it. The same goes for an address Apple hides and one nobody can write to.
- Copy emails says how many people it left out, so nobody thinks they reached everyone.
- No event records an email address, only the job and the counts.
