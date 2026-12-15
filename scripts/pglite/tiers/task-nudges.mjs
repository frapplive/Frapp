import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: a task is nudged at most once a day, by anyone (#8003) ===",
);
{
  // The API refuses a second nudge inside the day, but only `record_task_nudge`
  // holds it when two presses race, and every unit suite mocks the RPC. This
  // is the CI-run proof that the window holds across senders, that a chat
  // reminder doesn't spend it, and that the reminders' insert trigger moves
  // `reminder_count`, `last_nudged_at` and `last_nudged_by` on a nudge only.
  const CHAPTER = "a8003000-0000-4000-8000-00000000000c";
  const GIVER = "a8003000-0000-4000-8000-0000000000a1";
  const OFFICER = "a8003000-0000-4000-8000-0000000000a2";
  const MEMBER = "a8003000-0000-4000-8000-0000000000a3";
  const TASK = "a8003000-0000-4000-8000-0000000000f1";
  const OTHER = "a8003000-0000-4000-8000-0000000000f2";
  const CHANNEL = "a8003000-0000-4000-8000-0000000000f3";
  const MESSAGE = "a8003000-0000-4000-8000-0000000000f4";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const nudge = async (taskId, sender, window = 86400) =>
    (
      await db.query(
        `select record_task_nudge($1, $2, $3, $4, $5) as counted`,
        [CHAPTER, taskId, sender, MEMBER, window],
      )
    ).rows[0].counted;
  const taskRow = async (taskId) =>
    (
      await db.query(
        `select reminder_count, last_nudged_at, last_nudged_by from tasks where id = $1`,
        [taskId],
      )
    ).rows[0];

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${GIVER}', gen_random_uuid(), 'a8003a@example.test', 'Giver'),
        ('${OFFICER}', gen_random_uuid(), 'a8003b@example.test', 'Officer'),
        ('${MEMBER}', gen_random_uuid(), 'a8003c@example.test', 'Member');
      insert into tasks (id, chapter_id, title, assignee_id, created_by, due_date) values
        ('${TASK}', '${CHAPTER}', 'Order shirts', '${MEMBER}', '${GIVER}', current_date - 2),
        ('${OTHER}', '${CHAPTER}', 'Book the DJ', '${MEMBER}', '${GIVER}', current_date - 2);
    `);

    const before = await taskRow(TASK);
    const first = await nudge(TASK, GIVER);
    const second = await nudge(TASK, OFFICER);
    const after = await taskRow(TASK);
    check(
      "a nudge counts once, and a second inside the day is refused whoever sends it",
      before.reminder_count === 0 &&
        before.last_nudged_at === null &&
        first === true &&
        second === false &&
        after.reminder_count === 1 &&
        after.last_nudged_by === GIVER &&
        after.last_nudged_at !== null,
      { before, first, second, after },
    );

    check(
      "another task takes its own nudge",
      (await nudge(OTHER, GIVER)) === true,
    );

    await db.exec(`
      insert into task_reminders (chapter_id, task_id, sender_id, assignee_id)
        values ('${CHAPTER}', '${OTHER}', '${OFFICER}', '${MEMBER}');
    `);
    const chat = await taskRow(OTHER);
    const kinds = (
      await db.query(
        `select kind, count(*)::int as n from task_reminders where task_id = $1 group by kind order by kind`,
        [OTHER],
      )
    ).rows;
    check(
      "a chat reminder is kind chat, counts, and leaves the latest nudge alone",
      chat.reminder_count === 2 &&
        chat.last_nudged_by === GIVER &&
        JSON.stringify(kinds) ===
          JSON.stringify([
            { kind: "chat", n: 1 },
            { kind: "nudge", n: 1 },
          ]),
      { chat, kinds },
    );

    check(
      "once the window has passed, the task may be nudged again",
      (await nudge(TASK, OFFICER, 0)) === true &&
        (await taskRow(TASK)).last_nudged_by === OFFICER,
    );

    // The giver nudged OTHER above; their chat reminder about it inside the
    // hour still counts, because a nudge holds back nudges only.
    await db.exec(`
      insert into chat_channels (id, chapter_id, name, type, member_ids) values
        ('${CHANNEL}', '${CHAPTER}', 'general', 'PUBLIC', '{}'::uuid[]);
      insert into chat_messages (id, channel_id, sender_id, content) values
        ('${MESSAGE}', '${CHANNEL}', '${GIVER}', 'see the task');
    `);
    const reminded = (
      await db.query(
        `select record_task_reminder($1, $2, null, $3, $4, $5, 3600) as counted`,
        [CHAPTER, OTHER, GIVER, MEMBER, MESSAGE],
      )
    ).rows[0].counted;
    check(
      "a nudge doesn't use up the sender's chat reminder for the hour",
      reminded === true,
      { reminded },
    );

    const grant = (
      await db.query(
        `select has_function_privilege('authenticated', 'public.record_task_nudge(uuid, uuid, uuid, uuid, integer)', 'execute') as ok`,
      )
    ).rows[0].ok;
    check("members can't call record_task_nudge themselves", grant === false, {
      grant,
    });
  } catch (e) {
    check(
      "task-nudges scenario ran",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`,
      );
    }
  }
}
