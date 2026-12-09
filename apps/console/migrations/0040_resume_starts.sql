-- Resume starts (#6887 step 2b, src/starts.ts and src/cards.ts): a person
-- answered an `ask` card after the session that asked had stopped, so the
-- console starts a session on the same issue that reads the card first and
-- picks the earlier session's work up from its branch or pull request.
--
-- agent_starts.card: the card a resume hands over; set on every resume and
-- on nothing else. resumes_start and resumes: the start whose session asked,
-- and its kind, whose steps the resume quotes.
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore', 'investigate', 'resume'));
alter table console.agent_starts add column card bigint references console.agent_cards (id);
alter table console.agent_starts add column resumes_start bigint references console.agent_starts (id);
alter table console.agent_starts add column resumes text check (resumes in ('plan', 'build', 'chore', 'investigate', 'resume'));
alter table console.agent_starts add constraint agent_starts_resume_card check ((kind = 'resume') = (card is not null));

-- At most one resume per card: the start that resumed it, set when that start is made.
alter table console.agent_cards add column resume_start bigint unique references console.agent_starts (id);

-- A resume waits in the start queue like any start, carrying its card and the start it resumes.
alter table console.agent_queue drop constraint agent_queue_kind_check;
alter table console.agent_queue add constraint agent_queue_kind_check check (kind in ('plan', 'build', 'answer', 'chore', 'investigate', 'resume'));
alter table console.agent_queue add column resume_card bigint references console.agent_cards (id);
alter table console.agent_queue add column resumes_start bigint references console.agent_starts (id);
alter table console.agent_queue add constraint agent_queue_resume_card check ((kind = 'resume') = (resume_card is not null));

-- The sweep (cards.ts `sweep`) reads the answers nobody was handed.
create index agent_cards_unresumed_idx on console.agent_cards (answered_at) where plan_id is null and state = 'answered' and answer_handed_at is null and resume_start is null;
