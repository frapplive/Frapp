-- A follow-up and an answer's next steps in the Hub (#7024, part 2).
--
-- follows: on a person's message written right after Claude answered them
-- (hub.ts `followsAnswer`), the message whose answer it follows. It was
-- answered without `@Claude`, and the answering agent reads that message
-- and its answer too. No foreign key, as with reply_to in 0017: a backup is
-- put back one table at a time, and its rows in any order.
--
-- next: on an agent's answer, up to three things to do next, each an issue
-- with one line on why, or a question worth asking next. The console draws
-- every button and address itself; only these numbers and words come from
-- the agent.
--
-- Both are null on every row written before this. Row level security and
-- grants stay as 0017 left them.
alter table console.hub_messages add column follows bigint;
alter table console.hub_messages add column next jsonb check (next is null or (jsonb_typeof(next) = 'array' and jsonb_array_length(next) between 1 and 3));
