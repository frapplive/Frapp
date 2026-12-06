-- What a plan's card says will change (#7054), so the Inbox draws it
-- instead of making a person read the plan to find out.
--
-- outcome: one line on what is true once the work lands, the card's
-- headline instead of its question.
-- changes: up to six {what, now, after, now_state, after_state}: one row
-- per thing that changes, its state now and after. A state is one of the
-- console's status symbols (cards.ts CHANGE_STATES).
-- you_will_see: up to three short lines of what a person will see.
-- pull: the pull request the plan works on, when its author named one;
-- left null, the card reads the open one that closes its issue.
-- size: {files, lines, migrations, where} for work not yet in a pull
-- request, where is "console" or "members".
--
-- The server checks every limit before a row is written (cards.ts
-- `planFacts`). All are null on every card written before this, which
-- keeps the layout it had. Row level security and grants stay as 0009
-- left them.
alter table console.agent_cards add column outcome text;
alter table console.agent_cards add column changes jsonb check (changes is null or (jsonb_typeof(changes) = 'array' and jsonb_array_length(changes) between 1 and 6));
alter table console.agent_cards add column you_will_see jsonb check (you_will_see is null or (jsonb_typeof(you_will_see) = 'array' and jsonb_array_length(you_will_see) between 1 and 3));
alter table console.agent_cards add column pull integer;
alter table console.agent_cards add column size jsonb check (size is null or jsonb_typeof(size) = 'object');
