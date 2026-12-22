# Poll rules

What someone changing polls has to know and can't get from the code or the tests. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

- There are two kinds of poll: the chat card (`kind: 'poll'`, votes in `chat_message_actions`) and the older REST poll (`type: 'POLL'`, votes in `poll_votes`). The apps make only cards and use `/v1/polls` only to close one. #3887 removes the rest.
- Every poll operation goes through the shared channel access check as well as its permission, so a permission alone never opens a private channel's poll.
- Any reader may vote on a card, because the card offers it to them. The old polls route also asks for the right to post (#5384). Closing needs only the right to read it, because a creator who can no longer post must still be able to end an open poll.
- A poll can be closed by its creator or by a holder of `channels:manage`. Without the second, a poll whose creator left could be ended only by deleting it, which loses the count.
- The poll list drops polls in channels the caller can't read after the limit is applied, and never fetches more to fill the page, so a short page is not a bug.
- A poll by someone the reader blocked is masked in place and keeps its counts, because the count belongs to the chapter. If the block list can't be read the request fails and never shows the poll.
- Only the API writes `payload.closed_at` and `payload.closed_by`. A card a client posts loses both, so it can't arrive already closed by someone else.
- On a card, a vote for several options is one row holding a list, and an empty list means not voted. Count the picks, never the rows.
- The notice that a poll expired replies to the poll and never quotes its question, because the system sender can't be blocked and would show a blocked member's words.

## Anonymous polls
- No poll is anonymous. `polls.anonymous` in the module catalog is only a label that nothing reads.
- Hiding a field can't make a card poll anonymous, because the apps read the vote rows themselves and count them. It needs a read policy that withholds the rows and a count made on the server.
- `polls:view_all` lists polls and their counts. It must never become a way to see who voted.
