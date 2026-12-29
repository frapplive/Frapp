# Multi-tenancy rules

How one chapter's data stays apart from another's, on the API and in the clients: the invariants, the risks that were accepted, and the reason behind a tested rule that someone would otherwise simplify away. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

A line marked *(untested)* is built but no test pins it.

**Invariant:**

- Every read and write is scoped to a chapter the caller belongs to. A leak across chapters is a critical security bug.
- Reads cross chapters only through routes built for it: the council and PNM ones, each scoped by a join and never by an id alone, the chapter directory, and the chapters at your own school (name, letters and member count, never a member's name). A council reads one thing of a chapter's as it stands today: the names and emails of whoever does the jobs the chapter matched ([`council-officers.md`](council-officers.md)). [Messages between chapters](chat/between-chapters.md) will show people at one school what [that page lists](chat/between-chapters.md#what-crosses) of officers and of members who turn on being found, and are the only conversations with no owning chapter. Everything else reaches a council only by being sent up to it.

**Enforcement layers:**

- RLS is not a second defence for the API. The API holds a service-role client that bypasses it, so `ChapterGuard` and the query's own chapter filter are the only control on every REST path. RLS limits only clients that talk to Postgres directly.
- The `x-chapter-id` header decides the chapter, and the token's `active_chapter_id` claim is only the default when no header is sent. Two tabs can sit in two chapters on one token.
- A route serves only the tenant kinds it declares. The wrong kind gets the same answer as someone who isn't a member, so the answer doesn't show that the tenant exists.
- Resolve permissions from the active chapter's roles only, because a member row can carry another chapter's role id.

**How the claim is issued:**

- The claim changes only when a token is issued. After `activate`, a client must refresh its session or the old claim stands until the token expires.
- The token hook is switched on per environment, so nothing may rely on the claim being there. Without it the header carries the chapter.
- The hook drops a saved chapter the person has left *(untested)*, but only at the next token. The guard checks membership on every request, so an old claim opens nothing.
- A person's only council is never their default claim, because shipped phones send the claim to chapter routes. A council they chose stays. Phone apps before 0.20.0 can't show a council; none was in use on production on 2026-12-23, and `MOBILE_MIN_VERSION_IOS` and `MOBILE_MIN_VERSION_ANDROID` retire one that turns up.

**Changing the active chapter from a client:**

- On web, only `useSelectChapter` changes chapter, in this order: activate, refresh the session, write the store. If either of the first two fails the store stays as it was, so the store, the header and the claim always name one chapter.
- When the active chapter changes, drop the whole query cache, because many query keys don't carry the chapter id and the old chapter's rows would show under the new one. Drop it after React commits the new id, because a drop refetches at once and an early one would refill the cache from the old chapter.
- The phone skips that drop when there was no chapter before, or a first selection would clear its own startup reads.
- The phone keeps no chapter store of its own on purpose. It reads the chapter from the token.
- On web the claim corrects the store. A token with no claim clears the store only at sign-in and sign-out, because where the hook is off, every refresh would otherwise undo the person's choice.
- A switch from the web's chapter menu ends with a full page load, because chat's selected channel and its live subscriptions still belong to the old chapter *(untested)*. If it fails it stays put and says so. Joining by an invite switches in place, without that load.
- New query keys come from `createChapterQueryKeys`, where the chapter id is required. The whole-cache drop stays as a second defence.

**Sign-out drops the cache too:**

- On the phone the drop lives in `signOut`, not in the screens, because there are several ways to sign out and each once had to remember it. It runs even when the remote sign-out fails.
- Drop the cache when the signed-in person changes, not only when the chapter does, because two members of one chapter can share a device. The phone does it after writing the new token, or a refetch would use the old one. A token refresh for the same person drops nothing.

**Edge cases:**

- A removed member or a deleted account can keep reading for up to 5 seconds, and not at all on the API instance that made the change. Paul accepted sharing reads on 2026-11-13 (#3752), and the 5 seconds came at his ask on 2026-12-09 (#7465). A request that may write always checks again.
- `@VerifySessionLocally()` checks the token inside the API, without asking Supabase Auth, to take that round trip off the reads every screen makes (Paul, 2026-11-16, #5043). A route opts in by hand, one method at a time.
- Never put it on a route that returns credentials, signed links to private files, exports, account data, or admin and audit records. A write never uses it.
- A device signed out from another one can keep reading the routes marked this way for up to 30 seconds, because each API instance remembers a live session for a while. The instance that signed it out refuses at once.
- If the lookup that asks whether a session is still live fails, the read goes ahead on its verified token. This is on purpose, so a slow database doesn't sign everyone out. A token that can't be verified is always refused.
- A failed lookup answers 503, never 401 or 403, because clients treat those as final and would tell members their session or membership is gone.
- Anything that changes one row by id checks that the row belongs to the caller's chapter. A permission in your own chapter gives you nothing in another.
- Put the chapter filter in the write itself, because reading first and then writing leaves a gap between the two.
- Answer 404 where ids could be guessed, because a 403 confirms the row exists. Answer 403 only where the caller already knows it does.

**How the invariant is tested:**

- A repository method that takes a row id and no chapter relies on its caller to check. Its spec must say so and name the service that does.
- Scheduled jobs read across every chapter by design, because a cron run has no caller. What they write is still bound to the chapter of the row they found, so a failed send in one chapter can't drop another's claim.
