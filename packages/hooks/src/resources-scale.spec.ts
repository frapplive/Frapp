import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import {
  buildResourceIndex,
  prepareResourceSearch,
  searchResources,
} from "./resources-browse";
import { changedLately } from "./resources-changed";
import {
  driveCopy,
  driveFolder,
  type DocumentRow,
  type FolderRow,
} from "./resources-fixtures";

/**
 * The browse rules over a library the size of the chapter's real Google
 * Drive (`MANIFEST.md`, canvas note `s-r4-data`: 4,172 documents in 642
 * folders, 7 levels down), which is the 3C brief's first acceptance line
 * (#6453): "browsing and search stay fast".
 *
 * The limits are several times what a laptop takes, so they catch a rule
 * that went quadratic, not a slow CI runner. With `RESOURCES_SCALE_DUMP`
 * set to the file `node scripts/resources-scale.mjs measure --dump` saves,
 * the same checks run over the local API's real answers and the timings
 * print, which is how the numbers on #6453 were taken.
 */
const DOCUMENTS = 4172;
const FOLDERS = 642;
const DEPTH = 7;
const NOW = new Date("2026-11-28T17:00:00Z");

function synthetic(): { folders: FolderRow[]; documents: DocumentRow[] } {
  const drive = "Northfield Drive";
  const folders = [driveFolder(drive)];
  // A chain seven deep under each of a few top folders, then wide levels.
  const paths: string[] = [drive];
  for (let i = 1; folders.length < FOLDERS; i += 1) {
    const parent = paths[Math.floor((i * 7) % paths.length)]!;
    const depth = parent.split(" / ").length;
    if (depth > DEPTH) continue;
    const name = `${parent} / Folder ${i}`;
    paths.push(name);
    folders.push(driveFolder(name));
  }
  const documents = Array.from({ length: DOCUMENTS }, (_, i) =>
    driveCopy(
      `${i % 9 === 0 ? "Budget" : "Report"} ${i}`,
      paths[1 + (i % (paths.length - 1))]!,
      new Date(NOW.getTime() - (i % 2000) * 86_400_000).toISOString(),
      i % 3 === 0 ? { content_type: "image/jpeg" } : {},
    ),
  );
  return { folders, documents };
}

// Unset in CI and in an ordinary run, so it is no input to a cached result.
// eslint-disable-next-line turbo/no-undeclared-env-vars
const DUMP = process.env.RESOURCES_SCALE_DUMP;

function library(): { folders: FolderRow[]; documents: DocumentRow[] } {
  if (!DUMP) return synthetic();
  return JSON.parse(readFileSync(DUMP, "utf8")) as {
    folders: FolderRow[];
    documents: DocumentRow[];
  };
}

function time<T>(label: string, run: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = run();
  const ms = performance.now() - started;
  if (DUMP) {
    process.stderr.write(`${label}: ${ms.toFixed(1)} ms\n`);
  }
  return { value, ms };
}

describe("Resources at the real Drive's size", () => {
  const { folders, documents } = library();

  it("is the size the boards were drawn from", () => {
    expect(documents).toHaveLength(DOCUMENTS);
    expect(folders).toHaveLength(FOLDERS);
  });

  it("builds every place, searches and lists Changed lately well inside a frame budget", () => {
    const index = time("build the index", () =>
      buildResourceIndex(folders, documents),
    );
    const prepared = time("prepare search", () =>
      prepareResourceSearch(index.value),
    );
    const search = time('search "budget"', () =>
      searchResources(index.value, prepared.value, "budget"),
    );
    const typo = time('search "budgte 2"', () =>
      searchResources(index.value, prepared.value, "budgte 2"),
    );
    const changed = time("changed lately", () =>
      changedLately(index.value, { now: new Date() }),
    );

    // Every folder is somewhere to stand, and every file is in one place.
    const places = [...index.value.byKey.values()];
    expect(places.filter((place) => place.folder).length).toBe(
      FOLDERS - (index.value.wrapper ? 1 : 0),
    );
    const listed =
      index.value.files.length +
      places.reduce((sum, place) => sum + place.files.length, 0);
    expect(listed).toBe(DOCUMENTS);
    expect(search.value.length).toBeGreaterThan(0);
    expect(typo.value.length).toBeLessThanOrEqual(search.value.length);
    expect(Array.isArray(changed.value)).toBe(true);

    expect(index.ms).toBeLessThan(500);
    expect(prepared.ms).toBeLessThan(1000);
    expect(search.ms).toBeLessThan(500);
    expect(typo.ms).toBeLessThan(500);
    expect(changed.ms).toBeLessThan(500);
  });
});
