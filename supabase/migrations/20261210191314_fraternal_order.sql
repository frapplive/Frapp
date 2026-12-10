-- Fraternal order as a stored order, set by drag (#6529; Paul's decisions of
-- 2026-12-07).
--
-- WHAT CHANGES
--
-- `members.fraternal_position` is a member's place inside their pledge class,
-- lowest first. The chapter's fraternal order is: class position (oldest
-- first), then `fraternal_position` (nulls last), then last name, then the
-- full name. A class nobody has ordered has all nulls, so it reads A to Z by
-- last name with no setup. The number a member sees (1 to N across the
-- chapter's actives) is derived by the clients from this order and is never
-- stored (`packages/hooks/src/fraternal-order.ts`).
--
-- `members.order_number` (#3939) stops deciding the order. It is not dropped,
-- cleared or rewritten: decision 11, "nothing is deleted".
--
-- 1. A trigger lands a member who joins a class at their last-name spot
--    (decision 8), whoever writes the class: an invite, the legacy editors or
--    the new drag. It runs only when the class changes and the writer did not
--    place the member itself (`set_fraternal_order` says so through a
--    transaction-local setting). A member who leaves every class loses their
--    position.
-- 2. `set_fraternal_order` writes one or two classes' order at once (a drop,
--    or a drop into another class), all or none, refusing a stale list.
-- 3. `rank_pledge_classes_by_order_number` orders a class by its typed order
--    numbers. The seeding below uses it, and so does `PUT
--    /v1/pledge-classes/assignments` when a legacy editor changes a number,
--    so a legacy drag or typed number still moves people inside the class.
-- 4. Seeding: every class in which some member has a typed order number is
--    ordered by those numbers now (ties and blanks by last name), so the hand
--    order a chapter already keeps survives. Classes with no numbers stay
--    unordered (A to Z). The rows' values are backed up first.
-- 5. `members:order`, "Manage fraternal order", goes to every tier and role
--    holding `roles:manage`, the officers who could edit classes until now;
--    the pledge-class write routes require it from this change on.

alter table public.members
  add column if not exists fraternal_position numeric;

comment on column public.members.fraternal_position is
  'The member''s place inside their pledge class, lowest first; null sorts after the placed members, by last name. Set by the Directory''s drag (set_fraternal_order) and by the landing trigger. See 20261210191314_fraternal_order.sql.';

-- The key every order here ties on: last name (or the one name a single-word
-- member has), then the name the row shows, as `compareByLastName` in
-- `packages/hooks/src/fraternal-order.ts` reads them. Two elements rather than
-- one joined string, so the database's collation compares each part on its
-- own (a separator character is ignored by some collations, which would let
-- "Leeb" sort before "Lee"). A member with no name sorts by the label their
-- row shows ("Member 1a2b3c", `memberFallbackLabel`), not as blank ahead of
-- everyone.
create or replace function public.fraternal_name_key(p_user_id uuid)
returns text[]
language sql
stable
set search_path = public, pg_temp
as $$
  with named as (
    select u.last_name, u.first_name,
           coalesce(nullif(btrim(u.display_name), ''),
                    'Member ' || left(u.id::text, 6)) as label
      from public.users u
     where u.id = p_user_id
  )
  select array[
           lower(coalesce(nullif(btrim(last_name), ''), nullif(btrim(first_name), ''), label)),
           lower(label)
         ]
    from named;
$$;

revoke execute on function public.fraternal_name_key(uuid) from public;

-- ── 1. Landing a member who joins a class ──────────────────────────────────

create or replace function public.members_land_in_fraternal_order()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_key text[];
  v_next numeric;
  v_prev numeric;
  v_max numeric;
  v_found boolean := false;
  r record;
begin
  if tg_op = 'UPDATE'
     and new.pledge_class_id is not distinct from old.pledge_class_id then
    return new;
  end if;
  -- `set_fraternal_order` places members itself.
  if coalesce(current_setting('frapp.fraternal_order_explicit', true), '') = 'on' then
    return new;
  end if;
  if new.pledge_class_id is null then
    new.fraternal_position := null;
    return new;
  end if;

  -- An unordered class (nobody placed) stays unordered: the member reads in
  -- by last name like everyone else in it.
  select max(m.fraternal_position) into v_max
    from public.members m
   where m.pledge_class_id = new.pledge_class_id
     and m.id is distinct from new.id
     and m.fraternal_position is not null;
  if v_max is null then
    new.fraternal_position := null;
    return new;
  end if;

  -- In an ordered class: just before the first member, in the class's order,
  -- whose name sorts after theirs, halfway between that member and the one
  -- above, so no other row is rewritten.
  v_key := public.fraternal_name_key(new.user_id);
  for r in
    select m.fraternal_position as pos, public.fraternal_name_key(m.user_id) as key
      from public.members m
     where m.pledge_class_id = new.pledge_class_id
       and m.id is distinct from new.id
     order by m.fraternal_position asc nulls last,
              public.fraternal_name_key(m.user_id) asc
  loop
    if r.key > v_key then
      v_found := true;
      v_next := r.pos;
      exit;
    end if;
    v_prev := r.pos;
  end loop;

  if not v_found or v_next is null then
    -- After every placed member: last name sorts after all of them, or the
    -- first member after them is one nobody placed.
    new.fraternal_position := v_max + 1;
  elsif v_prev is null then
    new.fraternal_position := v_next - 1;
  else
    new.fraternal_position := (v_prev + v_next) / 2;
  end if;
  return new;
end;
$$;

revoke execute on function public.members_land_in_fraternal_order() from public;

drop trigger if exists trg_members_land_in_fraternal_order on public.members;
create trigger trg_members_land_in_fraternal_order
  before insert or update of pledge_class_id on public.members
  for each row execute function public.members_land_in_fraternal_order();

-- ── 2. Writing a class's order ─────────────────────────────────────────────
--
-- `p_classes` is a JSON array of `{ "class_id": uuid, "member_ids": [uuid] }`,
-- one entry per class the drop touched (two when a member moved class). Each
-- class is renumbered 1..n in the order given, and a member listed under a
-- class they aren't in moves into it. All or none:
--
--   a class that isn't the chapter's (another chapter's, or deleted a moment
--   ago) raises foreign_key_violation (23503);
--   the listed members must be exactly the members of the listed classes, each
--   once, plus any member of the chapter in no class who is being dropped into
--   one: anything else is a list read before someone else changed it, and
--   raises FR409, Frapp's own conflict code, answered 409. (Not 40001, which
--   the API treats as transient and retries.)

create or replace function public.set_fraternal_order(
  p_chapter_id uuid,
  p_classes jsonb
)
returns setof public.members
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_class_ids uuid[];
  v_known integer;
  v_listed uuid[];
  v_current uuid[];
  v_classless uuid[];
begin
  select array_agg(distinct (c ->> 'class_id')::uuid) into v_class_ids
    from jsonb_array_elements(p_classes) as c;
  if v_class_ids is null
     or cardinality(v_class_ids) <> jsonb_array_length(p_classes) then
    raise exception 'set_fraternal_order: a class is listed more than once or none is'
      using errcode = 'invalid_parameter_value';
  end if;

  select count(*) into v_known
    from public.chapter_pledge_classes pc
   where pc.chapter_id = p_chapter_id and pc.id = any (v_class_ids);
  if v_known <> cardinality(v_class_ids) then
    raise exception 'set_fraternal_order: a class is not the chapter''s'
      using errcode = 'foreign_key_violation';
  end if;

  select coalesce(array_agg(m.id::uuid), '{}') into v_listed
    from jsonb_array_elements(p_classes) as c,
         jsonb_array_elements_text(c -> 'member_ids') as m(id);

  -- Lock every row the write could touch before reading them, so two drops
  -- on the same classes run one after the other: the second then reads what
  -- the first wrote and is refused as stale, instead of both passing the
  -- check and the later one putting back a member the earlier one moved.
  perform 1
     from public.members m
    where m.chapter_id = p_chapter_id
      and (m.pledge_class_id = any (v_class_ids) or m.id = any (v_listed))
    order by m.id
      for update;

  -- The listed classes' members, and the chapter's members in no class: a
  -- member with no class may be dropped into one.
  select coalesce(array_agg(m.id), '{}') into v_current
    from public.members m
   where m.chapter_id = p_chapter_id
     and m.pledge_class_id = any (v_class_ids);
  select coalesce(array_agg(m.id), '{}') into v_classless
    from public.members m
   where m.chapter_id = p_chapter_id
     and m.pledge_class_id is null
     and m.id = any (v_listed);

  if cardinality(v_listed) <> (select count(distinct x) from unnest(v_listed) as x)
     or not (v_current <@ v_listed and v_listed <@ (v_current || v_classless)) then
    raise exception 'set_fraternal_order: the order changed since it was read'
      using errcode = 'FR409';
  end if;

  perform set_config('frapp.fraternal_order_explicit', 'on', true);

  return query
    update public.members m
       set pledge_class_id = o.class_id,
           fraternal_position = o.ord
      from (
        select (c ->> 'class_id')::uuid as class_id,
               mid.id::uuid as member_id,
               mid.ord::numeric as ord
          from jsonb_array_elements(p_classes) as c,
               jsonb_array_elements_text(c -> 'member_ids')
                 with ordinality as mid(id, ord)
      ) o
     where m.id = o.member_id
       and m.chapter_id = p_chapter_id
    returning m.*;

  perform set_config('frapp.fraternal_order_explicit', 'off', true);
end;
$$;

comment on function public.set_fraternal_order(uuid, jsonb) is
  'Writes the order of one or more pledge classes (PUT /v1/pledge-classes/members-order), all or none; refuses a stale list with FR409. See 20261210191314_fraternal_order.sql.';

-- ── 3. Ordering a class by its typed numbers ───────────────────────────────
--
-- Two uses, one function:
--
--   p_member_ids null (the seeding below): each listed class is renumbered
--   1..n by order number (blanks last), then last name.
--
--   p_member_ids given (a legacy editor's number change, through
--   `PledgeClassService.assign`): only those members move. Everyone else
--   keeps their place in the class's stored order, and each listed member is
--   put at the place their new number names (number 3 is third), so one
--   typed number never undoes an order set by drag. A legacy drag sends
--   every member of the class with numbers 1..n, so the class takes exactly
--   that order.

create or replace function public.rank_pledge_classes_by_order_number(
  p_chapter_id uuid,
  p_class_ids uuid[],
  p_member_ids uuid[] default null
)
returns setof public.members
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
begin
  if p_member_ids is null then
    return query
      update public.members m
         set fraternal_position = r.ord
        from (
          select x.id,
                 row_number() over (
                   partition by x.pledge_class_id
                   order by x.order_number asc nulls last,
                            public.fraternal_name_key(x.user_id) asc
                 )::numeric as ord
            from public.members x
           where x.chapter_id = p_chapter_id
             and x.pledge_class_id = any (p_class_ids)
        ) r
       where m.id = r.id
      returning m.*;
    return;
  end if;

  return query
    with base as (
      select x.id, x.pledge_class_id, x.order_number, x.fraternal_position,
             public.fraternal_name_key(x.user_id) as key,
             (x.id = any (p_member_ids)) as moved
        from public.members x
       where x.chapter_id = p_chapter_id
         and x.pledge_class_id = any (p_class_ids)
    ),
    stayed as (
      select b.id,
             row_number() over (
               partition by b.pledge_class_id
               order by b.fraternal_position asc nulls last, b.key asc
             )::numeric as place
        from base b
       where not b.moved
    ),
    placed as (
      select b.id,
             row_number() over (
               partition by b.pledge_class_id
               -- A moved member goes just ahead of whoever holds their number's
               -- place now; one with no number goes last.
               order by coalesce(s.place,
                                 coalesce(b.order_number::numeric, 1000000) - 0.5) asc,
                        b.moved desc,
                        b.key asc
             )::numeric as ord
        from base b
        left join stayed s on s.id = b.id
    )
    update public.members m
       set fraternal_position = p.ord
      from placed p
     where m.id = p.id
    returning m.*;
end;
$$;

comment on function public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]) is
  'Orders listed pledge classes by typed order numbers: the whole class when p_member_ids is null (seeding), else only those members, placed at their number among the stored order (legacy number edits through PUT /v1/pledge-classes/assignments). See 20261210191314_fraternal_order.sql.';

revoke execute on function public.set_fraternal_order(uuid, jsonb) from public;
revoke execute on function public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.set_fraternal_order(uuid, jsonb) from anon;
    revoke execute on function public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]) from anon;
    revoke execute on function public.fraternal_name_key(uuid) from anon;
    revoke execute on function public.members_land_in_fraternal_order() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.set_fraternal_order(uuid, jsonb) from authenticated;
    revoke execute on function public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]) from authenticated;
    revoke execute on function public.fraternal_name_key(uuid) from authenticated;
    revoke execute on function public.members_land_in_fraternal_order() from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.set_fraternal_order(uuid, jsonb) to service_role;
    grant execute on function public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]) to service_role;
    grant execute on function public.fraternal_name_key(uuid) to service_role;
  end if;
end
$$;

-- ── 4. Seeding from the numbers chapters already typed ─────────────────────

create table if not exists public._members_order_backup_6529 (
  member_id uuid primary key,
  chapter_id uuid not null,
  pledge_class_id uuid,
  order_number integer,
  fraternal_position numeric,
  backed_up_at timestamptz not null default now()
);
alter table public._members_order_backup_6529 enable row level security;
comment on table public._members_order_backup_6529 is
  'The members'' class, order number and position just before 20261210191314_fraternal_order.sql seeded fraternal_position (#6529). Drop once the seeded order is confirmed.';

insert into public._members_order_backup_6529
  (member_id, chapter_id, pledge_class_id, order_number, fraternal_position)
select m.id, m.chapter_id, m.pledge_class_id, m.order_number, m.fraternal_position
  from public.members m
 where m.pledge_class_id is not null or m.order_number is not null
on conflict (member_id) do nothing;

do $$
declare
  r record;
begin
  for r in
    select m.chapter_id, array_agg(distinct m.pledge_class_id) as class_ids
      from public.members m
     where m.pledge_class_id is not null
       and m.order_number is not null
       and not exists (
         select 1 from public.members p
          where p.pledge_class_id = m.pledge_class_id
            and p.fraternal_position is not null
       )
     group by m.chapter_id
  loop
    perform public.rank_pledge_classes_by_order_number(r.chapter_id, r.class_ids);
  end loop;
end
$$;

-- ── 5. Who may change it ───────────────────────────────────────────────────
-- members:order goes wherever roles:manage is. New chapters get it from
-- STARTING_ROLE_TIERS. As 20261116135639_predictions.sql: tiers first, then a
-- role holding the source key on its own; a role that already switched the
-- new key off keeps that.

update public.role_tiers
   set permissions = permissions || array['members:order']
 where permissions @> array['roles:manage']
   and not (permissions @> array['members:order']);

update public.roles
   set permission_overrides =
         permission_overrides || jsonb_build_object('members:order', true)
 where permissions @> array['roles:manage']
   and not ('*' = any (permissions))
   and not ('members:order' = any (permissions))
   and not (permission_overrides ? 'members:order');
