-- What the manager spends on Anthropic (#6877, src/manager/spend.ts).
--
-- One row per model call, written before the call as a reservation of its
-- worst-case cost and settled with the real one after. The console sums the
-- calendar month (UTC) under a lock before each call and refuses one that
-- would take the month past its cap, so this table is the cap.
--
-- It holds counts and money only. There is no column for a prompt, an
-- answer, a key or a header, so none can be written here.
--
--   state     reserved  the call was allowed and may be with Anthropic;
--                       reserved_usd counts toward the month
--             settled   Anthropic answered; cost_usd is the real cost
--             failed    no answer; cost_usd is reserved_usd when the call
--                       may have reached Anthropic, and 0 when it provably
--                       never left
--   reason    a short code for what asked (such as idle_account), never text
--   price_table  the dated price table the costs were worked out from
create table console.manager_calls (
  id bigint generated always as identity primary key,
  asked_at timestamptz not null,
  settled_at timestamptz,
  model text not null check (model ~ '^[a-z0-9.-]{1,80}$'),
  state text not null default 'reserved' check (state in ('reserved', 'settled', 'failed')),
  reserved_usd numeric(14, 9) not null check (reserved_usd >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_usd numeric(14, 9) check (cost_usd >= 0),
  price_table text not null check (price_table ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  reason text not null check (reason ~ '^[a-z_]{1,60}$'),
  check ((state = 'reserved') = (cost_usd is null))
);
create index manager_calls_asked_idx on console.manager_calls (asked_at);
alter table console.manager_calls enable row level security;
revoke all on console.manager_calls from public;
