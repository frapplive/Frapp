-- Reordering the roles in one of a chapter's lists in one write (#4596).
--
-- Move up and Move down on Roles (#6029) used to send two or more
-- `PATCH /v1/roles/:id` calls in a row, so a failure halfway left the list
-- half moved. `PUT /v1/roles/order` sends the list's roles in their new order;
-- the API works out each role's new `display_order` and the rank rules, then
-- calls this once, so every order changes or none does.
--
-- `display_order` only orders roles inside one list (a tier, outside the
-- tiers, or the roles members pick themselves): rank reads the tier first
-- (`compareRolesByRank`), so no order written here changes anyone's rank or
-- permissions.
--
-- The function locks the chapter's roles, then refuses (`check_violation`,
-- 23514, which the API answers as 409) unless every id is one of the
-- chapter's roles, named once, with an order for each. Holding the lock
-- across the check and the write means a role deleted by another officer in
-- between is refused rather than silently skipped.
--
-- Security invoker, like `reorder_role_tiers`: the API calls it with the
-- service role. Not an RPC for anyone else.

create or replace function public.reorder_roles(
  p_chapter_id uuid,
  p_ids uuid[],
  p_orders integer[]
)
returns setof public.roles
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_found integer;
begin
  if p_ids is null
     or p_orders is null
     or cardinality(p_ids) = 0
     or cardinality(p_ids) <> cardinality(p_orders)
     or (select count(distinct x) from unnest(p_ids) as x) <> cardinality(p_ids)
     or exists (select 1 from unnest(p_orders) as o where o is null)
  then
    raise exception 'reorder_roles: each role must be named once, with an order'
      using errcode = 'check_violation';
  end if;

  perform 1
     from public.roles r
    where r.chapter_id = p_chapter_id
      for update;

  select count(*)
    into v_found
    from public.roles r
   where r.chapter_id = p_chapter_id
     and r.id = any (p_ids);

  if v_found <> cardinality(p_ids) then
    raise exception 'reorder_roles: a role is not one of the chapter''s'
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

comment on function public.reorder_roles(uuid, uuid[], integer[]) is
  'Sets each named role''s display_order to the matching entry of p_orders in one statement; refuses (check_violation) unless every id is one of the chapter''s roles, named once (PUT /v1/roles/order). See 20261130200544_reorder_roles.sql.';

revoke execute on function public.reorder_roles(uuid, uuid[], integer[]) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.reorder_roles(uuid, uuid[], integer[]) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.reorder_roles(uuid, uuid[], integer[]) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.reorder_roles(uuid, uuid[], integer[]) to service_role;
  end if;
end
$$;
