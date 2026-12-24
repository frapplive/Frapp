import { db, miss } from "../harness.mjs";

// ─── Free months for bringing a chapter in (#8877) ──────────────────────────
//
// `record_chapter_referral` and `settle_chapter_referrals`. What each scenario
// catches:
// - a link that names a council, a chapter that never pays, or the chapter
//   itself records nothing, and a second link never replaces the first;
// - someone who is also in the chapter that brought it in doesn't count, and
//   the same people don't earn twice with it;
// - both sides get their months at once, and only once;
// - past the yearly limit the new chapter still gets its own.
//
// The numbers here are made up. The real ones are a private setting.

const scenarios = [];
const check = (name, got, want) =>
  scenarios.push({
    name,
    got: JSON.stringify(got),
    want: JSON.stringify(want),
  });
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

const start = async (name, columns = {}) => {
  const keys = ["name", "university", ...Object.keys(columns)];
  return one(
    `insert into chapters (${keys.join(", ")})
     values (${keys.map((_, i) => `$${i + 1}`).join(", ")})
     returning id`,
    [name, "Referral U", ...Object.values(columns)],
  );
};
const slugOf = async (id) =>
  (await one("select slug from tenant_slugs where chapter_id = $1", [id]))
    ?.slug;
let people = 0;
const person = async () => {
  people += 1;
  return (
    await one(
      `insert into users (supabase_auth_id, email, display_name)
       values (gen_random_uuid(), $1, 'Person') returning id`,
      [`referral-${people}@example.test`],
    )
  ).id;
};
const join = (user, chapter) =>
  rows("insert into members (user_id, chapter_id) values ($1, $2)", [
    user,
    chapter,
  ]);
const channelOf = async (chapter) =>
  (
    await one(
      "insert into chat_channels (chapter_id, name, type) values ($1, 'referral-general', 'PUBLIC') returning id",
      [chapter],
    )
  ).id;
const say = (channel, user, at, discordId = null) =>
  rows(
    "insert into chat_messages (channel_id, sender_id, content, created_at, external_message_id) values ($1, $2, 'hi', $3, $4)",
    [channel, user, at, discordId],
  );
const record = async (id, slug) =>
  (await one("select record_chapter_referral($1, $2) as r", [id, slug])).r;
const settle = async () =>
  (await one("select settle_chapter_referrals(2, 3, 2, 2) as n")).n;
const credits = (chapter) =>
  rows(
    "select reason, months from plan_credits where chapter_id = $1 order by created_at, reason",
    [chapter],
  );

await db.exec("begin");
try {
  const from = await start("Referral From", { billing_start: "new" });
  const fromSlug = await slugOf(from.id);
  const other = await start("Referral Other", { billing_start: "new" });
  const fresh = await start("Referral Fresh", { billing_start: "new" });
  const ours = await start("Referral On Us", { billing_start: "on_us" });

  const [school] = await rows(
    "insert into schools (name, short_name) values ('Referral U', 'RU') returning id",
  );
  const council = await start("Referral Council", {
    kind: "council",
    council_type: "other",
    council_school_id: school.id,
    recruitment_model: "none",
    org_archetype: "council",
  });

  check(
    "a council can't bring one in",
    await record(fresh.id, await slugOf(council.id)),
    false,
  );
  check("or be brought in", await record(council.id, fromSlug), false);
  check("a link can't name the chapter itself", await record(from.id, fromSlug), false);
  check(
    "a chapter that never pays can't bring one in",
    await record(fresh.id, await slugOf(ours.id)),
    false,
  );
  check("a link that names nobody records nothing", await record(fresh.id, "no-such-chapter"), false);
  check("a link records who brought it in", await record(fresh.id, fromSlug.toUpperCase()), true);
  await record(fresh.id, await slugOf(other.id));
  check(
    "a second link doesn't replace the first",
    (
      await one(
        "select from_chapter_id from chapter_referrals where new_chapter_id = $1",
        [fresh.id],
      )
    ).from_chapter_id,
    from.id,
  );

  const channel = await channelOf(fresh.id);
  const both = await person();
  await join(both, from.id);
  await join(both, fresh.id);
  const ada = await person();
  await join(ada, fresh.id);
  await say(channel, ada, "2026-10-28T17:00:00Z");
  await say(channel, ada, "2026-11-02T17:00:00Z");
  await say(channel, both, "2026-11-10T17:00:00Z");
  check("someone in both chapters doesn't count as a member", await settle(), 0);

  const ben = await person();
  await join(ben, fresh.id);
  check("or as a week", await settle(), 0);
  // Sunday night in New York is already Monday in UTC.
  await say(channel, ben, "2026-11-09T03:00:00Z");
  check("a week ends on Sunday night in New York", await settle(), 0);

  await say(channel, ben, "2026-11-10T17:00:00Z", "discord-1");
  check("a message brought over from Discord isn't one", await settle(), 0);

  await say(channel, ben, "2026-11-10T17:00:00Z");
  check("a chapter that is up and running settles", await settle(), 1);
  check("the new chapter gets its months", await credits(fresh.id), [
    { reason: "was_brought", months: 2 },
  ]);
  check("and so does the one that brought it in", await credits(from.id), [
    { reason: "brought", months: 2 },
  ]);
  check("once", await settle(), 0);

  const next = await start("Referral Next", { billing_start: "new" });
  await record(next.id, fromSlug);
  const nextChannel = await channelOf(next.id);
  await join(ada, next.id);
  await join(ben, next.id);
  const weeks = [
    "2026-10-28T17:00:00Z",
    "2026-11-02T17:00:00Z",
    "2026-11-10T17:00:00Z",
  ];
  for (const at of weeks) await say(nextChannel, ada, at);
  check("the same people don't count for a second chapter", await settle(), 0);
  const cal = await person();
  await join(cal, next.id);
  await join(await person(), next.id);
  for (const at of weeks) await say(nextChannel, cal, at);
  await settle();
  check("past the yearly limit the new one still gets its own", await credits(next.id), [
    { reason: "was_brought", months: 2 },
  ]);
  check("and the one that brought it in gets no more", (await credits(from.id)).length, 1);
} catch (e) {
  miss();
  console.log(
    `MISS  the free months tier ran (#8877)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
} finally {
  await db.exec("rollback");
}

for (const s of scenarios) {
  if (s.got === s.want) {
    console.log(`OK    ${s.name} (#8877)`);
  } else {
    miss();
    console.log(
      `MISS  ${s.name} (#8877)\n        ↳ expected ${s.want}, got ${s.got}`,
    );
  }
}
