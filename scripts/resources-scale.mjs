#!/usr/bin/env node

// Resources at real scale, on a local database only (cutover 3C, #6453).
//
// The 3C brief's first acceptance line is that browsing and search stay fast
// at the size of the chapter's real Google Drive, which the reference boards
// were drawn from (`spec/ui/reference/MANIFEST.md`, canvas note `s-r4-data`):
// 4,172 documents in 642 folders, up to 7 levels down, 4 files in a folder at
// the median and 71 at most, 20 changed in the last 30 days, 13 of them
// receipt photos in one folder. Nothing local is that size, so this makes a
// library shaped like it and times the reads the new screens depend on.
//
//   node scripts/resources-scale.mjs seed    --chapter <id> --user <id>
//   node scripts/resources-scale.mjs measure --chapter <id> --token <jwt> [--dump <file>]
//   node scripts/resources-scale.mjs clean   --chapter <id>
//
// `seed` writes rows only: `chapter_document_folders` and `chapter_documents`,
// each document a Drive copy whose `storage_path` names a file that does not
// exist. It never calls Storage, so the documents bucket is not read, written
// or emptied, and a seeded file can be listed and searched but not opened.
// `clean` deletes exactly the rows `seed` made (their Drive ids start with
// `scale-`). Both refuse any database that is not on this machine, so neither
// can reach staging or production whatever the environment holds.
//
// `measure` reads `GET /v1/documents?minutes=true` and
// `GET /v1/documents/folders` from the local API the way the screens do, and
// prints how long each took and how large it was. `--dump` saves both answers
// as JSON, which `packages/hooks/src/resources-scale.spec.ts` times the shared
// browse rules over (`RESOURCES_SCALE_DUMP=<file>`).

import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import pg from "pg";

const DOCUMENTS = 4172;
const FOLDERS = 642;
const MAX_DEPTH = 7;
const MOST_IN_A_FOLDER = 71;
const WRAPPER = "Northfield Drive";
const SEPARATOR = " / ";
const NAME_MAX = 100;
const SHORTENED_MAX = NAME_MAX - 5;
const NOW = Date.now();
const DAY = 86_400_000;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function args() {
  const [command, ...rest] = process.argv.slice(2);
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i].startsWith("--") || rest[i + 1] === undefined) {
      fail(`Unreadable argument: ${rest[i]}`);
    }
    options[rest[i].slice(2)] = rest[i + 1];
  }
  return { command, options };
}

/** A local address, or the script stops: it must never reach a hosted project. */
function localOnly(url, what) {
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    fail(
      `${what} is ${host}, not this machine. This script only runs locally.`,
    );
  }
  return url;
}

function database() {
  const url = localOnly(
    process.env.RESOURCES_SCALE_DB_URL ??
      "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    "The database",
  );
  return new pg.Client({ connectionString: url });
}

/** A small seeded generator, so every run makes the same library. */
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// As `folderPath` in the API's google-drive-sync.service.ts names a synced
// folder: its path from the connected folder, or, when that is too long for a
// folder name, the connected folder's name, "…", and as many of the last
// names as fit. Kept in step by hand; a deep folder here must be named the
// way sync would name it, or the "…" row the screens draw is never exercised.
function folderPath(parent, path) {
  const own = path[path.length - 1];
  const full = parent === null ? own : `${parent}${SEPARATOR}${own}`;
  if (full.length <= NAME_MAX || path.length < 2) {
    return full.slice(0, NAME_MAX).trim();
  }
  const head = path[0].slice(0, 40).trim();
  const tail = [];
  for (let i = path.length - 1; i > 0; i -= 1) {
    const candidate = [head, "…", path[i], ...tail].join(SEPARATOR);
    if (candidate.length > SHORTENED_MAX) break;
    tail.unshift(path[i]);
  }
  if (tail.length === 0) {
    return [head, "…", own].join(SEPARATOR).slice(0, SHORTENED_MAX).trim();
  }
  if (tail.length === path.length - 1) return [head, ...tail].join(SEPARATOR);
  return [head, "…", ...tail].join(SEPARATOR);
}

const TOP = [
  "Accreditation",
  "BCA",
  "Chapter-Wide",
  "Committees",
  "Old class material",
];
const COMMITTEES = [
  "Brotherhood",
  "Build To Lead (Brother Development)",
  "Community Service-Philanthropy",
  "Foundations of Courage (NM Education)",
  "Grad Relations",
  "Housing",
  "IFC",
  "Professional Development",
  "Public Relations",
  "Recruitment",
  "Risk",
  "Scholarship",
  "Stewardship",
  "Web-Tech",
  "Wellness",
];
const WORDS = [
  "Past Semesters",
  "Fall 2017",
  "Spring 2018",
  "Fall 2018",
  "Spring 2021",
  "Fall 2026",
  "Receipts",
  "Budget",
  "Planning",
  "Grad Weekend",
  "Treasurer",
  "Exams and Homework",
  "Composite Pics",
  "Flyers",
  "Contracts",
  "Meeting Notes",
  "Photos",
];
const TITLES = [
  "BUDGET",
  "Rush Budget",
  "Planning and Budget",
  "Transactions",
  "Roster",
  "Agenda",
  "Midterm 1",
  "Homework 4",
  "Final Exam",
  "Receipt",
  "Flyer",
  "Contract",
  "Bylaws",
  "Report",
];
// About half the real library is PDFs (2,013 of 4,172).
const TYPES = [
  ["application/pdf", "pdf", 48],
  [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xlsx",
    20,
  ],
  ["image/jpeg", "jpg", 17],
  [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "docx",
    10,
  ],
  [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "pptx",
    5,
  ],
];

/** The folders, wrapper first: `{ name, path, depth }`, depth 0 the wrapper. */
function makeFolders(next) {
  const folders = [{ name: WRAPPER, path: [WRAPPER], depth: 0 }];
  const names = new Set([WRAPPER]);
  const add = (parent, own) => {
    const path = [...parent.path, own];
    let name = folderPath(parent.name, path);
    for (let n = 2; names.has(name); n += 1) {
      name = `${folderPath(parent.name, path)} (${n})`;
    }
    names.add(name);
    const folder = { name, path, depth: parent.depth + 1 };
    folders.push(folder);
    return folder;
  };
  const top = TOP.map((own) => add(folders[0], own));
  const committees = COMMITTEES.map((own) => add(top[3], own));
  const open = [...top, ...committees];
  while (folders.length < FOLDERS) {
    // Deeper folders are likelier parents, so the tree reaches seven levels.
    const parent = open[Math.floor(next() ** 0.6 * open.length)];
    if (parent.depth >= MAX_DEPTH) continue;
    const own = `${WORDS[Math.floor(next() * WORDS.length)]} ${Math.floor(next() * 90) + 10}`;
    open.push(add(parent, own));
  }
  return folders;
}

/** How many files each folder holds: a median of 4, one folder with the most. */
function fileCounts(folders, next) {
  const counts = folders.map(() =>
    Math.max(1, Math.round(4 * (0.4 + next() * 1.3))),
  );
  counts[0] = 0;
  counts[30] = MOST_IN_A_FOLDER;
  let total = counts.reduce((sum, count) => sum + count, 0);
  // The rest goes to every fifth folder, so some are large, as the real
  // Drive's class material is.
  for (let pass = 0; total < DOCUMENTS; pass += 1) {
    for (
      let i = 1 + (pass % 5);
      i < folders.length && total < DOCUMENTS;
      i += 5
    ) {
      const more = Math.min(
        12,
        DOCUMENTS - total,
        MOST_IN_A_FOLDER - counts[i],
      );
      if (more > 0) {
        counts[i] += more;
        total += more;
      }
    }
  }
  return counts;
}

function makeDocuments(folders, next) {
  const counts = fileCounts(folders, next);
  const documents = [];
  // The burst goes in a Receipts folder that will hold at least thirteen.
  const receipts =
    folders.find(
      (folder, index) =>
        folder.name.includes("Receipts") && counts[index] >= 13,
    ) ?? folders[30];
  let lately = 0;
  for (const [index, folder] of folders.entries()) {
    for (let i = 0; i < counts[index]; i += 1) {
      let roll = next() * 100;
      const [type, extension] =
        TYPES.find(([, , share]) => (roll -= share) < 0) ?? TYPES[0];
      // Old by default (back to 2010); 218 changed in the last year.
      let age = 365 + next() * 15 * 365;
      if (documents.length % 19 === 0) age = 30 + next() * 335;
      // Seven changed this month, one at a time.
      if (documents.length % 600 === 5 && lately < 7) {
        lately += 1;
        age = 1 + next() * 28;
      }
      documents.push({
        title: `${TITLES[Math.floor(next() * TITLES.length)]} ${documents.length}`,
        folder: folder.name,
        type,
        extension,
        modified: new Date(NOW - age * DAY).toISOString(),
      });
    }
  }
  // And thirteen receipt photos added to one folder in a few days.
  let photos = 0;
  for (const doc of documents) {
    if (photos === 13) break;
    if (doc.folder !== receipts.name) continue;
    doc.type = "image/jpeg";
    doc.extension = "jpg";
    doc.title = `IMG_${4100 + photos}`;
    doc.modified = new Date(NOW - (12 + photos * 0.3) * DAY).toISOString();
    photos += 1;
  }
  return documents.slice(0, DOCUMENTS);
}

async function insert(client, table, columns, rows) {
  const BATCH = 500;
  for (let start = 0; start < rows.length; start += BATCH) {
    const batch = rows.slice(start, start + BATCH);
    const values = [];
    const tuples = batch.map((row, r) => {
      values.push(...row);
      return `(${row.map((_, c) => `$${r * row.length + c + 1}`).join(", ")})`;
    });
    await client.query(
      `insert into ${table} (${columns.join(", ")}) values ${tuples.join(", ")}`,
      values,
    );
  }
}

async function seed({ chapter, user }) {
  if (!chapter || !user) fail("seed needs --chapter <id> and --user <id>");
  const next = random(6453);
  const folders = makeFolders(next);
  const documents = makeDocuments(folders, next);
  const client = database();
  await client.connect();
  try {
    const existing = await client.query(
      "select count(*)::int as count from chapter_documents where chapter_id = $1 and drive_file_id like 'scale-%'",
      [chapter],
    );
    if (existing.rows[0].count > 0) {
      fail("This chapter already holds a scale library. Run clean first.");
    }
    // Officers only, as every folder of the real Drive is: the chapter's
    // highest tier, so the read pays for checking a list on every row.
    const tier = await client.query(
      "select id from role_tiers where chapter_id = $1 order by position limit 1",
      [chapter],
    );
    const list = tier.rows[0] ? [`tier:${tier.rows[0].id}`] : null;
    await client.query("begin");
    await insert(
      client,
      "chapter_document_folders",
      ["chapter_id", "name", "drive_folder_id", "who_can_see"],
      folders.map((folder, i) => [
        chapter,
        folder.name,
        `scale-folder-${i}`,
        list,
      ]),
    );
    await insert(
      client,
      "chapter_documents",
      [
        "chapter_id",
        "title",
        "folder",
        "storage_path",
        "uploaded_by",
        "content_type",
        "byte_size",
        "drive_file_id",
        "drive_modified_at",
        "drive_url",
      ],
      documents.map((doc, i) => [
        chapter,
        doc.title,
        doc.folder,
        `${chapter}/scale/${i}.${doc.extension}`,
        user,
        doc.type,
        20_000 + i,
        `scale-${i}`,
        doc.modified,
        `https://drive.google.com/file/d/scale-${i}/view`,
      ]),
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
  const deepest = Math.max(...folders.map((folder) => folder.depth));
  const shortened = folders.filter((folder) =>
    folder.name.includes("…"),
  ).length;
  console.log(
    `Seeded ${documents.length} documents in ${folders.length} folders, ${deepest} levels down; ${shortened} folder names shortened with "…".`,
  );
}

async function clean({ chapter }) {
  if (!chapter) fail("clean needs --chapter <id>");
  const client = database();
  await client.connect();
  try {
    const documents = await client.query(
      "delete from chapter_documents where chapter_id = $1 and drive_file_id like 'scale-%'",
      [chapter],
    );
    const folders = await client.query(
      "delete from chapter_document_folders where chapter_id = $1 and drive_folder_id like 'scale-folder-%'",
      [chapter],
    );
    console.log(
      `Removed ${documents.rowCount} documents and ${folders.rowCount} folders.`,
    );
  } finally {
    await client.end();
  }
}

async function timed(url, headers) {
  const started = performance.now();
  const response = await fetch(url, { headers });
  const text = await response.text();
  const ms = performance.now() - started;
  if (!response.ok)
    fail(`${url} answered ${response.status}: ${text.slice(0, 200)}`);
  return { ms, bytes: Buffer.byteLength(text), body: JSON.parse(text) };
}

async function measure({ chapter, token, dump, runs = "5" }) {
  if (!chapter || !token)
    fail("measure needs --chapter <id> and --token <jwt>");
  const api = localOnly(
    process.env.RESOURCES_SCALE_API_URL ?? "http://localhost:3001",
    "The API",
  );
  const headers = { authorization: `Bearer ${token}`, "x-chapter-id": chapter };
  const reads = {
    documents: `${api}/v1/documents?minutes=true`,
    folders: `${api}/v1/documents/folders`,
  };
  const count = Number(runs);
  if (!Number.isInteger(count) || count < 1)
    fail("--runs must be a whole number, 1 or more");
  const answers = {};
  for (const [name, url] of Object.entries(reads)) {
    const times = [];
    let last;
    for (let i = 0; i < count; i += 1) {
      last = await timed(url, headers);
      times.push(last.ms);
    }
    answers[name] = last.body;
    const sorted = [...times].sort((a, b) => a - b);
    console.log(
      `${name}: ${last.body.length} rows, ${(last.bytes / 1024).toFixed(0)} KB; first ${times[0].toFixed(0)} ms, median ${sorted[Math.floor(sorted.length / 2)].toFixed(0)} ms, slowest ${sorted.at(-1).toFixed(0)} ms over ${times.length} reads`,
    );
  }
  if (dump) {
    writeFileSync(dump, JSON.stringify(answers));
    console.log(`Saved both answers to ${dump}`);
  }
}

const { command, options } = args();
const commands = { seed, clean, measure };
if (!commands[command]) {
  fail(
    "Usage: node scripts/resources-scale.mjs <seed|measure|clean> --chapter <id> …",
  );
}
await commands[command](options);
