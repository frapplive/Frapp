-- A member's own AI app, connected to one chapter (#8039).
--
-- spec/behavior/ai.md § Connected AI apps owns the rule. A member connects
-- Claude or ChatGPT on Frapp's connect page; the app then calls the API's
-- `/mcp` with a token Supabase Auth's OAuth server gives it.
--
-- 1. `ai_connections`: one row per connection: who, which chapter, which app.
--    The chapter is picked when connecting and never follows the one open in
--    Frapp. It hangs off the membership, so leaving the chapter ends it. RLS
--    on and no client policy: the API only (service role), beside the read
--    the token hook needs.
-- 2. `custom_access_token_hook` gives a token made for an app an identity of
--    its own. As Supabase issues it, such a token is the member's own sign-in:
--    PostgREST and Storage answer it, and Auth lets it change the member's
--    account. So its `sub` becomes the connection's id, which names no user in
--    Auth; its `role` becomes `ai_connection`, which is deliberately NOT a
--    Postgres role, so PostgREST, Storage and Realtime can't act as it; and
--    its `aud` becomes `frapp-mcp`, the only one `/mcp` takes. Never create a
--    role by that name. The member's email and metadata come off it.
--    A sign-in that asks for `openid` is refused whole. Auth answers it with an
--    ID token beside the access token, which this hook never sees and which
--    Auth itself then takes as the member's own sign-in.
--    An app's token with no connection behind it is refused, and so is one the
--    hook fails on: everywhere else in this hook a failure lets the token
--    through unchanged, which here would hand the app the member's own
--    sign-in. The ordinary path is unchanged.
--
-- Promote: before the OAuth server is turned on for the project, never after.
-- Undo: turn the OAuth server off first, then put back the function from
-- 20261124203152_councils.sql and drop the table.
--
-- Locks: the foreign key takes SHARE ROW EXCLUSIVE on `members` for the moment
-- it is added. No rows are touched. Safe to apply twice.

-- 1. ------------------------------------------------------------------------

create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null,
  user_id uuid not null,
  -- `auth.oauth_clients.id`. No foreign key: Supabase owns that schema.
  client_id uuid not null,
  app text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint ai_connections_app_check check (app in ('claude', 'chatgpt')),
  constraint ai_connections_member_fkey foreign key (user_id, chapter_id)
    references public.members (user_id, chapter_id) on delete cascade,
  constraint ai_connections_one_per_client unique (user_id, client_id)
);

create index if not exists ai_connections_member
  on public.ai_connections (user_id, chapter_id);

alter table public.ai_connections enable row level security;

comment on table public.ai_connections is
  'A member''s own AI app (Claude, ChatGPT) connected to one chapter (#8039). Its id is the `sub` of the app''s tokens. API only.';

-- 2. ------------------------------------------------------------------------

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_claims          jsonb;
  v_user_id         uuid;
  v_active          uuid;
  v_membership_count int;
  v_for_app         boolean := false;
  v_connection_id   uuid;
begin
  v_claims := event->'claims';

  -- A token for an app, by any of the three marks Auth leaves: a refresh
  -- carries no `authentication_method` of its own.
  v_for_app := (v_claims ? 'client_id')
    or coalesce(event->>'authentication_method', '') like 'oauth_provider/%'
    or coalesce(v_claims->>'amr', '') like '%oauth_provider/%';

  if v_for_app then
    if coalesce(v_claims->>'scope', 'openid') ~ '(^|\s)openid(\s|$)' then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403,
        'message', 'Frapp does not share a sign-in with apps.'
      ));
    end if;

    select c.id
      into v_connection_id
      from public.ai_connections c
      join public.users u on u.id = c.user_id
     where u.supabase_auth_id = (event->>'user_id')::uuid
       and u.deleted_at is null
       and c.client_id = (v_claims->>'client_id')::uuid;

    if v_connection_id is null then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403,
        'message', 'This connection to Frapp has ended.'
      ));
    end if;

    return jsonb_set(event, '{claims}', (v_claims - 'active_chapter_id') || jsonb_build_object(
      'sub', v_connection_id,
      'role', 'ai_connection',
      'aud', 'frapp-mcp',
      'email', '',
      'phone', '',
      'app_metadata', '{}'::jsonb,
      'user_metadata', '{}'::jsonb
    ));
  end if;

  select u.id, u.active_chapter_id
    into v_user_id, v_active
    from public.users u
   where u.supabase_auth_id = (event->>'user_id')::uuid;

  -- No app-side profile yet (sign-up before the AuthSyncInterceptor runs).
  if v_user_id is null then
    return event;
  end if;

  -- A persisted selection only counts while the membership still exists. It
  -- counts whatever the tenant's kind: the person chose it.
  if v_active is not null then
    if not exists (
      select 1
        from public.members m
       where m.user_id = v_user_id
         and m.chapter_id = v_active
    ) then
      v_active := null;
    end if;
  end if;

  -- Auto-resolve only when the person belongs to exactly one chapter-kind
  -- tenant (#5933). A council membership beside it doesn't make the default
  -- ambiguous, and a council alone is never the default: every shipped phone
  -- sends the claim to chapter routes.
  if v_active is null then
    select count(*) into v_membership_count
      from public.members m
      join public.chapters c on c.id = m.chapter_id
     where m.user_id = v_user_id
       and c.kind = 'chapter';

    if v_membership_count = 1 then
      select m.chapter_id into v_active
        from public.members m
        join public.chapters c on c.id = m.chapter_id
       where m.user_id = v_user_id
         and c.kind = 'chapter';
    end if;
  end if;

  if v_active is null then
    return event;
  end if;

  v_claims := jsonb_set(v_claims, '{active_chapter_id}', to_jsonb(v_active::text));
  return jsonb_set(event, '{claims}', v_claims);
exception
  when others then
    if v_for_app then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 503,
        'message', 'Frapp could not check this connection. Try again.'
      ));
    end if;
    -- Never block an ordinary sign-in (20260802120000's header note).
    return event;
end;
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant select (id, user_id, client_id) on table public.ai_connections to supabase_auth_admin;
    drop policy if exists "auth_admin_can_read_ai_connections" on public.ai_connections;
    create policy "auth_admin_can_read_ai_connections"
      on public.ai_connections
      as permissive
      for select
      to supabase_auth_admin
      using (true);
  end if;
end
$$;
