-- A Claude answer in the Hub has parts (#7024): the answer itself (body, as
-- before, now at most 400 characters when an agent writes it, which
-- post_reply checks), what the asker has to decide or do (needs_you, at
-- most three short lines), and the rest folded under it (details).
--
-- Both are null on every row written before this, and on every message a
-- person writes: those draw as they always have, folded when long.
-- Row level security and grants stay as 0017 left them.
alter table console.hub_messages add column needs_you text[] check (needs_you is null or (cardinality(needs_you) between 1 and 3));
alter table console.hub_messages add column details text check (details is null or char_length(details) between 1 and 4000);
