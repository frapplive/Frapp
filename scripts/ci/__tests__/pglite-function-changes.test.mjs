import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  UNDONE_LIMIT,
  bodyDiff,
  functionWatch,
  introducedMigrations,
  reportFunctionChanges,
  saysOnPurpose,
  takenBack,
} from "../../pglite/function-changes.mjs";

const body = (...lines) => ["begin", ...lines, "end;"].join("\n");
const V1 = body("delete from a;", "delete from b;", "return 1;");
const V2 = body("perform public.shared_rule();", "return 1;");

/** A stand-in for PGlite: `bodies[i]` is what the functions are after migration i. */
function fakeDb(bodies) {
  let i = 0;
  return {
    query: async () => ({
      rows: Object.entries(bodies[i++]).map(([name, text]) => ({
        name,
        body: text,
      })),
    }),
  };
}

async function watched(bodies, { introduced, sql = {} }) {
  const watch = functionWatch(fakeDb(bodies), new Set(introduced));
  for (let i = 0; i < bodies.length; i += 1) {
    const file = `${i + 1}.sql`;
    await watch.after(file, sql[file] ?? "create or replace function f()");
  }
  return watch.changes;
}

/** Runs `report` with the console held, and answers its result and what it printed. */
function quietly(report) {
  const kept = { log: console.log, error: console.error };
  const printed = [];
  console.log = console.error = (line) => printed.push(line);
  try {
    return { result: report(), printed: printed.join("\n") };
  } finally {
    Object.assign(console, kept);
  }
}

describe("takenBack", () => {
  it("is the whole change when the version before it is put back", () => {
    assert.equal(takenBack(V1, V2, V1).share, 1);
  });

  it("is the whole change when what it added is left out", () => {
    const added = body("delete from a;", "delete from b;", "delete from c;", "return 1;");
    const next = body("delete from a;", "delete from b;", "insert into d;", "return 1;");
    assert.deepEqual(takenBack(V1, added, next), {
      lost: ["delete from c;"],
      back: [],
      share: 1,
    });
  });

  it("is nothing when the change is kept and built on", () => {
    const next = body("perform public.shared_rule();", "insert into d;", "return 1;");
    assert.equal(takenBack(V1, V2, next).share, 0);
  });

  it("reads past comments and spacing", () => {
    const next = V2.replace("perform", "  perform") + "\n-- delete from a;";
    assert.equal(takenBack(V1, V2, next).share, 0);
  });
});

describe("functionWatch", () => {
  it("names a migration that takes back the one before it", async () => {
    const changes = await watched([{ f: V1 }, { f: V2 }, { f: V1 }], {
      introduced: ["3.sql"],
    });
    assert.equal(changes.length, 1);
    assert.equal(changes[0].previous, "2.sql");
    assert.ok(changes[0].undoes.share >= UNDONE_LIMIT);
    assert.match(changes[0].diff, /^-perform public\.shared_rule\(\);$/m);
  });

  it("lets it through when the migration says so, for that function only", async () => {
    const run = (said) =>
      watched([{ f: V1 }, { f: V2 }, { f: V1 }], {
        introduced: ["3.sql"],
        sql: { "3.sql": `-- replaces on purpose: ${said}\ncreate function f()` },
      });
    assert.equal((await run("g, f"))[0].undoes, null);
    assert.ok((await run("g"))[0].undoes);
  });

  it("says nothing of migrations already on the base, a new function, or one left alone", async () => {
    const changes = await watched(
      [{ f: V1 }, { f: V2 }, { f: V1 }, { f: V1, g: V2 }],
      { introduced: ["4.sql"] },
    );
    assert.deepEqual(changes, []);
  });

  it("keeps the diff of a redefinition that takes nothing back", async () => {
    const changes = await watched([{ f: V1 }, { f: V2 }], {
      introduced: ["2.sql"],
    });
    assert.equal(changes.length, 1);
    assert.ok(!changes[0].undoes);
  });
});

describe("saysOnPurpose", () => {
  it("matches the whole name", () => {
    assert.ok(saysOnPurpose("-- replaces on purpose: a_b, c", "c"));
    assert.ok(!saysOnPurpose("-- replaces on purpose: a_b", "a"));
  });
});

describe("introducedMigrations", () => {
  it("is what the base doesn't have, committed or not", () => {
    const dir = mkdtempSync(join(tmpdir(), "introduced-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir });
    try {
      mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
      writeFileSync(join(dir, "supabase/migrations/1.sql"), "");
      git("init", "-q");
      git("add", ".");
      git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "base");
      assert.deepEqual(
        [...introducedMigrations(["1.sql", "2.sql"], "HEAD", dir)],
        ["2.sql"],
      );
      assert.throws(() => introducedMigrations(["1.sql"], "no-such-ref", dir));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("reportFunctionChanges", () => {
  it("counts the ones taken back, and writes the diff and the fix to the summary", async () => {
    const changes = await watched([{ f: V1 }, { f: V2 }, { f: V1 }], {
      introduced: ["2.sql", "3.sql"],
    });
    const dir = mkdtempSync(join(tmpdir(), "summary-"));
    const summary = join(dir, "summary.md");
    try {
      const { result, printed } = quietly(() =>
        reportFunctionChanges(changes, {
          GITHUB_ACTIONS: "true",
          GITHUB_STEP_SUMMARY: summary,
        }),
      );
      assert.equal(result, 1);
      assert.match(printed, /::error file=supabase\/migrations\/3\.sql::f in 3\.sql/);
      const written = readFileSync(summary, "utf8");
      assert.match(written, /start again from 2\.sql/);
      assert.match(written, /-- replaces on purpose: f/);
      assert.equal(written.match(/````diff/g).length, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("bodyDiff", () => {
  it("is empty for one body twice", () => {
    assert.equal(bodyDiff(V1, V1), "");
  });
});
