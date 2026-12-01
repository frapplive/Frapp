-- Two gaps in what the change log of AI suggestions can show (Paul,
-- 2026-12-01, "how are we doing about learning from the changes users make
-- to suggestions?"; spec/behavior/ai.md § Stored AI text).
--
-- 1. Frapp's guess. Where the minutes said nobody, or no day, the suggested
--    task card fills in Frapp's guess (`suggestTaskOwner`, `suggestTaskDue`)
--    and the accept sends it as an edit. The row then read "proposed
--    nothing, added X", so an officer who swapped the guess for someone
--    else looked the same as one who kept it. The accept now says what it
--    guessed, the guess is compared as the proposal, and the field carries
--    `guessed: true`. `ai_suggestion_change_fields_ok` takes that key.
-- 2. Why a suggestion was dismissed. `reason`, a code (`not_a_task`,
--    `already_done`, `to_agenda`, ...), only on a dismissal, and null when
--    the member gave none. A code, never words, as the rest of the row.
--
-- Locks. `create or replace` of the check's function takes no table lock;
-- it only widens what passes, so every row already kept still does. Adding
-- the nullable column and its check takes ACCESS EXCLUSIVE on
-- `ai_suggestion_changes` and scans it once (a few dozen rows on staging,
-- none on production).

-- 1. ------------------------------------------------------------------------

create or replace function public.ai_suggestion_change_fields_ok(p_fields jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_name text;
  v_change jsonb;
  v_key text;
  v_value jsonb;
begin
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(p_fields)) > 40 then
    return false;
  end if;
  for v_name, v_change in select e.key, e.value from jsonb_each(p_fields) e loop
    if v_name !~ '^[a-z][a-z0-9_]{0,47}$' or jsonb_typeof(v_change) <> 'object' then
      return false;
    end if;
    if (v_change ->> 'verdict') is null
      or (v_change ->> 'verdict') not in ('kept', 'changed', 'added', 'removed') then
      return false;
    end if;
    for v_key, v_value in select c.key, c.value from jsonb_each(v_change) c loop
      if v_key = 'verdict' then
        continue;
      end if;
      -- The proposal was Frapp's guess on the card, not the stored payload.
      if v_key = 'guessed' then
        if jsonb_typeof(v_value) <> 'boolean' then
          return false;
        end if;
        continue;
      end if;
      if v_key not in ('proposed', 'saved', 'delta_minutes') then
        return false;
      end if;
      if not public.ai_suggestion_change_value_ok(v_value) then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

comment on function public.ai_suggestion_change_fields_ok(jsonb) is
  'True when a change log''s fields are at most 40 snake_case names, each {verdict: kept|changed|added|removed} with optional proposed, saved and delta_minutes holding only numbers, booleans, nulls, uuids or arrays (at most 200) of numbers and uuids, and an optional boolean guessed. No text. See 20261122221259_ai_suggestion_changes.sql and 20261201182648_ai_suggestion_change_guess_and_reason.sql.';

-- 2. ------------------------------------------------------------------------

alter table public.ai_suggestion_changes
  add column if not exists reason text;

alter table public.ai_suggestion_changes
  drop constraint if exists ai_suggestion_changes_reason_is_a_code;
alter table public.ai_suggestion_changes
  add constraint ai_suggestion_changes_reason_is_a_code check (
    reason is null
    or (decision = 'dismissed' and reason ~ '^[a-z][a-z0-9_]{0,31}$')
  );

comment on column public.ai_suggestion_changes.reason is
  'Why it was dismissed, as a code (not_a_task, already_done, to_agenda, ...), when the member said. See 20261201182648_ai_suggestion_change_guess_and_reason.sql.';
