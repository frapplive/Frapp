-- Push receipt tickets (#1517, #8049).
--
-- Expo answers a push send with a ticket. An `ok` ticket only means Expo took
-- the push; whether Apple or Google then delivered it is in the ticket's
-- receipt, which Expo keeps for 24 hours. The API stores each `ok` ticket's
-- id here with the token it went to, and a 15-minute sweep
-- (`ScheduledJobsService.handlePushReceiptSweep`) reads the receipts, prunes a
-- token the platform says is gone (`DeviceNotRegistered`), reports any other
-- refusal to Sentry, and deletes the row. Rows older than a day go either way.

create table if not exists public.push_receipt_tickets (
  -- Expo's ticket id: what the receipt is fetched by.
  ticket_id text primary key,
  -- The Expo push token the push went to, so a dead one can be pruned from
  -- `push_tokens`. A device credential: never logged, never read by members.
  token text not null,
  -- The notification category (`tasks`, `chat`, …), for the receipt tallies.
  category text not null default 'default',
  sent_at timestamptz not null default now()
);

-- The sweep reads by age and deletes the expired by age.
create index if not exists idx_push_receipt_tickets_sent_at
  on public.push_receipt_tickets (sent_at);

alter table public.push_receipt_tickets enable row level security;
-- No policies: only the API's service role reads and writes it.
revoke all on table public.push_receipt_tickets from anon, authenticated;
