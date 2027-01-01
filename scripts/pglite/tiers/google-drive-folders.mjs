import { db, miss } from "../harness.mjs";

// ─── A Google Drive of any size (`20270101233024`) ───────────────────────────
//
// The API's specs mock both functions, so what only the database keeps is
// proven here:
// - each claim of a connection has a token of its own, which is how a pass
//   that lost its lease is told from the one that holds it now, and a row
//   still leased is nobody else's;
// - what Resources opens with files a deep folder's newest three under the
//   second-level folder that holds it, when that folder is there and has the
//   same list, and under the folder itself otherwise.
try {
  const CH = "d5157000-0000-4000-8000-00000000000a";
  const U = "d5157000-0000-4000-8000-0000000000a0";
  const AUTH = "d5157000-0000-4000-8000-0000000000b0";
  const TIER = "d5157000-0000-4000-8000-0000000000e1";
  const checks = [];

  await db.exec(`
    insert into chapters (id, name, university) values ('${CH}', 'Drive', 'U');
    insert into users (id, supabase_auth_id, email, display_name)
      values ('${U}', '${AUTH}', 'drive-folders@example.com', 'A');
    insert into members (user_id, chapter_id) values ('${U}', '${CH}');
    insert into role_tiers (id, chapter_id, position, name) values ('${TIER}', '${CH}', 1, 'Exec');
    insert into chapter_drive_connections (chapter_id, folder_id, folder_name, connected_by, sync_due_at)
      values ('${CH}', 'f', 'F', '${U}', '2026-01-01T00:00:00Z');
  `);

  const claim = async (at) =>
    (
      await db.query(
        `select sync_lease_token as token from public.claim_chapter_drive_syncs('${at}', 10, 300) where chapter_id = '${CH}'`,
      )
    ).rows;
  const [first] = await claim("2026-01-01T00:00:00Z");
  checks.push([Boolean(first?.token), "a claim has a token"]);
  await db.exec(
    `update chapter_drive_connections set sync_due_at = '2026-01-01T00:00:00Z' where chapter_id = '${CH}'`,
  );
  checks.push([
    (await claim("2026-01-01T00:04:59Z")).length === 0,
    "a connection still leased isn't claimed, due or not",
  ]);
  const [second] = await claim("2026-01-01T00:05:00Z");
  checks.push([
    Boolean(second?.token) && second.token !== first?.token,
    "the claim after a lease ran out has another token",
  ]);

  const folders = [
    ["Drive", null],
    ["Drive / Rush", null],
    ["Drive / Rush / Fall / Flyers", null],
    ["Drive / Rush / Exec only", [`tier:${TIER}`]],
    ["Drive / Gone / Left behind", null],
  ];
  for (const [index, [name, list]] of folders.entries()) {
    await db.query(
      `insert into chapter_document_folders (chapter_id, name, sort_order, who_can_see) values ($1, $2, $3, $4)`,
      [CH, name, index, list],
    );
    await db.query(
      `insert into chapter_documents (chapter_id, title, storage_path, uploaded_by, folder, drive_file_id, drive_modified_at)
         select $1, $2 || ' ' || n, 'p/' || $2 || n, $3, $2, $2 || n, timestamptz '2026-01-01' + make_interval(days => n + $4)
           from generate_series(1, 4) n`,
      [CH, name, U, index * 10],
    );
  }
  const shown = (
    await db.query(
      `select f->>'title' as title
         from json_array_elements(public.read_resources_summary('${AUTH}', '${CH}')->'files') f
        where f->>'folder' <> 'Drive' order by 1`,
    )
  ).rows.map((row) => row.title);
  const newest = (name) => [2, 3, 4].map((n) => `${name} ${n}`);
  checks.push([
    JSON.stringify(shown) ===
      JSON.stringify(
        [
          // Flyers' are newer than Rush's own, and both are shown as Rush's.
          ...newest("Drive / Rush / Fall / Flyers"),
          ...newest("Drive / Rush / Exec only"),
          ...newest("Drive / Gone / Left behind"),
        ].sort(),
      ),
    `Resources opens with a deep folder's newest under the folder that holds it (${shown.join(", ")})`,
  ]);

  console.log("\n=== A Google Drive of any size ===");
  for (const [ok, name] of checks) {
    if (!ok) miss();
    console.log(`${ok ? "OK   " : "MISS "} ${name}`);
  }

  await db.exec(`
    delete from chapters where id = '${CH}';
    delete from users where id = '${U}';
  `);
} catch (e) {
  miss();
  console.log(
    `MISS  a Google Drive of any size\n        ↳ ${String(e?.message ?? e).split("\n")[0]}`,
  );
}
