import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: an event's agenda revision refuses a stale save (#6483) ===");
{
  // `PATCH /v1/events/:id` and the API's own agenda changes write an agenda
  // only `where agenda_revision = <the revision read>`
  // (`SupabaseEventRepository.updateAtAgendaRevision`), and the trigger
  // `events_bump_agenda_revision` moves the revision each time the agenda
  // changes. Every unit suite mocks the repository, so this is the proof that
  // the trigger moves it (and only it does), and that a second save from the
  // same revision writes nothing.
  const CHAPTER = "a6483000-0000-4000-8000-00000000000c";
  const EVENT = "a6483000-0000-4000-8000-0000000000e1";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const revision = async () =>
    (await db.query(`select agenda_revision as r from events where id = $1`, [EVENT]))
      .rows[0]?.r;
  // The repository's write: a row only while the revision still matches.
  const saveAt = async (agenda, at) =>
    (
      await db.query(
        `update events set agenda = $1::jsonb
          where id = $2 and chapter_id = $3 and agenda_revision = $4
          returning agenda_revision`,
        [JSON.stringify(agenda), EVENT, CHAPTER, at],
      )
    ).rows;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
      insert into events (id, chapter_id, name, start_time, end_time)
        values ('${EVENT}', '${CHAPTER}', 'Chapter', now(), now() + interval '1 hour');
    `);
    const start = await revision();

    const first = await saveAt([{ id: "a", text: "Budget", done: false }], 0);
    check(
      "a new event starts at 0, and a save at that revision lands and moves it to 1",
      start === 0 && first.length === 1 && first[0].agenda_revision === 1,
      { start, first },
    );

    // Officer B, still holding revision 0, saves a copy without A's item.
    const stale = await saveAt([{ id: "n", text: "Formal", done: false }], 0);
    const agenda = (
      await db.query(`select agenda from events where id = $1`, [EVENT])
    ).rows[0]?.agenda;
    check(
      "a second save from the same revision writes nothing",
      stale.length === 0 && agenda?.[0]?.id === "a" && (await revision()) === 1,
      { stale, agenda },
    );

    await db.exec(`update events set name = 'Renamed', agenda_revision = 40 where id = '${EVENT}';`);
    check(
      "a write that leaves the agenda alone leaves the revision, even when it names one",
      (await revision()) === 1,
      { revision: await revision() },
    );
  } catch (e) {
    check("event-agenda-revision scenario ran", false, String(e?.message ?? e).split("\n")[0]);
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`);
    }
  }
}
