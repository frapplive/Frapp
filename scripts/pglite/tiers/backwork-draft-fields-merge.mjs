import { db, miss } from "../harness.mjs";

// ─── Functional: a draft's edit and AI fill merge in SQL (#5237) ────────────
//
// 20261207030845 adds `backwork_edit_draft_fields` and `backwork_apply_ai_fill`.
// Before them the API read a draft's whole `draft_fields`, changed it in memory
// and wrote it back, so whichever of an edit and a fill wrote second erased the
// other. Each function now computes its change from the row as it stands when
// it writes, so the order the two land in no longer loses either. The unit
// suites mock the repository; this tier is the proof that:
//
//   - a fill landing after an edit keeps the edit, fills only empty fields
//     (absent, null, blank text, an empty list) and sets `ai_filled`/`ai_fill`;
//   - an edit landing after a fill keeps the fill's other values, its
//     `ai_fill`, and the `ai_filled` keys it didn't touch;
//   - an edit that clears a key removes it, and clearing `pages_unchecked`
//     leaves every other key;
//   - a fill whose department/course pair was read before the uploader
//     changed the course sets neither half;
//   - the pages check that swaps the file keeps an edit that landed meanwhile;
//   - another uploader's draft, another chapter's and a published row are
//     never written.
//
// Everything runs inside one transaction and is rolled back.
console.log(
  "\n=== Functional: a backwork draft's edit and AI fill merge in SQL (#5237) ===",
);
{
  const CHAPTER = "a5237000-0000-4000-8000-00000000000c";
  const UPLOADER = "a5237000-0000-4000-8000-0000000000a1";
  const OTHER = "a5237000-0000-4000-8000-0000000000a2";
  const DRAFT = "a5237000-0000-4000-8000-0000000000d1";
  const DRAFT_2 = "a5237000-0000-4000-8000-0000000000d2";
  const THEIRS = "a5237000-0000-4000-8000-0000000000d3";
  const PUBLISHED = "a5237000-0000-4000-8000-0000000000d4";
  const ELSEWHERE = "a5237000-0000-4000-8000-0000000000d5";
  const COURSE = "a5237000-0000-4000-8000-0000000000d6";
  const SWAP = "a5237000-0000-4000-8000-0000000000d7";
  const OTHER_CHAPTER = "a5237000-0000-4000-8000-00000000000d";
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const fields = async (id) =>
    (
      await db.query(
        `select draft_fields as f from backwork_resources where id = $1`,
        [id],
      )
    ).rows[0]?.f;
  const edit = async (ids, set, clear, uploader = UPLOADER) =>
    (
      await db.query(
        `select id from backwork_edit_draft_fields($1, $2, $3::uuid[], $4::jsonb, $5::text[])`,
        [CHAPTER, uploader, ids, JSON.stringify(set), clear],
      )
    ).rows.map((row) => row.id);
  const fill = async (
    id,
    values,
    outcome,
    uploader = UPLOADER,
    courseRead = null,
  ) =>
    (
      await db.query(
        `select id from backwork_apply_ai_fill($1, $2, $3, $4::jsonb, $5, $6::jsonb)`,
        [
          CHAPTER,
          uploader,
          id,
          JSON.stringify(values),
          outcome,
          courseRead && JSON.stringify(courseRead),
        ],
      )
    ).rows.map((row) => row.id);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const sorted = (obj) =>
    Object.fromEntries(
      Object.entries(obj ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    );

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U'), ('${OTHER_CHAPTER}', 'D', 'U');
      insert into users (id, supabase_auth_id, email) values
        ('${UPLOADER}', gen_random_uuid(), 'up@example.com'),
        ('${OTHER}', gen_random_uuid(), 'other@example.com');
      insert into backwork_resources
        (id, chapter_id, uploader_id, title, storage_path, file_hash, is_redacted, draft_fields)
      values
        ('${DRAFT}', '${CHAPTER}', '${UPLOADER}', null, 'c/d1.pdf', 'h1', true,
          '{"title": "Midterm", "course_name": "  ", "tags": []}'),
        ('${DRAFT_2}', '${CHAPTER}', '${UPLOADER}', null, 'c/d2.pdf', 'h2', true,
          '{"pages_unchecked": true, "title": "Final"}'),
        ('${THEIRS}', '${CHAPTER}', '${OTHER}', null, 'c/d3.pdf', 'h3', true,
          '{"title": "Theirs"}'),
        ('${PUBLISHED}', '${CHAPTER}', '${UPLOADER}', 'Published', 'c/d4.pdf', 'h4', true, null),
        ('${ELSEWHERE}', '${OTHER_CHAPTER}', '${UPLOADER}', null, 'd/d5.pdf', 'h5', true,
          '{"title": "In another chapter"}'),
        ('${COURSE}', '${CHAPTER}', '${UPLOADER}', null, 'c/d6.pdf', 'h6', true,
          '{"title": "Quiz", "year": null, "ai_filled": ["title"]}'),
        ('${SWAP}', '${CHAPTER}', '${UPLOADER}', null, 'c/d7.pdf', 'h7', true,
          '{"pages_unchecked": true, "title": "Old", "ai_fill": "filled"}');
    `);

    // The fill read the file while the draft had no year; the uploader types
    // one before the fill writes. Old code: the fill's write put its own
    // snapshot back and erased "2023".
    await edit([DRAFT], { year: 2023 }, []);
    await fill(
      DRAFT,
      {
        title: "AI title",
        year: 2024,
        semester: "Fall",
        course_name: "Data Structures",
        tags: ["curved"],
      },
      "filled",
    );
    const afterFill = await fields(DRAFT);
    check(
      "a fill landing after an edit keeps the edit and fills only empty fields",
      same(
        sorted(afterFill),
        sorted({
          title: "Midterm",
          year: 2023,
          semester: "Fall",
          course_name: "Data Structures",
          tags: ["curved"],
          ai_filled: afterFill?.ai_filled,
          ai_fill: "filled",
        }),
      ) &&
        same([...(afterFill?.ai_filled ?? [])].sort(), [
          "course_name",
          "semester",
          "tags",
        ]),
      afterFill,
    );

    // The edit was read before the fill landed; old code wrote that snapshot
    // back and lost the fill's values, `ai_filled` and `ai_fill`.
    await edit([DRAFT], { semester: "Spring" }, ["tags"]);
    const afterEdit = await fields(DRAFT);
    check(
      "an edit landing after a fill keeps the fill's other values and its outcome, and leaves ai_filled only on untouched keys",
      afterEdit?.semester === "Spring" &&
        afterEdit?.course_name === "Data Structures" &&
        afterEdit?.year === 2023 &&
        !("tags" in (afterEdit ?? {})) &&
        afterEdit?.ai_fill === "filled" &&
        same(afterEdit?.ai_filled, ["course_name"]),
      afterEdit,
    );

    await edit([DRAFT], { course_name: "Mine" }, []);
    check(
      "an edit that touches the last AI-filled key drops ai_filled",
      !("ai_filled" in ((await fields(DRAFT)) ?? {})),
      await fields(DRAFT),
    );

    // `unsure` (20270102010318): what the sort guessed at. Setting a detail, or
    // agreeing with it (the same value sent again), takes it off the list.
    await edit(
      [DRAFT],
      { year: 2022, semester: "Fall", unsure: ["semester", "assignment_type"] },
      [],
    );
    const guessed = await fields(DRAFT);
    await edit([DRAFT], { semester: "Fall" }, []);
    const agreed = await fields(DRAFT);
    await edit([DRAFT], {}, ["assignment_type"]);
    check(
      "an edit takes its own keys off unsure, keeps the rest, and sets the list when it sends one",
      same(guessed?.unsure, ["semester", "assignment_type"]) &&
        same(agreed?.unsure, ["assignment_type"]) &&
        agreed?.semester === "Fall" &&
        !("unsure" in ((await fields(DRAFT)) ?? {})),
      { guessed, agreed, after: await fields(DRAFT) },
    );
    await edit([DRAFT], { unsure: ["semester"] }, []);
    await edit([DRAFT], {}, ["unsure"]);
    check(
      "clearing unsure removes the list",
      !("unsure" in ((await fields(DRAFT)) ?? {})),
      await fields(DRAFT),
    );
    await edit([DRAFT], { year: 2023, semester: "Spring" }, []);

    await fill(DRAFT, {}, "nothing_found");
    check(
      "a fill that finds nothing records its outcome and changes no field",
      (await fields(DRAFT))?.ai_fill === "nothing_found" &&
        (await fields(DRAFT))?.course_name === "Mine" &&
        !("ai_filled" in ((await fields(DRAFT)) ?? {})),
      await fields(DRAFT),
    );

    const checked = await edit([DRAFT_2], {}, ["pages_unchecked"]);
    check(
      "clearing pages_unchecked removes that key and keeps the rest",
      same(checked, [DRAFT_2]) &&
        same(await fields(DRAFT_2), { title: "Final" }),
      await fields(DRAFT_2),
    );

    const edited = await edit(
      [DRAFT, DRAFT_2, THEIRS, PUBLISHED],
      { year: 2020 },
      [],
    );
    const filledTheirs = await fill(THEIRS, { year: 2019 }, "filled");
    const filledPublished = await fill(PUBLISHED, { year: 2019 }, "filled");
    const theirsByOther = await edit([DRAFT], { title: "Hijacked" }, [], OTHER);
    check(
      "only the uploader's own drafts are written, by either function",
      same([...edited].sort(), [DRAFT, DRAFT_2].sort()) &&
        filledTheirs.length === 0 &&
        filledPublished.length === 0 &&
        theirsByOther.length === 0 &&
        same(await fields(THEIRS), { title: "Theirs" }) &&
        (await fields(PUBLISHED)) === null &&
        (await fields(DRAFT))?.title === "Midterm",
      { edited, filledTheirs, filledPublished, theirsByOther },
    );

    // Same uploader, same id, but the call names the other chapter: nothing.
    const crossEdit = (
      await db.query(
        `select id from backwork_edit_draft_fields($1, $2, $3::uuid[], '{"title": "X"}'::jsonb, '{}'::text[])`,
        [CHAPTER, UPLOADER, [ELSEWHERE]],
      )
    ).rows;
    const crossFill = await fill(ELSEWHERE, { year: 2019 }, "filled");
    const crossSwap = (
      await db.query(
        `select id from backwork_replace_draft_file($1, $2, $3, 'x/y.pdf', 'hx')`,
        [CHAPTER, UPLOADER, ELSEWHERE],
      )
    ).rows;
    check(
      "a draft in another chapter is never written, even by its own uploader",
      crossEdit.length === 0 &&
        crossFill.length === 0 &&
        crossSwap.length === 0 &&
        same(await fields(ELSEWHERE), { title: "In another chapter" }),
      { crossEdit, crossFill, crossSwap, elsewhere: await fields(ELSEWHERE) },
    );

    // A null counts as empty, and a second fill adds to ai_filled.
    await fill(COURSE, { year: 2022, title: "AI" }, "filled");
    const refilled = await fields(COURSE);
    check(
      "a fill sets a field stored as null and adds to the ai_filled already there",
      refilled?.year === 2022 &&
        refilled?.title === "Quiz" &&
        same(refilled?.ai_filled, ["title", "year"]),
      refilled,
    );

    // The fill chose MATH 2010 as a pair against a draft with no course; the
    // uploader typed CHEM meanwhile. Neither half of the model's course lands.
    await edit([COURSE], { department_code: "CHEM" }, []);
    await fill(
      COURSE,
      { department_code: "MATH", course_number: "2010", semester: "Fall" },
      "filled",
      UPLOADER,
      { department_code: null, course_number: null },
    );
    const paired = await fields(COURSE);
    check(
      "a fill whose course pair was read before the uploader changed the course sets neither half",
      paired?.department_code === "CHEM" &&
        !("course_number" in (paired ?? {})) &&
        paired?.semester === "Fall",
      paired,
    );
    await fill(COURSE, { course_number: "1010" }, "filled", UPLOADER, {
      department_code: "CHEM",
      course_number: null,
    });
    check(
      "a fill whose course read still stands sets the empty half",
      (await fields(COURSE))?.course_number === "1010",
      await fields(COURSE),
    );

    // The pages check that added boxes swaps the file; an edit that landed
    // after the check read the draft stays.
    await edit([SWAP], { title: "New" }, []);
    const swapped = (
      await db.query(
        `select id, storage_path, file_hash, is_redacted from backwork_replace_draft_file($1, $2, $3, 'c/d7-v2.pdf', 'h7b')`,
        [CHAPTER, UPLOADER, SWAP],
      )
    ).rows;
    check(
      "the file swap removes pages_unchecked and ai_fill and keeps the edit that landed meanwhile",
      swapped.length === 1 &&
        swapped[0].storage_path === "c/d7-v2.pdf" &&
        swapped[0].file_hash === "h7b" &&
        swapped[0].is_redacted === true &&
        same(await fields(SWAP), { title: "New" }),
      { swapped, fields: await fields(SWAP) },
    );
    await db.query(
      `select id from backwork_replace_draft_file($1, $2, $3, 'c/d7-v3.pdf', 'h7c', p_unseen => true)`,
      [CHAPTER, UPLOADER, SWAP],
    );
    check(
      "a file swapped in unseen waits for a look from the same statement",
      same(await fields(SWAP), { title: "New", pages_unchecked: true }),
      await fields(SWAP),
    );

    const grants = (
      await db.query(
        `select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as auth
           from pg_proc p
          where p.proname in ('backwork_edit_draft_fields', 'backwork_apply_ai_fill', 'backwork_replace_draft_file')`,
      )
    ).rows;
    check(
      "none of the three functions is callable by anon or authenticated",
      grants.length === 3 && grants.every((row) => !row.anon && !row.auth),
      grants,
    );
  } catch (e) {
    check(
      "backwork-draft-fields-merge scenario ran",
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
