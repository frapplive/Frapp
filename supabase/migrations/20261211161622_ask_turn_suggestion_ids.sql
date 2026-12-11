-- Ask History's list says what each chat made (#7369, 3E8; boards R11History
-- and R11Phones): a row reads "9:34 PM · 6 questions" and carries a small
-- symbol for each kind of card the chat turned into a real record.
--
-- The card's suggestion id is sealed inside each turn, so the list could not
-- learn it without opening every turn. `suggestion_ids` keeps those ids in
-- the clear beside the sealed text: the card a turn ended in, and the cards
-- its answer came with. They are ids, not words, and they go with their turn
-- on every delete path (one chat, all of them, the 90-day sweep, a No on the
-- AI sheet, the membership cascade), because they live on the turn's row.
-- Which of them became something is read live from `ai_suggestions`.
--
-- Turns saved before this have none, so their chats show no symbol. There is
-- no backfill: it would mean opening every sealed turn.
--
-- Locks. Adding a column with a constant default is a catalog change under
-- ACCESS EXCLUSIVE, with no rewrite, on a table only the API writes:
-- milliseconds.

alter table public.ai_ask_conversation_turns
  add column if not exists suggestion_ids uuid[] not null default '{}';
