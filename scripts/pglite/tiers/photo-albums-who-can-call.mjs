import { db, miss } from "../harness.mjs";

// ─── Structural: who may call the photo album functions (20261226003208) ────
//
// Every photo album read takes the reader's channels and blocked members as
// arguments and believes them, so a member who could call one directly would
// see every locked channel's photos. Only the API's role may.
//
// Supabase grants `anon` and `authenticated` each new function directly
// (`DEFAULT_PRIVILEGES_SQL` in bootstrap.mjs does the same here), and a
// function dropped and made again for a new return type loses the revoke it
// had. So the client roles are checked against every function in the schema
// with "album" in its name, plus the two channel helpers without it: a new one
// is covered by being there. The API's role is checked by exact signature,
// which also catches a function the API calls being renamed or re-typed.
console.log(
  "\n=== Structural: who may call the photo album functions (20261226003208) ===",
);
{
  const FOR_THE_API = [
    "chat_channel_open_to_chapter(chat_channels)",
    "chat_channel_can_keep_album(chat_channels)",
    "shown_photo_albums(uuid,uuid[])",
    "photo_album_channel_ids(uuid,uuid)",
    "visible_photo_album_photos(uuid,uuid,uuid[],uuid[])",
    "photo_album_summaries(uuid,uuid[],uuid[],uuid)",
    "photo_album_page(uuid,uuid,uuid[],uuid[],timestamp with time zone,uuid,integer)",
    "channel_photo_attachments(uuid,uuid,timestamp with time zone,uuid,integer,uuid[])",
    "add_photo_album_photos(uuid,uuid,uuid,jsonb,integer,uuid,boolean,uuid)",
    "set_channel_photo_album(uuid,uuid,boolean,text,uuid)",
  ];
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });

  try {
    const functions = (
      await db.query(
        `select p.proname as name, p.oid::regprocedure::text as signature,
                has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
                has_function_privilege('service_role', p.oid, 'execute') as service_role
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace
            and (p.proname like '%album%'
                 or p.proname in ('chat_channel_open_to_chapter', 'channel_photo_attachments'))
          order by 2`,
      )
    ).rows;
    const open = functions.filter((f) => f.anon || f.authenticated);
    check(
      "no client role may call a photo album function, a trigger's included",
      functions.length > FOR_THE_API.length && open.length === 0,
      open.length > 0 ? open : functions.map((f) => f.signature),
    );

    const missing = FOR_THE_API.filter(
      (signature) =>
        !functions.some((f) => f.signature === signature && f.service_role),
    );
    check(
      "the API's role may call each one the API uses",
      missing.length === 0,
      { missing, found: functions.map((f) => f.signature) },
    );

    const twice = functions.filter(
      (f) => functions.filter((other) => other.name === f.name).length > 1,
    );
    check(
      "each has one version, so no caller reaches an older one without the rule",
      twice.length === 0,
      twice.map((f) => f.signature),
    );
  } catch (e) {
    check(
      "photo album grants were read",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
