import { readFileSync, readdirSync } from "node:fs";
import { db, miss } from "../harness.mjs";

// ─── What a chapter starts on (#8877) ───────────────────────────────────────
//
// `chapters_start_billing` gives each new chapter its terms. What each
// scenario catches:
// - the first 25 get the numbers 1 to 25, once each, and the next gets none
//   and 30 days, so the offer can't run past 25;
// - the count here is the one the apps print (`FOUNDING_CHAPTER_COUNT`);
// - a chapter whose start failed gives its number back;
// - a council takes no number, and its free days start when it is approved;
// - a synthetic chapter takes no number and has nothing to pay;
// - terms that contradict themselves are refused;
// - the migration's own backfill numbers the chapter people use first, and
//   gives a made-up one no number.
//
// The numbers are one pool for the whole database, so this tier runs inside a
// transaction that starts by freeing every number, and rolls back.

const scenarios = [];
const check = (name, got, want) =>
  scenarios.push({
    name,
    got: JSON.stringify(got),
    want: JSON.stringify(want),
  });
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
// The last day, so a time of day that slipped off midnight in New York shows.
const TERMS = `billing_start, founding_number,
  ((current_period_end - interval '1 second') at time zone 'America/New_York')::text as last_second`;
const start = async (name, columns = {}) => {
  const keys = ["name", "university", ...Object.keys(columns)];
  const values = [name, "Billing U", ...Object.values(columns)];
  const [row] = await rows(
    `insert into chapters (${keys.join(", ")})
     values (${keys.map((_, i) => `$${i + 1}`).join(", ")})
     returning id, ${TERMS}`,
    values,
  );
  return row;
};
const refusal = async (columns) => {
  await db.exec("savepoint refused");
  try {
    await start("Contradiction", columns);
    return "accepted";
  } catch (e) {
    return /chapters_billing_start_terms/.test(String(e?.message))
      ? "refused"
      : String(e?.message);
  } finally {
    await db.exec("rollback to savepoint refused");
  }
};

const constants = readFileSync(
  new URL(
    "../../../packages/validation/src/chapter-billing.ts",
    import.meta.url,
  ),
  "utf8",
);
const FOUNDING = Number(/FOUNDING_CHAPTER_COUNT = (\d+)/.exec(constants)?.[1]);

await db.exec("begin");
try {
  await db.exec(
    `update chapters set billing_start = 'on_us', founding_number = null, current_period_end = null`,
  );
  const [{ day, founding_end, month_end }] = await rows(
    `select d::text as day, greatest(date '2027-08-31', d + 30)::text as founding_end,
            (d + 30)::text as month_end
       from (select (now() at time zone 'America/New_York')::date as d) t`,
  );
  // The offer closes on its own date; past it this tier has only later
  // chapters to check.
  const open = day <= "2027-08-31";

  const [school] = await rows(
    `insert into schools (name, short_name) values ('Billing U', 'BU') returning id`,
  );
  const startCouncil = (name, schoolId, type = "ifc") =>
    start(name, {
      kind: "council",
      council_type: type,
      council_school_id: schoolId,
      recruitment_model: "none",
      org_archetype: "council",
    });
  const approve = async ({ id }) =>
    (
      await rows(
        `update chapters set council_verified_at = now() where id = $1 returning ${TERMS}`,
        [id],
      )
    )[0];
  const council = await startCouncil("A council", school.id);
  check(
    "a council has no date while it waits for approval, and takes no number",
    [council.billing_start, council.founding_number, council.last_second],
    ["council", null, null],
  );
  check(
    "a council's 30 days start when it is approved",
    (await approve(council)).last_second,
    `${month_end} 23:59:59`,
  );
  await db.query(
    `update chapters set current_period_end = current_period_end + interval '60 days',
            council_verified_at = null where id = $1`,
    [council.id],
  );
  check(
    "approving a council again leaves the date Stripe holds alone",
    (await approve(council)).last_second.slice(0, 10) > month_end,
    true,
  );
  const [firstSchool] = await rows(
    `select school_id as id from school_email_domains where domain = 'rpi.edu' and status = 'verified'`,
  );
  const [ownSchool] = firstSchool
    ? [firstSchool]
    : await rows(
        `with s as (insert into schools (name, short_name) values ('First Council U', 'FCU') returning id)
         insert into school_email_domains (school_id, domain, status, verified_via, verified_at)
         select id, 'rpi.edu', 'verified', 'staff', now() from s returning school_id as id`,
      );
  check(
    "the first council is free as long as the founding chapters",
    (await approve(await startCouncil("The first council", ownSchool.id)))
      .last_second,
    `${founding_end} 23:59:59`,
  );
  check(
    "and only it: another council at that school gets 30 days",
    (await approve(await startCouncil("A later council", ownSchool.id, "other")))
      .last_second,
    `${month_end} 23:59:59`,
  );
  const walk = await start("A synthetic one", {
    synthetic: true,
    analytics_opt_out: true,
  });
  check(
    "a synthetic chapter has nothing to pay and takes no number",
    [walk.billing_start, walk.founding_number, walk.last_second],
    ["on_us", null, null],
  );

  if (open) {
    const first = [];
    for (let i = 0; i < FOUNDING; i += 1)
      first.push(await start(`Chapter ${i}`));
    check(
      "the first chapters are numbered in order, up to the count the apps print",
      first.map((c) => c.founding_number),
      Array.from({ length: FOUNDING }, (_, i) => i + 1),
    );
    check(
      "a founding chapter is active through August 31, 2027",
      [...new Set(first.map((c) => `${c.billing_start} ${c.last_second}`))],
      [`founding ${founding_end} 23:59:59`],
    );
    const after = await start("One too many");
    check(
      "the next chapter gets 30 days and no number",
      [after.billing_start, after.founding_number, after.last_second],
      ["new", null, `${month_end} 23:59:59`],
    );
    await db.query(`delete from chapters where id = $1`, [first[2].id]);
    check(
      "a start that failed gives its number back",
      (await start("Second try")).founding_number,
      3,
    );
  }

  check(
    "a founding chapter without a number is refused",
    await refusal({ billing_start: "founding" }),
    "refused",
  );
  check(
    "a chapter on us with a founding number is refused",
    await refusal({ billing_start: "on_us", founding_number: 25 }),
    "refused",
  );
  check(
    "a chapter on a council's terms is refused",
    await refusal({ billing_start: "council" }),
    "refused",
  );
  check(
    "terms nobody named are refused",
    await refusal({ billing_start: "trial" }),
    "refused",
  );

  // The backfill, run again as the migration has it, over two old chapters.
  const dir = new URL("../../../supabase/migrations/", import.meta.url);
  const file = readdirSync(dir).find((f) =>
    f.endsWith("_chapter_billing_start.sql"),
  );
  const sql = readFileSync(new URL(file, dir), "utf8");
  const backfill = sql.slice(
    sql.indexOf("with ranked as ("),
    sql.indexOf("-- The rules ---"),
  );
  await db.exec(`
    delete from members where chapter_id in (select id from chapters where university = 'Billing U');
    alter table chapters drop constraint chapters_billing_start_terms;
    alter table chapters alter column billing_start drop not null;
    update chapters set billing_start = 'on_us', founding_number = null, current_period_end = null;
  `);
  const madeUp = await start("Made up, and older");
  const used = await start("In real use", {
    stripe_customer_id: "cus_test8877",
    subscription_id: "sub_test8877",
  });
  await db.exec(`
    update chapters set billing_start = null, founding_number = null, current_period_end = null,
           subscription_status = case when id = '${madeUp.id}' then 'incomplete' else 'past_due' end,
           past_due_since = case when id = '${used.id}' then now() end,
           created_at = case when id = '${madeUp.id}' then now() - interval '1 year' else created_at end
     where id in ('${madeUp.id}', '${used.id}');
    with people as (
      insert into users (supabase_auth_id, email, display_name)
      select gen_random_uuid(), 'billing-' || n || '@example.test', 'Person ' || n
        from generate_series(1, 6) n
      returning id
    ), numbered as (select id, row_number() over () as n from people)
    insert into members (user_id, chapter_id)
    select id, case when n = 1 then '${madeUp.id}'::uuid else '${used.id}'::uuid end from numbered;
  `);
  await db.exec(backfill);
  const terms = async (id) =>
    (
      await rows(
        `select ${TERMS}, stripe_customer_id, subscription_id, subscription_status, past_due_since from chapters where id = $1`,
        [id],
      )
    )[0];
  check(
    "the backfill makes the chapter people use number 1, clears its dead Stripe ids and unlocks it",
    await terms(used.id),
    {
      billing_start: "founding",
      founding_number: 1,
      last_second: "2027-08-31 23:59:59",
      stripe_customer_id: null,
      subscription_id: null,
      subscription_status: "active",
      past_due_since: null,
    },
  );
  check(
    "the backfill gives a chapter with one person no number",
    (await terms(madeUp.id)).billing_start,
    "on_us",
  );
} catch (e) {
  miss();
  console.log(
    `MISS  the chapter billing tier ran (#8877)\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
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
