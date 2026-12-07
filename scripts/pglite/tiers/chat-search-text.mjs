import { db, miss } from "../harness.mjs";

// ─── Chat search with text, one call (#3604) ─────────────────────────────────
//
// `search_chat_messages_text` answers `GET /v1/search` when `q` has text. It
// replaced PostgREST GETs batched 100 channels at a time, which repeated the
// full-text match per batch and carried the query in every URL. This tier
// proves it answers what those GETs did:
// - it reads only the channels it is handed, never a sibling in the chapter;
// - it matches through `content_search` with the `websearch` / `english`
//   parse (stemming, quoted phrases, `-` negation);
// - deleted messages and thread replies never come back;
// - the sender, the date bounds and each trait narrow as the filtered
//   function's do, a message with two attachments coming back once;
// - the answer is newest first with the id tie-break, cut at the limit;
// - an empty query matches nothing, and an unknown trait is an error.
try {
  const CH = "f3604000-0000-4000-8000-000000000001";
  const U = { a: "f3604000-0000-4000-8000-0000000000aa", b: "f3604000-0000-4000-8000-0000000000bb" };
  const C = {
    one: "f3604000-0000-4000-8000-0000000c0001",
    two: "f3604000-0000-4000-8000-0000000c0002",
    hidden: "f3604000-0000-4000-8000-0000000c0003",
  };
  const M = (n) => `f3604000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const at = (m) => `timestamptz '2026-11-01T12:00:00Z' - interval '${m} minutes'`;
  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Search text', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${U.a}', gen_random_uuid(), 'st-a@example.com', 'A'),
      ('${U.b}', gen_random_uuid(), 'st-b@example.com', 'B');
    insert into chat_channels (id, chapter_id, name, type) values
      ('${C.one}', '${CH}', 'one', 'PUBLIC'),
      ('${C.two}', '${CH}', 'two', 'PUBLIC'),
      ('${C.hidden}', '${CH}', 'hidden', 'PUBLIC');
    -- channel one: 12 budget messages from A at minutes 1..12, plus one that
    -- does not match
    insert into chat_messages (id, channel_id, sender_id, content, created_at)
      select ('f3604000-0000-4000-8000-' || lpad((100 + g)::text, 12, '0'))::uuid,
             '${C.one}', '${U.a}', 'budget item ' || g, timestamptz '2026-11-01T12:00:00Z' - g * interval '1 minute'
      from generate_series(1, 12) g;
    insert into chat_messages (id, channel_id, sender_id, content, created_at) values
      ('${M(150)}', '${C.one}', '${U.a}', 'lunch order', ${at(0)});
    -- channel two: B's traits, all matching "budgets" by stem
    insert into chat_messages (id, channel_id, sender_id, content, kind, created_at) values
      ('${M(201)}', '${C.two}', '${U.b}', 'budgets at https://example.com', 'text', ${at(100)}),
      ('${M(202)}', '${C.two}', '${U.b}', 'budget poll', 'poll', ${at(101)}),
      ('${M(203)}', '${C.two}', '${U.b}', 'budget files', 'text', ${at(102)}),
      ('${M(204)}', '${C.two}', '${U.b}', 'budget photo', 'text', ${at(103)}),
      ('${M(205)}', '${C.two}', '${U.b}', 'budget untyped file', 'text', ${at(104)}),
      ('${M(206)}', '${C.two}', '${U.b}', 'draft budget', 'text', ${at(6.5)});
    -- never returned: deleted, a thread reply, and the channel not handed over
    insert into chat_messages (id, channel_id, sender_id, content, is_deleted, created_at) values
      ('${M(301)}', '${C.two}', '${U.b}', 'gone budget', true, ${at(0)});
    insert into chat_messages (id, channel_id, sender_id, content, thread_root_id, created_at) values
      ('${M(302)}', '${C.two}', '${U.b}', 'reply budget', '${M(201)}', ${at(0)});
    insert into chat_messages (id, channel_id, sender_id, content, created_at) values
      ('${M(303)}', '${C.hidden}', '${U.b}', 'hidden budget', ${at(0)});
    insert into chat_message_attachments (message_id, channel_id, bucket, storage_path, filename, content_type) values
      ('${M(203)}', '${C.two}', 'chat', 'p/203a', 'a.pdf', 'application/pdf'),
      ('${M(203)}', '${C.two}', 'chat', 'p/203b', 'b.pdf', 'application/pdf'),
      ('${M(204)}', '${C.two}', 'chat', 'p/204', 'c.png', 'image/png'),
      ('${M(205)}', '${C.two}', 'chat', 'p/205', 'd', null),
      ('${M(303)}', '${C.hidden}', 'chat', 'p/303', 'e.png', 'image/png');
  `);

  const handed = `array['${C.two}', '${C.one}']::uuid[]`;
  const ids = async (q, sender = null, after = null, before = null, has = [], limit = 10) =>
    (
      await db.query(
        `select id from public.search_chat_messages_text(${handed}, $1, $2, $3, $4, $5, $6)`,
        [q, sender, after, before, has, limit],
      )
    ).rows
      .map((r) => r.id.slice(-3))
      .join(",");

  const SCENARIOS = [
    {
      name: "a text search returns the overall newest 10 matches across the handed channels (#3604)",
      got: await ids("budget"),
      want: "101,102,103,104,105,106,206,107,108,109",
    },
    {
      name: "it reaches the older channel past the newer one's matches, and stems (#3604)",
      got: await ids("budgets", null, null, "2026-11-01T11:53:00Z"),
      want: "108,109,110,111,112,201,202,203,204,205",
    },
    {
      name: "websearch syntax: a quoted phrase and a negated word (#3604)",
      got: `${await ids('"draft budget"')}|${await ids("budget -item")}`,
      want: "206|206,201,202,203,204,205",
    },
    {
      name: "has=link, has=poll and has=file narrow by trait, one row per message (#3604)",
      got: `${await ids("budget", null, null, null, ["link"])}|${await ids("budget", null, null, null, ["poll"])}|${await ids("budget", null, null, null, ["file"])}`,
      want: "201|202|203,204,205",
    },
    {
      name: "has=image is an image content type only; file,image is the same (#3604)",
      got: `${await ids("budget", null, null, null, ["image"])}|${await ids("budget", null, null, null, ["file", "image"])}`,
      want: "204|204",
    },
    {
      name: "a sender narrows within the handed channels (#3604)",
      got: await ids("budget", U.b),
      want: "206,201,202,203,204,205",
    },
    {
      name: "after is inclusive and before exclusive (#3604)",
      got: await ids("budget", null, "2026-11-01T11:57:00Z", "2026-11-01T11:59:00Z"),
      want: "102,103",
    },
    {
      name: "the limit cuts the newest first (#3604)",
      got: await ids("budget", null, null, null, [], 3),
      want: "101,102,103",
    },
    {
      name: "an empty or blank query matches nothing (#3604)",
      got: `${await ids("")}|${await ids("   ")}`,
      want: "|",
    },
  ];

  let unknown;
  try {
    await ids("budget", null, null, null, ["evil"]);
    unknown = "no error";
  } catch (e) {
    unknown = String(e?.message ?? e).includes("unknown has value") ? "refused" : String(e?.message ?? e);
  }
  SCENARIOS.push({
    name: "an unknown trait is refused, not ignored (#3604)",
    got: unknown,
    want: "refused",
  });

  const grants = (
    await db.query(
      `select r.rolname, has_function_privilege(r.rolname,
         'public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer)', 'execute') as ok
         from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role') order by r.rolname`,
    )
  ).rows
    .map((r) => `${r.rolname}:${r.ok}`)
    .join(",");
  SCENARIOS.push({
    name: "only service_role may run it (#3604)",
    got: grants,
    want: "anon:false,authenticated:false,service_role:true",
  });

  for (const s of SCENARIOS) {
    if (s.got === s.want) {
      console.log(`OK    ${s.name}`);
    } else {
      miss();
      console.log(`MISS  ${s.name}\n        ↳ expected ${s.want}, got ${s.got}`);
    }
  }

  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id in ('${U.a}', '${U.b}');
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  chat search with text (#3604)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
