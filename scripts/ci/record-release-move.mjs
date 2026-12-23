#!/usr/bin/env node
// Leave the record of a move that Promote, Roll back and `check:api-breaking:shipped` read
// (lib/release-rings.mjs says what each tag means, #7341).
//
//   KIND=stable      stable now runs these.
//   KIND=taken-back  a rollback took these back.
//
// The tags are annotated, for their date, and one that is there already is written again: stable
// going back to a release makes it the newest once more.
//
// Env: KIND, RELEASES (JSON `[{ tag, sha }]`), GITHUB_TOKEN (contents: write, and see release.yml's
// Create tag step for why it is a person's), GITHUB_REPOSITORY.
import { requireEnv } from "./lib/env.mjs";
import { ghCaller, ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { STABLE_TAGS, TAKEN_BACK_TAGS } from "./lib/release-rings.mjs";

const KINDS = {
  stable: { prefix: STABLE_TAGS, message: "Stable runs" },
  "taken-back": { prefix: TAKEN_BACK_TAGS, message: "Taken back:" },
};

export async function record({ kind, releases, token, repo, fetchImpl = fetch, log = console.log }) {
  if (!Object.hasOwn(KINDS, kind)) throw new Error(`KIND must be stable or taken-back; got ${kind}.`);
  const { prefix, message } = KINDS[kind];
  const gh = ghCaller({ token, fetchImpl });
  for (const { tag, sha } of releases) {
    const name = `${prefix}${tag}`;
    const object = await gh("POST", `/repos/${repo}/git/tags`, { tag: name, message: `${message} ${tag}`, object: sha, type: "commit" });
    const created = await ghRequest({ token, fetchImpl, method: "POST", path: `/repos/${repo}/git/refs`, body: { ref: `refs/tags/${name}`, sha: object.sha } });
    // 422 is GitHub's "that reference already exists". Anything else wrong with it fails the PATCH too.
    if (created.status === 422) await gh("PATCH", `/repos/${repo}/git/refs/tags/${name}`, { sha: object.sha, force: true });
    else if (!created.ok) throw new Error(`Tagging ${name} failed (HTTP ${created.status}).`);
    log(`Tagged ${sha} as ${name}.`);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  record({
    kind: requireEnv("KIND"),
    releases: JSON.parse(requireEnv("RELEASES")),
    token: requireEnv("GITHUB_TOKEN"),
    repo: requireEnv("GITHUB_REPOSITORY"),
  }).catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
