// What a tier about messages between chapters starts from: a way to run SQL and
// compare what it answers, and schools, chapters and people made in one call each.
//
// Everything a tier makes with `schoolOf` has an id with the tier's own prefix,
// so two tiers never meet. Run it all inside the tier's own transaction.

import { db, miss } from "./harness.mjs";

export const check = (name, got, want) => {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)];
  if (a === b) {
    console.log(`OK    ${name}`);
  } else {
    miss();
    console.log(`MISS  ${name}\n        ↳ got ${a}, want ${b}`);
  }
};
export const q = async (sql, params = []) => (await db.query(sql, params)).rows;
export const one = async (sql, params) => (await q(sql, params))[0];
const holes = (args) => args.map((_, i) => `$${i + 1}`).join(", ");
/** What one call of a function answers. */
export const call = async (fn, ...args) =>
  (await one(`select ${fn}(${holes(args)}) as r`, args)).r;
/** The rows of one. */
export const rows = (fn, ...args) => q(`select * from ${fn}(${holes(args)})`, args);
/** Runs `fn` and takes back everything it wrote. */
export const undone = async (fn) => {
  await db.exec("savepoint undone");
  try {
    return await fn();
  } finally {
    await db.exec("rollback to savepoint undone; release savepoint undone");
  }
};
/** The names of the functions among these that a role may call, sorted. */
export const callable = async (who, names) =>
  (
    await q(
      `select proname from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any ($2)
          and has_function_privilege($1, oid, 'execute') order by proname collate "C"`,
      [who, names],
    )
  ).map((r) => r.proname);

const SYSTEM = {
  President: "PRESIDENT",
  Member: "MEMBER",
  "New Member": "NEW_MEMBER",
  Alumni: "ALUMNI",
  Everyone: "EVERYONE",
};
const ALLOWS = {
  President: ["*"],
  Delegate: ["members:view", "council:chapters_manage"],
};

/** Makes schools, chapters and people. `id` turns a number into the tier's uuid. */
export function schoolOf(id) {
  let made = 100;
  const next = () => id((made += 1));

  const school = async (name, short) => {
    const s = next();
    await q(`insert into schools (id, name, short_name, status) values ($1, $2, $3, 'verified')`, [s, name, short]);
    return s;
  };
  const link = (s, c, primary = true) =>
    q(`insert into school_chapters (school_id, chapter_id, status, is_primary) values ($1, $2, 'active', $3)`, [
      s,
      c,
      primary,
    ]);
  const vouch = async (s, c) => {
    const { name } = await one(`select name from chapters where id = $1`, [c]);
    await q(`select * from check_school_chapter($1, $2, $3, null, null)`, [s, c, name]);
  };
  const chapter = async (name, s, checked = true) => {
    const c = next();
    await q(`insert into chapters (id, name, university) values ($1, $2, 'TT')`, [c, name]);
    // The one a trigger gives every member, as in a real chapter.
    await role(c, "Everyone");
    await link(s, c);
    if (checked) await vouch(s, c);
    return c;
  };
  const council = async (name, s) => {
    const c = next();
    await q(
      `insert into chapters (id, name, university, kind, council_type, recruitment_model,
                             council_school_id, org_archetype, council_verified_at)
       values ($1, $2, 'TT', 'council', 'ifc', 'open_bidding', $3, 'council', now())`,
      [c, name, s],
    );
    return c;
  };
  const role = async (c, name) => {
    await q(
      `insert into roles (chapter_id, name, system_key, permissions) values ($1, $2, $3, $4)
       on conflict (chapter_id, name) do nothing`,
      [c, name, SYSTEM[name] ?? null, ALLOWS[name] ?? ["members:view"]],
    );
    return (await one(`select id from roles where chapter_id = $1 and name = $2`, [c, name])).id;
  };
  const give = async (who, ...names) =>
    q(`update members set role_ids = $3 where user_id = $1 and chapter_id = $2`, [
      who.user,
      who.c,
      await Promise.all(names.map((name) => role(who.c, name))),
    ]);
  const join = async (who, ...names) => {
    await q(`insert into members (user_id, chapter_id, created_at) values ($1, $2, '2026-01-01')`, [who.user, who.c]);
    await give(who, ...names);
    return who;
  };
  const leave = (who) =>
    q(`delete from members where user_id = $1 and chapter_id = $2`, [who.user, who.c]);
  const ring = (who, name) =>
    q(
      `insert into user_release_rings (user_id, ring) values ($1, $2)
       on conflict (user_id) do update set ring = excluded.ring`,
      [who.user, name],
    );
  const person = async (name, c, ...names) => {
    const who = { user: next(), c, name };
    await q(`insert into users (id, supabase_auth_id, email, display_name) values ($1, $1, $2, $3)`, [
      who.user,
      `${who.user}@school.test`,
      name,
    ]);
    await ring(who, "beta");
    return join(who, ...names);
  };
  const stop = (who) => q(`insert into chat_shared_stops (user_id) values ($1)`, [who.user]);

  return { next, school, link, vouch, chapter, council, role, give, join, leave, ring, person, stop };
}

/** The same person, for another of their chapters. */
export const at = (who, c) => ({ ...who, c });
