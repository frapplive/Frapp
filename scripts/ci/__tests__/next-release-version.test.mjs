import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextReleaseVersion } from "../next-release-version.mjs";

const SHA = "a".repeat(40);

function fakeGit({ tags = ["v0.51.2", "v0.51.1"], onSha = [], subjects = [] } = {}) {
  return (args) => {
    if (args[0] === "tag" && args.includes("--list")) return tags.join("\n");
    if (args[0] === "tag") return `${onSha.join("\n")}\n`;
    assert.deepEqual(args, ["log", "--format=%s", `${tags[0]}..${SHA}`]);
    return `${subjects.join("\n")}\n`;
  };
}

/** The pull request reads `resolveReleaseBump` makes, each answering `labels`. */
const labelled = (labels) => async () =>
  new Response(JSON.stringify({ labels: labels.map((name) => ({ name })) }), { status: 200 });

const next = (git, over = {}) =>
  nextReleaseVersion({
    sha: SHA,
    git,
    repo: "o/r",
    token: "t",
    fetchImpl: labelled([]),
    logger: {},
    ...over,
  });

describe("nextReleaseVersion", () => {
  it("bumps by the merged pull requests' labels, as release.yml does", async () => {
    const git = fakeGit({ subjects: ["Add rings (#12)"] });
    assert.equal(await next(git), "0.51.3");
    assert.equal(await next(git, { fetchImpl: labelled(["release:minor"]) }), "0.52.0");
  });

  it("takes the bump a person picked", async () => {
    assert.equal(await next(fakeGit({ subjects: ["x (#1)"] }), { bump: "major" }), "1.0.0");
  });

  it("keeps the newest tag's version for a commit that already carries it", async () => {
    assert.equal(await next(fakeGit({ onSha: ["v0.51.2"] }), { bump: "minor" }), "0.51.2");
  });

  it("takes a higher version for an older release sent out again", async () => {
    assert.equal(await next(fakeGit({ onSha: ["v0.51.1"] })), "0.51.3");
  });

  it("fails rather than guess from a tag that is not a release", async () => {
    await assert.rejects(next(fakeGit({ tags: ["v1.0.0-rc1"] })), /not a vX\.Y\.Z release/);
  });
});
