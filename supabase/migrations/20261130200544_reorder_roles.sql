-- Reordering the roles in one of a chapter's lists in one write (#4596).
--
-- Move up and Move down on Roles (#6029) used to send two or more
-- `PATCH /v1/roles/:id` calls in a row, so a failure halfway left the list
-- half moved. `PUT /v1/roles/order` sends the list's roles in their new order
-- with the order the caller planned from; the API checks that against the
-- list it reads, works out each role's new `display_order` and the rank
-- rules, then calls this once, so every order changes or none does.
--
-- Order is not cosmetic: it breaks ties within a tier (`compareRolesByRank`,
-- the presidency claim walk), which is why the API applies the rank rules to
-- every role it writes.
--
-- The API read the list without a lock, so it also sends the whole list as it
-- read it (`p_list_*`: each role's id, order, tier and self-assignable flag).
-- With the chapter's roles locked, the function refuses (`check_violation`,
-- 23514, which the API answers as 409) unless:
--
--   each id to write is named once, with an order, and is in the list;
--   every role in the list is still the chapter's, with the order, tier and
--   flag it was read with.
--
-- So a role another officer moved to another tier, reordered or deleted
-- between the API's read and this write is never written over.
--
-- Security invoker, like `reorder_role_tiers`: the API calls it with the
-- service role. Not an RPC for anyone else.

create or replace function public.reorder_roles(
  p_chapter_id uuid,
  p_ids uuid[],
  p_orders integer[],
  p_list_ids uuid[],
  p_list_orders integer[],
  p_list_tier_ids uuid[],
  p_list_self_assignable boolean[]
)
returns setof public.roles
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_unchanged integer;
begin
  if p_ids is null
     or p_orders is null
     or p_list_ids is null
     or cardinality(p_ids) = 0
     or cardinality(p_ids) <> cardinality(p_orders)
     or cardinality(p_list_ids) <> coalesce(cardinality(p_list_orders), -1)
     or cardinality(p_list_ids) <> coalesce(cardinality(p_list_tier_ids), -1)
     or cardinality(p_list_ids) <> coalesce(cardinality(p_list_self_assignable), -1)
     or (select count(distinct x) from unnest(p_ids) as x) <> cardinality(p_ids)
     or (select count(distinct x) from unnest(p_list_ids) as x) <> cardinality(p_list_ids)
     or exists (select 1 from unnest(p_orders) as o where o is null)
     or not (p_list_ids @> p_ids)
  then
    raise exception 'reorder_roles: each role must be named once, with an order, from the list'
      using errcode = 'check_violation';
  end if;

  perform 1
     from public.roles r
    where r.chapter_id = p_chapter_id
      for update;

  select count(*)
    into v_unchanged
    from public.roles r
    join unnest(p_list_ids, p_list_orders, p_list_tier_ids, p_list_self_assignable)
      as l(id, ord, tier_id, self_assignable)
      on r.id = l.id
   where r.chapter_id = p_chapter_id
     and r.display_order = l.ord
     and r.tier_id is not distinct from l.tier_id
     and r.self_assignable is not distinct from l.self_assignable;

  if v_unchanged <> cardinality(p_list_ids) then
    raise exception 'reorder_roles: the list changed since it was read'
      using errcode = 'check_violation';
  end if;

  return query
    update public.roles r
       set display_order = o.ord
      from unnest(p_ids, p_orders) as o(id, ord)
     where r.id = o.id
       and r.chapter_id = p_chapter_id
    returning r.*;
end;
$$;

comment on function public.reorder_roles(uuid, uuid[], integer[], uuid[], integer[], uuid[], boolean[]) is
  'Sets each named role''s display_order to the matching entry of p_orders in one statement; refuses (check_violation) unless every id is named once and in p_list_ids, and every list role still has the order, tier and self_assignable it was read with (PUT /v1/roles/order). See 20261130200544_reorder_roles.sql.';

revoke execute on function public.reorder_roles(uuid, uuid[], integer[], uuid[], integer[], uuid[], boolean[]) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.reorder_roles(uuid, uuid[], integer[], uuid[], integer[], uuid[], boolean[]) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.reorder_roles(uuid, uuid[], integer[], uuid[], integer[], uuid[], boolean[]) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.reorder_roles(uuid, uuid[], integer[], uuid[], integer[], uuid[], boolean[]) to service_role;
  end if;
end
$$;
