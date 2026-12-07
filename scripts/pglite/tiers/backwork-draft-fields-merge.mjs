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
//   - another uploader's draft and a published row are never written.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: a backwork draft's edit and AI fill merge in SQL (#5237) ===");
{
  const CHAPTER = "a5237000-0000-4000-8000-00000000000c";
  const UPLOADER = "a5237000-0000-4000-8000-0000000000a1";
  const OTHER = "a5237000-0000-4000-8000-0000000000a2";
  const DRAFT = "a5237000-0000-4000-8000-0000000000d1";
  const DRAFT_2 = "a5237000-0000-4000-8000-0000000000d2";
  const THEIRS = "a5237000-0000-4000-8000-0000000000d3";
  const PUBLISHED = "a5237000-0000-4000-8000-0000000000d4";
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const fields = async (id) =>
    (await db.query(`select draft_fields as f from backwork_resources where id = $1`, [id]))
      .rows[0]?.f;
  const edit = async (ids, set, clear, uploader = UPLOADER) =>
    (
      await db.query(
        `select id from backwork_edit_draft_fields($1, $2, $3::uuid[], $4::jsonb, $5::text[])`,
        [CHAPTER, uploader, ids, JSON.stringify(set), clear],
      )
    ).rows.map((row) => row.id);
  const fill = async (id, values, outcome, uploader = UPLOADER) =>
    (
      await db.query(
        `select id from backwork_apply_ai_fill($1, $2, $3, $4::jsonb, $5)`,
        [CHAPTER, uploader, id, JSON.stringify(values), outcome],
      )
    ).rows.map((row) => row.id);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const sorted = (obj) =>
    Object.fromEntries(Object.entries(obj ?? {}).sort(([a], [b]) => a.localeCompare(b)));

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CHAPTER}', 'C', 'U');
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
        ('${PUBLISHED}', '${CHAPTER}', '${UPLOADER}', 'Published', 'c/d4.pdf', 'h4', true, null);
    `);

    // The fill read the file while the draft had no year; the uploader types
    // one before the fill writes. Old code: the fill's write put its own
    // snapshot back and erased "2023".
    await edit([DRAFT], { year: 2023 }, []);
    await fill(
      DRAFT,
      { title: "AI title", year: 2024, semester: "Fall", course_name: "Data Structures", tags: ["curved"] },
      "filled",
    );
    const afterFill = await fields(DRAFT);
    check(
      "a fill landing after an edit keeps the edit and fills only empty fields",
      same(sorted(afterFill), sorted({
        title: "Midterm",
        year: 2023,
        semester: "Fall",
        course_name: "Data Structures",
        tags: ["curved"],
        ai_filled: afterFill?.ai_filled,
        ai_fill: "filled",
      })) &&
        same([...(afterFill?.ai_filled ?? [])].sort(), ["course_name", "semester", "tags"]),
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
      same(checked, [DRAFT_2]) && same(await fields(DRAFT_2), { title: "Final" }),
      await fields(DRAFT_2),
    );

    const edited = await edit([DRAFT, DRAFT_2, THEIRS, PUBLISHED], { year: 2020 }, []);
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

    const grants = (
      await db.query(
        `select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as auth
           from pg_proc p
          where p.proname in ('backwork_edit_draft_fields', 'backwork_apply_ai_fill')`,
      )
    ).rows;
    check(
      "neither function is callable by anon or authenticated",
      grants.length === 2 && grants.every((row) => !row.anon && !row.auth),
      grants,
    );
  } catch (e) {
    check("backwork-draft-fields-merge scenario ran", false, String(e?.message ?? e).split("\n")[0]);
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
