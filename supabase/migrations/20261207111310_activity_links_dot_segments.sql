-- Activity links: a Google path the URL parser would rewrite is never gathered
-- (#4928).
--
-- `activity_action_links` matched a `docs.google.com` path as written, while
-- both TypeScript callers of `signUpLinkKind` (`@repo/validation`) pass
-- `URL.pathname`, which the WHATWG parser has already rewritten: dot segments
-- resolved and `\` read as `/`. So
-- `https://docs.google.com/forms/../presentation/d/x` was gathered here (the
-- raw path starts `/forms/`), while the matcher saw `/presentation/d/x`: the
-- link showed on Activity under its bare host and its title read was refused
-- for good. `/a/b\c/forms/d/x` did the same through the Workspace prefix.
--
-- A `docs.google.com` path is now gathered only when it holds no `\` and no
-- `.` or `..` segment (in any spelling the parser resolves: `%2e` for either
-- dot; the path is already lowercased, so `%2E` reads as `%2e`). For such a
-- path the parser changes nothing the match reads, so the two copies see the
-- same path. Only the Google branch reads the path; every other host is
-- matched by host alone, so it is left as it was. Everything else is
-- `20261111030000_activity_links.sql`'s function unchanged.
-- `sign-up-link-fixtures.json` holds the URLs both copies must refuse.
--
-- No backfill: a row already indexed from such a link stays until its
-- message is edited or deleted. Nobody posts one by accident.

create or replace function public.activity_action_links(body text)
returns table (url text, host text)
language sql
immutable
set search_path = public, pg_temp
as $$
  select distinct u.url, u.host
  from (
    select
      cleaned as url,
      substring(cleaned from '^[a-zA-Z]+://([^/?#]*)') as authority,
      regexp_replace(
        lower(substring(cleaned from '^[a-zA-Z]+://([^/:?#@]+)(?::[0-9]*)?(?:[/?#]|$)')),
        '^www\.',
        ''
      ) as host,
      lower(coalesce(substring(cleaned from '^[a-zA-Z]+://[^/?#]+(/[^?#]*)'), '/'))
        as path
    from (
      select regexp_replace(m[1], '[.,;:!?''"*_~]+$', '') as cleaned
      from regexp_matches(
        coalesce(body, ''),
        '(https?://[^\s<>()\[\]{}"''`]+)',
        'gi'
      ) as m
    ) raw
  ) u
  where u.host is not null
    and position('@' in u.authority) = 0
    and (
      -- `/a/<domain>/` is a Google Workspace account's prefix.
      (u.host = 'docs.google.com'
        and u.path ~ '^(/a/[^/]+)?/(forms|spreadsheets|document)/'
        -- Nothing the URL parser rewrites before a TypeScript caller reads
        -- the path: a `\` (read as `/`) or a dot segment (`.`, `..`,
        -- `%2e`, `.%2e` ...), which it resolves.
        and position('\' in u.path) = 0
        and u.path !~ '(^|/)(\.|%2e){1,2}(/|$)')
      or u.host = 'forms.gle'
      or u.host in ('forms.office.com', 'forms.microsoft.com',
                    'forms.cloud.microsoft')
      or u.host = 'typeform.com' or u.host like '%.typeform.com'
      or u.host = 'signupgenius.com' or u.host like '%.signupgenius.com'
      or u.host = 'calendly.com'
    )
$$;
