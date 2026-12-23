// Which update each ring's phones are given (move-phone-ring.mjs, #7341).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { movePhoneRing } from "../move-phone-ring.mjs";

/** Commits in order: a hex digit repeated, so a later one is a later merge. */
const c = (n) => String(n).repeat(40);
const git = ([, , sha, of]) => {
  if (sha > of) throw Object.assign(new Error("not an ancestor"), { status: 1 });
  return "";
};
const update = (n, over = {}) => ({ group: `g${n}`, message: `Deploy production ${c(n)} https://github.com/o/r/actions/runs/1`, platforms: "android, ios", isRollBackToEmbedded: false, ...over });

/** eas-cli over `{ channel: [newest update, ...] }`, for one app version. */
function eas(channels, { fail = () => false } = {}) {
  const writes = [];
  const run = (args) => {
    const option = (name) => args[args.indexOf(name) + 1];
    if (args[0] === "update:list") {
      const [limit, offset] = [Number(option("--limit")), Number(option("--offset"))];
      const all = option("--runtime-version") === "0.20.0" ? (channels[option("--branch")] ?? []) : [];
      return `a notice from eas\n${JSON.stringify({ currentPage: all.slice(offset, offset + limit) })}`;
    }
    if (fail(args)) throw new Error("eas exited 1.");
    writes.push(args.join(" "));
    return "";
  };
  return { run, writes };
}
const IOS = [{ version: "0.20.0", platform: "ios" }];
const move = (from, to, n, fake, builds = IOS) => movePhoneRing({ from, to, sha: c(n), builds, git, run: fake.run });

describe("Promote", () => {
  it("republishes beta's newest update that the release includes", () => {
    const fake = eas({ beta: [update(5), update(4), update(3)], production: [update(2)] });
    assert.deepEqual(move("beta", "production", 4, fake).failed, []);
    assert.deepEqual(fake.writes, [`update:republish --group g4 --destination-channel production --platform ios --message ${c(4)} on production, moved to ${c(4)} --non-interactive`]);
  });

  it("skips an update that was taken back from beta", () => {
    // 5 was rolled back to 4 by republishing 4, so 4 is the newest again.
    const back = update(4, { group: "g4again", message: `${c(4)} on beta, moved to ${c(4)}` });
    const fake = eas({ beta: [back, update(5), update(4)], production: [update(2)] });
    move("beta", "production", 5, fake);
    assert.match(fake.writes[0], /--group g4again /);
  });

  it("does nothing when stable is on it already, or beta never had an update for that version", () => {
    const same = eas({ beta: [update(4)], production: [update(4, { group: "p4" })] });
    assert.match(move("beta", "production", 4, same).lines[0], /already on 444444444/);
    const none = eas({ production: [update(2)] });
    assert.match(move("beta", "production", 4, none).lines[0], /beta has no update for it/);
    assert.deepEqual([...same.writes, ...none.writes], []);
  });

  it("refuses an update nobody can place, published by hand", () => {
    const fake = eas({ beta: [update(5, { message: "quick fix" }), update(4)] });
    assert.deepEqual(move("beta", "production", 5, fake).failed, ["ios 0.20.0"]);
    assert.deepEqual(fake.writes, []);
  });

  it("carries a return to the store build across", () => {
    const fake = eas({ beta: [update(4, { isRollBackToEmbedded: true })], production: [update(3)] });
    move("beta", "production", 4, fake);
    assert.match(fake.writes[0], /^update:roll-back-to-embedded --channel production --runtime-version 0\.20\.0 --platform ios/);
  });
});

describe("Roll back", () => {
  it("republishes the ring's own newest update that is old enough", () => {
    const fake = eas({ beta: [update(5), update(4), update(3)] });
    move("beta", "beta", 4, fake);
    assert.match(fake.writes[0], /--group g4 --destination-channel beta /);
  });

  it("goes back to the store build's own JavaScript when no update is old enough", () => {
    const fake = eas({ production: [update(5)] });
    assert.match(move("production", "production", 4, fake).lines[0], /back on its store build/);
    assert.match(fake.writes[0], /^update:roll-back-to-embedded --channel production /);
  });

  it("takes back an update published by hand", () => {
    const fake = eas({ production: [update(5, { message: "quick fix" }), update(4)] });
    move("production", "production", 4, fake);
    assert.match(fake.writes[0], /--group g4 /);
  });

  it("leaves a version alone that never had an update", () => {
    const fake = eas({});
    assert.match(move("beta", "beta", 4, fake).lines[0], /already on its store build/);
    assert.deepEqual(fake.writes, []);
  });

  it("reads past the first page", () => {
    const fake = eas({ beta: [...Array.from({ length: 60 }, () => update(5)), update(4)] });
    move("beta", "beta", 4, fake);
    assert.match(fake.writes[0], /--group g4 /);
  });
});

it("one version failing doesn't keep the others from moving, and is named", () => {
  const fake = eas({ beta: [update(5), update(4)] }, { fail: (args) => args.includes("ios") });
  const { failed, lines } = move("beta", "beta", 4, fake, [...IOS, { version: "0.20.0", platform: "android" }]);
  assert.deepEqual(failed, ["ios 0.20.0"]);
  assert.match(lines[0], /not moved/);
  assert.match(fake.writes[0], /--platform android/);
});

it("only an update for the phone's platform counts", () => {
  const fake = eas({ beta: [update(5), update(4, { platforms: "android" }), update(3)] });
  move("beta", "beta", 4, fake);
  assert.match(fake.writes[0], /--group g3 /);
});
