import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { db, miss } from "../harness.mjs";

// ─── Functional: drop a department code typed into a course number (#5580) ───
//
// The migration named `backwork_course_number_drop_department` rewrites
// "MATH 2010" under MATH to "2010". It changes production data, and replay
// runs it against an empty table, so replay alone proves nothing. This tier
// seeds a chapter and checks:
//
//   - "MATH 2010", "math2010", "MATH-2010", " MATH 1010 ", "MATH.2010" and
//     "MATH MATH 2010" under MATH lose the code, as `backworkCourseNumber` in
//     packages/validation does; under a numeric department "15", "15-151"
//     loses it too;
//   - "MATHS 101", a number that is only "MATH", "2010", "MATH101" under a
//     department "MA", and "151" under "15" are left alone, and so is another
//     department's file;
//   - a course entry with the doubled form folds into the bare number's
//     entry: that entry's name stays and the folded name and nicknames join
//     its nicknames; with no bare entry, one is made with the folded name;
//   - running it a second time changes nothing.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: drop a department code typed into a course number (#5580) ===",
);
{
  const A = "a5580000-0000-4000-8000-00000000000a";
  const U = "c5580000-0000-4000-8000-0000000000c1";
  const d = (n) => `d5580000-0000-4000-8000-0000000000${n}`;
  const f = (n) => `f5580000-0000-4000-8000-0000000000${n}`;
  const MATH = d("01");
  const MA = d("02");
  const CHEM = d("03");
  const FIFTEEN = d("04");
  const file = readdirSync(join(process.cwd(), "supabase/migrations")).find((name) =>
    name.endsWith("_backwork_course_number_drop_department.sql"),
  );
  const sql = readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const numbers = async () =>
    Object.fromEntries(
      (
        await db.query(
          `select id, course_number from backwork_resources where chapter_id = $1`,
          [A],
        )
      ).rows.map((r) => [r.id, r.course_number]),
    );
  const courses = async () =>
    (
      await db.query(
        `select course_number, name, nicknames from backwork_courses
          where department_id = $1 order by course_key`,
        [MATH],
      )
    ).rows;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${A}', 'A5580', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${U}', gen_random_uuid(), 'u5580@x.test');
      insert into backwork_departments (id, chapter_id, code, name) values
        ('${MATH}', '${A}', 'MATH', 'Mathematics'),
        ('${MA}', '${A}', 'MA', null),
        ('${CHEM}', '${A}', 'CHEM', null),
        ('${FIFTEEN}', '${A}', '15', null);
      insert into backwork_resources
        (id, chapter_id, department_id, course_number, uploader_id, title, storage_path, file_hash)
      values
        ('${f("01")}', '${A}', '${MATH}', 'MATH 2010', '${U}', 'a', 'a/1.pdf', 'h5580-1'),
        ('${f("02")}', '${A}', '${MATH}', 'math2010', '${U}', 'b', 'a/2.pdf', 'h5580-2'),
        ('${f("03")}', '${A}', '${MATH}', 'MATH-2010', '${U}', 'c', 'a/3.pdf', 'h5580-3'),
        ('${f("04")}', '${A}', '${MATH}', ' MATH 1010 ', '${U}', 'd', 'a/4.pdf', 'h5580-4'),
        ('${f("05")}', '${A}', '${MATH}', 'MATHS 101', '${U}', 'e', 'a/5.pdf', 'h5580-5'),
        ('${f("06")}', '${A}', '${MATH}', 'MATH', '${U}', 'f', 'a/6.pdf', 'h5580-6'),
        ('${f("07")}', '${A}', '${MATH}', '2010', '${U}', 'g', 'a/7.pdf', 'h5580-7'),
        ('${f("08")}', '${A}', '${MA}', 'MATH101', '${U}', 'h', 'a/8.pdf', 'h5580-8'),
        ('${f("09")}', '${A}', '${CHEM}', 'MATH 2010', '${U}', 'i', 'a/9.pdf', 'h5580-9'),
        ('${f("10")}', '${A}', '${MATH}', 'MATH.2010', '${U}', 'j', 'a/10.pdf', 'h5580-10'),
        ('${f("11")}', '${A}', '${MATH}', 'MATH MATH 2010', '${U}', 'k', 'a/11.pdf', 'h5580-11'),
        ('${f("12")}', '${A}', '${FIFTEEN}', '151', '${U}', 'l', 'a/12.pdf', 'h5580-12'),
        ('${f("13")}', '${A}', '${FIFTEEN}', '15-151', '${U}', 'm', 'a/13.pdf', 'h5580-13');
      insert into backwork_courses (chapter_id, department_id, course_number, name, nicknames) values
        ('${A}', '${MATH}', '2010', 'Calculus II', '{Calc}'),
        ('${A}', '${MATH}', 'MATH 2010', 'Calc Two', '{Calc 2}'),
        ('${A}', '${MATH}', 'MATH 1010', 'Calculus I', '{}');
    `);
    await db.exec(sql);

    const after = await numbers();
    check(
      "a number starting with its department's code loses it",
      after[f("01")] === "2010" &&
        after[f("02")] === "2010" &&
        after[f("03")] === "2010" &&
        after[f("04")] === "1010" &&
        after[f("10")] === "2010" &&
        after[f("11")] === "2010" &&
        after[f("13")] === "151",
      after,
    );
    check(
      "a longer word, the bare code, a plain number, another code's prefix, a numeric code's real number and another department are left alone",
      after[f("05")] === "MATHS 101" &&
        after[f("06")] === "MATH" &&
        after[f("07")] === "2010" &&
        after[f("08")] === "MATH101" &&
        after[f("12")] === "151" &&
        after[f("09")] === "MATH 2010",
      after,
    );

    const list = await courses();
    const two = list.find((c) => c.course_number === "2010");
    const one = list.find((c) => c.course_number === "1010");
    check(
      "a doubled course entry folds into the bare one: its name stays, the folded name and nicknames join",
      two?.name === "Calculus II" &&
        JSON.stringify(two.nicknames) === JSON.stringify(["Calc", "Calc 2", "Calc Two"]),
      two,
    );
    check(
      "with no bare entry, one is made with the folded name",
      one?.name === "Calculus I",
      one,
    );
    check(
      "no doubled course entry is left",
      list.length === 2,
      list.map((c) => c.course_number),
    );

    const snapshot = async () =>
      JSON.stringify([await numbers(), await courses()]);
    const before = await snapshot();
    await db.exec(sql);
    const again = await snapshot();
    check("running it twice changes nothing the second time", before === again, {
      before,
      again,
    });
  } catch (e) {
    check(
      "drop department code from course numbers scenario ran",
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
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
