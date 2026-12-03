import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT, db, miss } from "../harness.mjs";

// ─── A thread's reply count counts only replies that aren't deleted (#6504) ──
//
// `chat_messages.thread_reply_count` is kept by triggers the Jest suites never
// run (`20261203203926_chat_thread_reply_count_live.sql`). What each scenario
// pins:
// - a reply counts; one inserted already deleted doesn't;
// - deleting a reply takes it off, once, however often it is deleted;
// - undeleting puts it back; removing a live reply's row takes it off, a
//   deleted one's doesn't; the count never goes below 0;
// - the migration's own backfill corrects a wrong count, including a parent
//   whose reply rows are all gone, and leaves a right one alone;
// - the trigger functions aren't callable by a client role.
try {
  const CH = "f3f3f3f3-0000-4000-8000-000000006504";
  const U = "f4f4f4f4-0000-4000-8000-000000006504";
  const GEN = "f5f5f5f5-0000-4000-8000-000000006504";
  const ROOT = "f6f6f6f6-0000-4000-8000-000000006504";
  const LONE = "f6f6f6f6-0000-4000-8000-000000006505";
  const R = (n) => `f7f7f7f7-0000-4000-8000-00000000650${n}`;
  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Count', 'U');
    insert into users (id, supabase_auth_id, email, display_name) values
      ('${U}', gen_random_uuid(), 'thr-count@example.com', 'P');
    insert into chat_channels (id, chapter_id, name, type, member_ids) values
      ('${GEN}', '${CH}', 'general', 'PUBLIC', '{}'::uuid[]);
    insert into chat_messages (id, channel_id, sender_id, content) values
      ('${ROOT}', '${GEN}', '${U}', 'root'),
      ('${LONE}', '${GEN}', '${U}', 'lone root');
  `);
  const count = async (id = ROOT) =>
    String(
      (
        await db.query(
          `select thread_reply_count as n from chat_messages where id = $1`,
          [id],
        )
      ).rows[0]?.n,
    );
  const run = async (sql) => {
    await db.exec(sql);
    return count();
  };

  const afterInserts = await run(`
    insert into chat_messages (id, channel_id, sender_id, content, thread_root_id) values
      ('${R(1)}', '${GEN}', '${U}', 'one', '${ROOT}'),
      ('${R(2)}', '${GEN}', '${U}', 'two', '${ROOT}'),
      ('${R(3)}', '${GEN}', '${U}', 'three', '${ROOT}');
    insert into chat_messages (id, channel_id, sender_id, content, thread_root_id, is_deleted) values
      ('${R(4)}', '${GEN}', '${U}', '[message deleted]', '${ROOT}', true);
  `);
  const afterDelete = await run(
    `update chat_messages set is_deleted = true where id = '${R(1)}'`,
  );
  const afterDeleteAgain = await run(
    `update chat_messages set is_deleted = true where id = '${R(1)}'`,
  );
  const afterUndelete = await run(
    `update chat_messages set is_deleted = false where id = '${R(1)}'`,
  );
  const afterPurgeLive = await run(
    `delete from chat_messages where id = '${R(2)}'`,
  );
  const afterPurgeDeleted = await run(
    `delete from chat_messages where id = '${R(4)}'`,
  );
  const afterAllDeleted = await run(
    `update chat_messages set is_deleted = true where id in ('${R(1)}', '${R(3)}')`,
  );
  // The floor: a count already at 0 when a reply goes.
  await db.exec(
    `update chat_messages set thread_reply_count = 0 where id = '${ROOT}'`,
  );
  const afterFloor = await run(
    `update chat_messages set is_deleted = false where id = '${R(3)}';
     update chat_messages set thread_reply_count = 0 where id = '${ROOT}';
     update chat_messages set is_deleted = true where id = '${R(3)}'`,
  );

  // The backfill, as the migration file runs it: a wrong count on a parent
  // with replies, and on one whose reply rows are all gone.
  const backfill = readFileSync(
    join(
      REPO_ROOT,
      "supabase/migrations/20261203203926_chat_thread_reply_count_live.sql",
    ),
    "utf8",
  )
    .split("-- 3. Backfill -")
    .at(-1);
  await db.exec(`
    update chat_messages set is_deleted = false where id = '${R(3)}';
    update chat_messages set thread_reply_count = 7 where id in ('${ROOT}', '${LONE}');
  `);
  await db.exec(backfill);
  const afterBackfill = `${await count()} ${await count(LONE)}`;

  const grants = (
    await db.query(
      `select has_function_privilege('authenticated', 'public.chat_messages_count_thread_reply_delete()', 'execute')
           or has_function_privilege('authenticated', 'public.chat_messages_count_thread_reply_purge()', 'execute') as open`,
    )
  ).rows[0]?.open;

  const SCENARIOS = [
    {
      name: "a reply counts; one inserted already deleted doesn't",
      got: afterInserts,
      want: "3",
    },
    {
      name: "deleting a reply takes it off once, however often it is deleted",
      got: `${afterDelete} ${afterDeleteAgain}`,
      want: "2 2",
    },
    { name: "undeleting puts it back", got: afterUndelete, want: "3" },
    {
      name: "removing a live reply's row takes it off, a deleted one's doesn't",
      got: `${afterPurgeLive} ${afterPurgeDeleted}`,
      want: "2 2",
    },
    {
      name: "every reply deleted leaves 0, and it never goes below 0",
      got: `${afterAllDeleted} ${afterFloor}`,
      want: "0 0",
    },
    {
      name: "the migration's backfill corrects a wrong count, rows or none",
      got: afterBackfill,
      want: "1 0",
    },
    {
      name: "the count's trigger functions aren't callable by a signed-in client",
      got: String(grants),
      want: "false",
    },
  ];
  for (const s of SCENARIOS) {
    if (s.got === s.want) {
      console.log(`OK    ${s.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${s.name}\n        ↳ expected ${s.want}, got ${s.got}`,
      );
    }
  }

  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id = '${U}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  thread reply count\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
