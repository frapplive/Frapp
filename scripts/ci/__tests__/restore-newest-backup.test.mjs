// restore-newest-backup.mjs: which dump it takes, which migrations the stack
// gets, what may reach a public log, and what counts as restored. The job
// itself (db-backup.yml `restore-production`) runs the real thing.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  compareCounts,
  matchesEtag,
  newestLabel,
  proveFiles,
  readCounts,
  safeLoadLines,
  sampleOf,
  signedGet,
} from "../restore-newest-backup.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "restore-newest-backup.mjs");

describe("restore-newest-backup.mjs", () => {
  it("takes the newest dump and skips a prefix that isn't one", () => {
    const listing = [
      "                           PRE 2026-12-22T06-30-11Z/",
      "                           PRE 2026-12-21T23-01-09Z/",
      "                           PRE zz-notes/",
      "2026-12-22 06:31:00       12 stray.txt",
    ].join("\n");
    assert.equal(newestLabel(listing), "2026-12-22T06-30-11Z");
    assert.equal(newestLabel("                           PRE zz-notes/\n"), undefined);
  });

  it("refuses to delete migrations outside an Actions runner", () => {
    const { status, stderr } = spawnSync("node", [SCRIPT, "match", "/nonexistent"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
    });
    assert.equal(status, 1);
    assert.match(stderr, /only on an Actions runner/);
  });

  it("never shows a row, even one whose text breaks into lines like the script's own", () => {
    const { shown, held } = safeLoadLines(
      "==> Restoring data\n    emptying 3 target tables before the load\n",
      [
        "::warning::no manifest.json",
        'psql:/tmp/x.sql:9: ERROR:  new row for relation "tasks" violates check constraint "tasks_title_check"',
        "DETAIL:  Failing row contains (1, Dues",
        "    call member@example.com",
        "==> member@example.com",
        "ERROR:  member@example.com",
        "Error: member@example.com, null).",
      ].join("\n"),
    );
    assert.deepEqual(shown, [
      "==> Restoring data",
      "    emptying 3 target tables before the load",
      "::warning::no manifest.json",
      'psql:/tmp/x.sql:9: ERROR: new row for relation "tasks" violates check constraint "tasks_title_check"',
    ]);
    assert.equal(held, 5);
  });

  it("shows an error's place but not a message that can quote a value", () => {
    for (const message of [
      'value "5551234567" is out of range for type integer',
      'invalid input syntax for type uuid: "member@example.com"',
      'invalid input syntax for type integer: "a\u2028member@example.com',
      'invalid input syntax for type integer: "member@example.com does not exist',
      "extra data after last expected column",
    ]) {
      assert.deepEqual(safeLoadLines("", `psql:/tmp/x.sql:12: ERROR:  ${message}\n    member@example.com`).shown, [
        "psql:/tmp/x.sql:12: ERROR: (message not shown)",
      ]);
    }
  });

  it("compares every table with the dump, and leaves the ledger out", () => {
    const dumped = new Map([
      ["public.users", { rows: 3 }],
      ["public.empty", { rows: 0 }],
      ["auth.not_in_target", { rows: 0 }],
      ["supabase_migrations.schema_migrations", { rows: 9 }],
    ]);
    const restored = readCounts("public.users=3\npublic.empty=0\npublic.seeded=4\n");
    assert.deepEqual(compareCounts(dumped, restored), { problems: [], tables: 1, rows: 3 });
    restored.set("public.users", 2);
    assert.deepEqual(compareCounts(dumped, restored).problems, [
      "public.users: the dump has 3 row(s), the restored database 2",
    ]);
    dumped.set("public.gone", { rows: 1 });
    assert.equal(compareCounts(dumped, restored).problems.length, 2);
  });

  // Pinned to a signature R2 accepted the shape of (2026-12-23): any change to
  // the signing shows here, before it shows as a 403 on every file.
  it("signs a read, whatever the file is called", () => {
    const { url, headers } = signedGet({
      endpoint: "https://account.example.com/",
      bucket: "backups",
      key: "storage-production/documents/a b/Q&A (1)'s é.pdf",
      accessKeyId: "KEY",
      secretAccessKey: "SECRET",
      now: new Date("2026-12-23T23:30:05.123Z"),
    });
    assert.equal(url, "https://account.example.com/backups/storage-production/documents/a%20b/Q%26A%20%281%29%27s%20%C3%A9.pdf");
    assert.equal(headers["x-amz-date"], "20261223T233005Z");
    assert.equal(
      headers.Authorization,
      "AWS4-HMAC-SHA256 Credential=KEY/20261223/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=4d796cfd9b2e30ef0cd6e6f58841d9aaf95b8587997a1c86496c635504f55b21",
    );
  });

  it("judges a file by its hash, and says when the hash can't", () => {
    const md5 = "5d41402abc4b2a76b9719d911017c592";
    assert.equal(matchesEtag(Buffer.from("hello"), md5), true);
    assert.equal(matchesEtag(Buffer.from("hellO"), md5), false);
    assert.equal(matchesEtag(Buffer.from("hello"), `${md5}-3`), null);
    assert.equal(matchesEtag(Buffer.from("hello"), null), null);
  });

  it("samples every bucket, across its whole list, and skips deleted and huge files", () => {
    const of = (bucket, n, extra) => Array.from({ length: n }, (_, i) => ({ bucket, path: `${i}`, size: 10, ...extra }));
    const picked = sampleOf(
      [...of("chat", 100), ...of("service", 2), ...of("photos", 3, { deleted_at: "x" }), ...of("backwork", 3, { size: 1e9 })],
      { perBucket: 4 },
    );
    assert.deepEqual(picked.map((o) => `${o.bucket}/${o.path}`), [
      "chat/0", "chat/25", "chat/50", "chat/75", "service/0", "service/1",
    ]);
  });

  // Files on "Storage", their offsite copies, and a throwaway Storage that keeps what it is given.
  function mirror({ files, offsite = {}, manifest = {}, failing = () => null, keeps = (body) => body }) {
    const md5 = (text) => createHash("md5").update(text).digest("hex");
    const objects = files.map(({ path, text, parts, ...record }) => ({
      bucket: "chat",
      path: `chapters/CHAPTER/${path}`,
      size: text.length,
      backed_up_bytes: text.length,
      etag: parts ? `${md5(text)}-${parts}` : md5(text),
      ...record,
    }));
    const texts = new Map(files.map(({ path, text }) => [`chat/chapters/CHAPTER/${path}`, text]));
    const kept = new Map();
    const fetchImpl = async (url, init = {}) => {
      const down = failing(String(url));
      if (down) return new Response("", { status: down });
      const at = String(url).split("/storage/v1/object/")[1];
      if (String(url).startsWith("http://local")) {
        if (init.method === "POST") kept.set(at, keeps(Buffer.from(init.body)));
        return new Response(kept.get(at) ?? "");
      }
      return texts.has(at) ? new Response(texts.get(at)) : new Response("[]", { status: 200 });
    };
    return proveFiles({
      manifest: { objects, ...manifest },
      prefix: "storage-production",
      read: async (key) => {
        const at = key.slice("storage-production/".length);
        return Buffer.from(offsite[at.split("/").at(-1)] ?? texts.get(at));
      },
      source: { supabaseUrl: "http://source", serviceKey: "s" },
      local: { supabaseUrl: "http://local", serviceKey: "l" },
      fetchImpl,
      sleep: async () => {},
    });
  }
  const FILES = [
    { path: "a.png", text: "one" },
    { path: "b.pdf", text: "in parts", parts: 2 },
    { path: "c.txt", text: "gone", parts: 2, deleted_at: "2026-12-20" },
  ];

  it("proves every file and restores a sample", async () => {
    const { problems, total } = await mirror({ files: FILES });
    assert.deepEqual(problems, []);
    assert.deepEqual(total, { read: 3, bytes: 15, byHash: 1, byCopy: 1, bySize: 1, restored: 2, lost: 0 });
  });

  it("fails on a changed file, whichever way it is compared", async () => {
    for (const offsite of [{ "a.png": "onE" }, { "b.pdf": "in partS" }, { "c.txt": "gon" }]) {
      const { problems } = await mirror({ files: FILES, offsite });
      assert.equal(problems.length, 1, JSON.stringify(offsite));
      assert.match(problems[0], /^1 file\(s\) in chat: not the content Storage (recorded|holds)$/);
    }
  });

  it("fails when a restored file comes back changed, or none was restored", async () => {
    assert.match((await mirror({ files: FILES, keeps: () => Buffer.from("x") })).problems[0], /throwaway Storage changed/);
    assert.match((await mirror({ files: [FILES[2]] })).problems[0], /restoring is not proven/);
    assert.match((await mirror({ files: [] })).problems[0], /restoring is not proven/);
  });

  it("fails while the mirror is behind, and counts what it had lost", async () => {
    assert.match((await mirror({ files: FILES, manifest: { behind: { left: 7 } } })).problems[0], /catching up \(7 left\)/);
    const { problems, total } = await mirror({ files: [...FILES, { path: "d", text: "d", lost_offsite_at: "2026-12-20" }] });
    assert.deepEqual([problems, total.lost, total.read], [[], 1, 3]);
  });

  it("names no chapter, whatever fails", async () => {
    let calls = 0;
    const { problems } = await mirror({ files: FILES, failing: (url) => (url.startsWith("http://source") ? 503 : null) });
    assert.deepEqual(problems, ["1 file(s) in chat: no usable answer (HTTP 503)"]);
    // One bad answer is tried again, not reported.
    const once = await mirror({ files: FILES, failing: (url) => (url.startsWith("http://source") && calls++ === 0 ? 503 : null) });
    assert.deepEqual(once.problems, []);
  });
});
