# Stored AI text: reports and the Ask diagnostics window

Frapp keeps no prompt or answer text, with the exceptions in [`spec/behavior/ai.md` § Stored AI text](../../spec/behavior/ai.md#stored-ai-text). This page is how both work in operation (#4315, ADR-28 decision 8): [reports](#reports) a member makes with "Report this", and the 14-day beta diagnostics window on Frapp Intelligence. The rules are the spec's; the table shapes are the migrations' (`20261112220000_ai_reports.sql`, `20261112200000_ai_ask_diagnostics.sql`).

What is kept about Ask that is not text, the trace of each turn and the member's thumbs on it, is kept 90 days and deleted sooner when the asker leaves the chapter, deletes their account or answers No on the AI sheet. It is on its own page: [`ask-answer-quality.md`](ask-answer-quality.md).

What members change when they decide on a Frapp Intelligence suggestion, with the words sealed by the same key, is on [`ai-suggestion-changes.md`](ai-suggestion-changes.md).

## Reports

A member reports an Ask answer, a drafted set of minutes, a suggested task, or a channel summary (#3946) from the "Report this" action under it. Each report is one row in `ai_reports`: who reported what (ids), the reason, the member's own note, which model and prompt version made it, and one sealed value holding the exchange. It is sealed with AES-256-GCM under `AI_STORED_TEXT_KEY`, bound to the chapter. With no key set, the row keeps the ids, the reason and the note, and `sealed` is null.

A row is deleted:

- 30 days after the report (a sweep runs every hour, whether or not AI is still on);
- when the reporter deletes their account;
- when a member whose words are in it (`quoted_user_ids`) deletes their account or turns Frapp Intelligence off;
- when the chapter is deleted.

A report is not kept at all when the reporter or a member it quotes had already deleted their account when it was made (the table's insert trigger, `ai_reports_refuse_deleted_users`): an Ask answer can be reported up to 7 days after it was given, so a chat author can be gone by then. The member is still told their report was sent.

The member's note is stored as they typed it, not sealed, so the reason and the note can be counted and read without the key. The sheet's note field is optional, and the note goes with the row's early deletions like the rest of it.

No route serves a report, and the chapter's officers never see them. To read them, export the rows and open them with the key, as below for the diagnostics window, using `ai_reports` and the reports reader:

```sql
select json_build_object('id', id, 'chapter_id', chapter_id, 'sealed', sealed)
from ai_reports
where sealed is not null
order by created_at;
```

```sh
npm run -s ai:open-reports < rows.jsonl
```

The reason, the note, the model and the prompt version are readable without the key, so counting reports per prompt version needs no export of the text.

## The Ask diagnostics window

### What has to be true before anything is kept

All of these, together:

1. The server has AI on (an AI provider is configured).
2. The server holds a key, `AI_STORED_TEXT_KEY`. There is no plaintext fallback: with no key, nothing is stored.
3. The server names one chapter, `AI_DIAGNOSTICS_CHAPTER_ID`. Only that chapter's AI settings page shows the row.
4. That chapter's president starts the window from Chapter settings, AI, and confirms. The yes is written to the chapter's audit log, and the end date is fixed 14 days out. Nothing extends it.
5. The member's Ask panel showed the "saved for the Frapp team" line before the question was sent. A client that does not know about the window never has an answer kept.
6. The answer had no channel messages in front of the model, and Ask was not refused before it began.

The names of the two variables and where each is read are in [`ENV_REFERENCE.md`](../internal/environment/ENV_REFERENCE.md).

### What is kept, and when it goes

One row per exchange in `ai_diagnostics_exchanges`: who asked (ids), when, and one sealed value holding the question, what the model wrote, the names of the sources it was given, the tools it used, the model and prompt version. It is sealed with AES-256-GCM under the server's key, bound to the chapter, so a row moved to another chapter does not open.

A row is deleted when:

- the window reaches its end date (a sweep runs every ten minutes, whether or not AI is still on);
- the president stops the window early, which deletes everything it kept;
- the member who asked leaves the chapter, deletes their account, or turns Frapp Intelligence off;
- the chapter is deleted.

### Turning it off, and moving it to another chapter

The order matters, because the row in Chapter settings is drawn only for the chapter the server names:

1. The president stops the window in Chapter settings, AI. Everything kept is deleted at once.
2. Then unset `AI_DIAGNOSTICS_CHAPTER_ID` in Infisical, or point it at the next chapter, and redeploy the API.

If the variable was changed while a window was still open, nothing more is kept for the old chapter and the sweep still deletes its rows at the end date. Its president no longer sees the row, so to delete sooner run `delete from public.ai_diagnostics_windows where chapter_id = '<chapter id>';`. Until that row is gone the new chapter's president cannot start a window (the table holds one window at a time, and the API answers `ai.ask.diagnostics.already_on`). `DELETE /v1/ai/ask/diagnostics` still works for the old chapter's president while its window exists, whether or not the server has AI (#4504).

### Setting the key

The value is `<key id>:<base64 of 32 random bytes>`, for example an id of `k1`. Generate the bytes with `openssl rand -base64 32`. It is an app secret, so it goes in Infisical, never in Secret Manager directly ([`SECRETS_MANAGEMENT.md`](../internal/environment/SECRETS_MANAGEMENT.md)). Production and staging get different keys.

To rotate: put the new key first and keep the old one after it, separated by a comma. New rows seal with the first key and old rows still open. Drop the old key once no row sealed with it is left. For reports that is 30 days at most (14 days for the diagnostics window), but Ask History has no such bound (below), so check its tables before dropping any key. The report receipt of an Ask answer or a channel summary is sealed with the same key and is accepted for 7 days, so keep an old key at least that long too. Ask History's chats are sealed with it too, and a chat lives 90 days past its last use and is never re-sealed, so one a member keeps opening stays under the key it was started with for good. Dropping that key deletes the member's chat in effect. Before dropping a key, count what is left under it with `select count(*) from ai_ask_conversation_turns where split_part(sealed, '.', 2) = '<old key id>';` (and the same on `ai_ask_conversations.sealed_title`). A chat or turn whose key is gone no longer opens: the API leaves it out of the member's list and reports `ask-history-open` to Sentry, without the text.

### Reading what was kept

No API serves this text. A Frapp team member reads it on their own machine:

1. Export the rows from the database as one JSON object per line with `chapter_id` and `sealed`, for example from the Supabase SQL editor:

   ```sql
   select json_build_object('chapter_id', chapter_id, 'sealed', sealed)
   from ai_diagnostics_exchanges
   order by created_at;
   ```

2. With `AI_STORED_TEXT_KEY` set in that shell (from Infisical, not typed as an argument), pipe the lines through the reader from `apps/api`:

   ```sh
   npm run -s ai:open-diagnostics < rows.jsonl
   ```

   It prints each exchange as a line of JSON and exits non-zero if a row could not be opened, saying why without printing the row.

Treat the output as the stored text it is: don't paste it into an issue, a PR, Sentry, PostHog or a chat, and delete the export and the output when the question is answered. The rows themselves are gone on the window's end date.

## Ask History

A member's own chats with Frapp (#7363, #7364; the rules are [`ai.md` § Stored AI text](../../spec/behavior/ai.md#stored-ai-text)) live in `ai_ask_conversations` and `ai_ask_conversation_turns` (`20261208180921_ask_conversations.sql`), sealed with `AI_STORED_TEXT_KEY` and bound to the member, so a row moved to another member does not open. Unlike the two stores above, this one is the member's and not the team's: only the member reads it, through `GET /v1/ai/ask/conversations`, and there is no reader script and no team process for opening it. Don't write one. A question about a member's chat is answered by the member, or by Report this on the answer, which keeps its own copy as above.

What an operator may need:

- **Without the key nothing is saved**: the stream sends no `conversation` event and History stays empty. Production's key is listed as not yet set in [`ENV_REFERENCE.md`](../internal/environment/ENV_REFERENCE.md); until it is, History saves nothing there.
- **How many chats there are, and how old**: `select count(*), min(last_opened_at) from ai_ask_conversations;`. Nothing older than 90 days should be there for more than an hour: the `AskHistorySweepService` cron (hourly, whether or not the server has AI) deletes it, and reads stop serving a chat at the 90-day mark whether or not it ran.
- **Answers taken out for chat consent**: the same sweep checks every turn's `chat_author_ids` against who shares chat with AI in that chapter and takes out each answer that read anyone who no longer does. A No on the AI sheet does it at once.
- **Channel `@Frapp` questions**: Changed in #8548 by pdcarlson, 2026-12-21: questions asked with `@Frapp` in a channel are now kept as their own threads in `ai_ask_conversations`, on the same 90-day retention and the same early deletes (while diagnostics still never keeps a `chat_private` question).
