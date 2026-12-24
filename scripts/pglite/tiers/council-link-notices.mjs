import { db, miss } from "../harness.mjs";

// ─── Functional: council link notices (20261224014033, #8916) ──────────────
//
// `school-layer.md` § 2.4 "Telling the other side", on the trigger and the
// claim the API calls:
//
//   - a proposal owes a notice from either side, an answer owes one too, and
//     leaving, suspending or cancelling owes nothing;
//   - a claim hands a notice out once, and puts the next try later;
//   - an unapproved council's invite waits for the approval;
//   - the day a held invite shows is the day it went out;
//   - an answer stops after six tries, a proposal doesn't.
console.log("\n=== Functional: council link notices (20261224014033) ===");
try {
  const P = "c8916000-0000-4000-8000-0000000000";
  const [COUNCIL, HELD, CH_A, CH_B, CH_C] = ["d1", "d2", "c1", "c2", "c3"].map(
    (id) => P + id,
  );
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const link = async (id) =>
    (await rows(`select * from council_chapters where id = $1`, [id]))[0];
  const claim = (limit, id = null) =>
    rows(`select * from claim_council_link_notices($1, $2)`, [limit, id]);
  const propose = async (council, chapter, side) =>
    (
      await rows(
        `insert into council_chapters (council_id, chapter_id, status, proposed_by_side)
         values ($1, $2, 'proposed', $3) returning id`,
        [council, chapter, side],
      )
    )[0].id;
  const step = (id, status) =>
    db.query(`update council_chapters set status = $2 where id = $1`, [
      id,
      status,
    ]);
  const settle = (id) =>
    db.query(
      `update council_chapters set notice_due_at = null, notice_attempts = 0, notice_in_app = true, notice_sent = 1 where id = $1`,
      [id],
    );
  const due = (id) =>
    db.query(
      `update council_chapters set notice_due_at = now() - interval '1 minute' where id = $1`,
      [id],
    );
  const check = (name, ok, detail) => {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`FAIL  ${name}\n        ↳ ${JSON.stringify(detail)}`);
    }
  };

  await db.query(
    `insert into schools (id, name, short_name, status) values ($1, 'Link Notices School', 'LNS', 'verified')`,
    [`${P}a1`],
  );
  await db.query(
    `insert into chapters (id, name, university) values
       ($1, 'LN Alpha', 'LNS'), ($2, 'LN Beta', 'LNS'), ($3, 'LN Gamma', 'LNS')`,
    [CH_A, CH_B, CH_C],
  );
  await db.query(
    `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                           council_school_id, org_archetype, council_verified_at)
     values ($1, 'LN IFC', 'LNS', 'council', 'ifc', 'open_bidding', $3, 'council', now()),
            ($2, 'LN Held', 'LNS', 'council', 'other', 'none', $3, 'council', null)`,
    [COUNCIL, HELD, `${P}a1`],
  );

  const invite = await propose(COUNCIL, CH_A, "council");
  const request = await propose(COUNCIL, CH_B, "chapter");
  let now = await link(invite);
  check(
    "an invite and a request each owe a notice, a few minutes on",
    now.notice_due_at > new Date() && (await link(request)).notice_due_at,
    now,
  );
  const early = await claim(50);
  check(
    "the sweep leaves one that isn't due yet",
    !early.some((row) => [invite, request].includes(row.id)),
    early,
  );
  const [mine] = await claim(1, invite);
  check(
    "the API claims its own link at once, and only once",
    mine?.id === invite &&
      mine.notice_attempts === 1 &&
      (await claim(1, invite)).length === 0,
    mine,
  );

  await settle(invite);
  await due(invite);
  const [again] = (await claim(50)).filter((row) => row.id === invite);
  check(
    "a reminder is the sweep's, with how often the chapter was told",
    again?.notice_sent === 1 && (await claim(1, invite)).length === 0,
    again,
  );

  await step(invite, "accepted");
  now = await link(invite);
  check(
    "an answer owes whoever asked, counted from the start",
    now.notice_due_at &&
      now.notice_sent === 0 &&
      now.notice_attempts === 0 &&
      now.notice_in_app === false,
    now,
  );
  await db.query(
    `update council_chapters set notice_attempts = 6 where id = $1`,
    [invite],
  );
  await db.query(
    `update council_chapters set notice_attempts = 6 where id = $1`,
    [request],
  );
  await due(invite);
  await due(request);
  const late = (await claim(50)).map((row) => row.id);
  check(
    "an answer stops after six tries, a proposal doesn't",
    !late.includes(invite) && late.includes(request),
    late,
  );

  await step(invite, "suspended");
  await step(request, "ended");
  check(
    "suspending and cancelling owe nothing",
    (await link(invite)).notice_due_at === null &&
      (await link(request)).notice_due_at === null,
    [await link(invite), await link(request)],
  );
  await step(invite, "accepted");
  check(
    "lifting a suspension owes nothing",
    (await link(invite)).notice_due_at === null,
    await link(invite),
  );

  const held = await propose(HELD, CH_C, "council");
  await due(held);
  const before = [...(await claim(50)), ...(await claim(1, held))];
  await db.query(
    `update chapters set council_verified_at = now() where id = $1`,
    [HELD],
  );
  const after = await claim(50);
  check(
    "an unapproved council's invite goes out once it is approved",
    !before.some((row) => row.id === held) &&
      after.some((row) => row.id === held),
    { before, after },
  );
  const sentAt = async (id, council, verified) => {
    await db.query(
      `update chapters set council_verified_at = $2 where id = $1`,
      [council, verified],
    );
    await db.query(
      `update council_chapters set sent_at = '2026-12-01', notice_sent = 0,
              notice_due_at = now() - interval '1 minute' where id = $1`,
      [id],
    );
    await claim(50);
    return (await link(id)).sent_at.toISOString().slice(0, 10);
  };
  const days = [
    await sentAt(held, HELD, "2026-12-05"),
    await sentAt(held, HELD, "2026-11-05"),
  ];
  const asked = await propose(COUNCIL, CH_C, "chapter");
  days.push(await sentAt(asked, COUNCIL, "2026-12-05"));
  check(
    "a held invite's day is its approval's; any other keeps the day it was asked",
    days.join() === "2026-12-05,2026-12-01,2026-12-01",
    days,
  );

  await db.query(`delete from chapters where id = any($1)`, [
    [COUNCIL, HELD, CH_A, CH_B, CH_C],
  ]);
  await db.query(`delete from schools where id = $1`, [`${P}a1`]);
} catch (e) {
  miss();
  console.log(
    `ERR   council link notices tier\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
