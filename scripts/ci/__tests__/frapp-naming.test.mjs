// The product is Frapp (ADR-25). "Signet" is the design system's internal
// name and never reaches a person: this fails a line of shipped copy that
// says it, or a `signet-` download name, on the phone, the API (and the
// openapi.json /docs serves), the web dashboard with every package it draws
// from, the landing site, the desktop app, the help pages and the waiting
// What's new lines. It also checks the phone's home-screen name.
//
// What counts as copy is ./helpers/copy-lines.mjs's rule: a line is copy
// unless it starts as a comment. Code identifiers (`--signet-*`, `SignetMark`,
// `signet-emblem-B.png`) aren't copy and stay until the internals sweep.
//
// This replaced a 1,189-line table of per-file pins, rosters and floors
// (Paul, 2026-12-18, #8253 item 2: rigid locks over-compensate). A floor on
// each walk stays, so an emptied or mis-rooted walk can't pass by reading
// nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { copyMatches, SIGNET_DOWNLOAD_NAME } from "./helpers/copy-lines.mjs";
import {
  REPO_ROOT,
  SURFACES,
  surfaceFiles,
} from "./helpers/shipped-surfaces.mjs";

const SIGNET = /\bSignet\b/g;

for (const row of SURFACES) {
  test(`the ${row.surface} copy never says Signet`, () => {
    const bans =
      row.surface === "landing" ? [SIGNET] : [SIGNET, SIGNET_DOWNLOAD_NAME];
    const files = surfaceFiles(row);
    const problems = bans.flatMap((ban) =>
      copyMatches(files, ban).map(({ rel, line }) => `${rel}:${line}`),
    );
    assert.deepEqual(problems, []);
  });
}

test("the phone's home-screen name is Frapp", () => {
  const app = JSON.parse(
    readFileSync(join(REPO_ROOT, "apps/mobile/app.json"), "utf8"),
  );
  assert.equal(app.expo.name, "Frapp");
});
