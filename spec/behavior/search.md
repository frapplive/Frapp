# Global Search

What someone changing search has to know and cannot get from the code or the tests: who may see a hit, choices that look like mistakes, and accepted limits. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

- A hit is never wider than the screen it opens. Message hits pass chat's own channel check, event hits the calendar's role filter, and backwork hits need `backwork:upload` or `backwork:admin`. A new source brings its own screen's rule with it.
- Vault content is never indexed.
- A blocked sender's hits are masked as the timeline masks them, also when the search filters by that sender.
- Member search matches the name alone, so an email address never becomes searchable.
- `users` is a global table, so the member query's `chapter_id` filter is the only thing that keeps it to one chapter.
- Imported archive messages are searchable on purpose, although unread counts, push and Realtime leave them out.

## Jump to a channel

- Direct messages are never listed or matched as channels, because their stored name isn't what their row shows. People are found under Members.
- Recently opened channels stay on the device and are never sent, because they say where this device was.

## Single-channel scope

- A `channelId` or a filter only ever narrows the channels the caller can already read. It is never trusted as proof of access.
- A channel that is unknown or not the caller's to read gives no matches, not a 403, so search can't be used to find out which channels exist.
- Narrowing has to happen in the query. Filtering the response would lose matches, because the result cap is applied across all channels first.

## Message filters

- A filter value that can't be read is a 400, unlike a bad `channelId`, because dropping it would answer with more than was asked for.
- An empty search runs only beside a filter. With only a channel it is refused, because that is the channel's timeline.
- Message searches go through two database functions, `search_chat_messages_text` and `search_chat_messages_filtered`. Don't turn them back into query-string filters, because a large chapter's channel list overflowed the URL.

## MVP defaults

- A query past the length limit is cut and not refused, because no app explains the limit and a refusal would read as search being down.
- The query and the stored index must use the same text-search configuration. A mismatch finds less and raises no error.
- People and events are found by the start of each word typed, in any order. Messages still match whole words, because three letters can match a large share of a busy chapter's messages: measure that before changing it.
- The start of a word is matched against the name itself and not the English index, which drops common words. With the index alone, nobody named Will or Don could be found.
- Accents, punctuation and capitals don't matter in a name, and every alphabet's letters count. A name with an apostrophe is found from either side of it: "obr" and "bri" both find O'Brien, as in the member list's own search.
- A search with a quoted phrase or a leading `-` matches whole words only. Otherwise an excluded word would bring its event back.
- A dash with a space after it is punctuation, so an event is found by its own name ("Rush - Round 1"). The database reads it as "not the next word", so it is taken out before any source is asked.
- Only Backwork forgives typos and matches inside a word.
- Backwork, people and events have no index and read every row the chapter has, which holds only because one chapter has few of each.
- Nothing is scored but Backwork, and there is no paging. Events found by name come before ones found by description, then the soonest ahead, because the list is cut to a few.
- Events the caller may not see are dropped after the read, so search reads on until it has enough or the matches run out. A repeating officers' meeting can hold more dates than one read.
- The time budget is per source. A slow source comes back empty and is named in `x-search-timeout-sources`, so an app can tell "stopped looking" from "found nothing". A source that errors still fails the whole search.
- The budget drops a slow result but doesn't cancel its query, so it doesn't protect the database.
- Search lists its columns by name to leave the index column out. A new column on `events` or `backwork_resources` has to be added to that list, and `scripts/pglite/landmarks.mjs` fails until it is.
- A migration that needs a new Postgres extension must register it in `scripts/pglite/harness.mjs` and `apps/web/lib/realtime/change-topics.spec.ts`, and the image in `scripts/ci/start-postgres.sh` must have it.
