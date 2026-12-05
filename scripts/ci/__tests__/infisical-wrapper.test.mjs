import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  assetFor,
  CHECKSUMS,
  DEFAULT_CACHE,
  extractWithSystemTar,
  systemTar,
  ensureBinary,
  VERSION,
  verifySha256,
} from "../../infisical.mjs";

// scripts/infisical.mjs replaced the @infisical/cli npm package (#6569), whose
// preinstall pinned the repo to tar 7. These cover its pure parts; nothing here
// touches the network.

const repoRoot = join(import.meta.dirname, "..", "..", "..");

const SUPPORTED = [
  ["darwin", "x64", `cli_${VERSION}_darwin_amd64.tar.gz`, "infisical"],
  ["darwin", "arm64", `cli_${VERSION}_darwin_arm64.tar.gz`, "infisical"],
  ["linux", "x64", `cli_${VERSION}_linux_amd64.tar.gz`, "infisical"],
  ["linux", "arm64", `cli_${VERSION}_linux_arm64.tar.gz`, "infisical"],
  ["win32", "x64", `cli_${VERSION}_windows_amd64.zip`, "infisical.exe"],
  ["win32", "arm64", `cli_${VERSION}_windows_arm64.zip`, "infisical.exe"],
];

test("names the release asset and binary for every supported platform", () => {
  for (const [platform, arch, name, binary] of SUPPORTED) {
    const asset = assetFor(platform, arch);
    assert.equal(asset.name, name);
    assert.equal(asset.binary, binary);
    assert.equal(
      asset.url,
      `https://github.com/Infisical/cli/releases/download/v${VERSION}/${name}`,
    );
  }
});

test("every supported asset has a pinned SHA-256, and nothing else is pinned", () => {
  for (const [platform, arch] of SUPPORTED) {
    assert.match(
      assetFor(platform, arch).sha256 ?? "",
      /^[0-9a-f]{64}$/,
      `${platform}/${arch}`,
    );
  }
  assert.equal(Object.keys(CHECKSUMS).length, SUPPORTED.length);
});

test("an unsupported platform fails with a message naming it", () => {
  assert.throws(
    () => assetFor("freebsd", "x64"),
    /no pinned Infisical CLI build for freebsd\/x64/,
  );
  assert.throws(() => assetFor("linux", "ia32"), /linux\/ia32/);
});

test("verifySha256 accepts a match and refuses a mismatch", () => {
  const bytes = Buffer.from("hello");
  const good = createHash("sha256").update(bytes).digest("hex");
  assert.doesNotThrow(() => verifySha256(bytes, good, "x"));
  assert.throws(
    () => verifySha256(bytes, "0".repeat(64), "x"),
    /failed its checksum/,
  );
});

function fakeFetch(body, status = 200) {
  return async () => ({
    ok: status < 400,
    status,
    arrayBuffer: async () => Buffer.from(body),
  });
}

test("a download that fails its checksum is refused and nothing is cached", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "infisical-wrapper-"));
  try {
    let extracted = false;
    await assert.rejects(
      ensureBinary({
        platform: "linux",
        arch: "x64",
        cacheDir,
        fetchImpl: fakeFetch("tampered"),
        extract: () => {
          extracted = true;
        },
      }),
      /failed its checksum/,
    );
    assert.equal(extracted, false, "a bad archive must never reach tar");
    assert.equal(existsSync(join(cacheDir, "infisical")), false);
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("an HTTP error is reported with its status", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "infisical-wrapper-"));
  try {
    await assert.rejects(
      ensureBinary({
        platform: "linux",
        arch: "x64",
        cacheDir,
        fetchImpl: fakeFetch("", 503),
      }),
      /HTTP 503/,
    );
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("a cached binary is used without downloading", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "infisical-wrapper-"));
  try {
    writeFileSync(join(cacheDir, "infisical"), "");
    const path = await ensureBinary({
      platform: "linux",
      arch: "x64",
      cacheDir,
      fetchImpl: () => assert.fail("must not download when cached"),
    });
    assert.equal(path, join(cacheDir, "infisical"));
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("the dev:* scripts go through the wrapper, and the npm package is gone", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  for (const name of [
    "dev:api",
    "dev:web",
    "dev:landing",
    "dev:stack",
    "dev:mobile",
  ]) {
    assert.match(
      pkg.scripts[name],
      /^node scripts\/infisical\.mjs run --env=/,
      name,
    );
  }
  assert.equal(pkg.scripts.infisical, "node scripts/infisical.mjs");
  assert.equal(pkg.optionalDependencies?.["@infisical/cli"], undefined);
  assert.equal(pkg.dependencies?.["@infisical/cli"], undefined);
  assert.equal(pkg.devDependencies?.["@infisical/cli"], undefined);
});

test(
  "downloads, verifies, extracts with the system tar and caches an executable",
  {
    skip: process.platform === "win32" && "builds a .tar.gz with POSIX tar",
  },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "infisical-wrapper-"));
    try {
      // A stand-in release archive laid out like the real one: the binary at the root.
      const src = join(dir, "src");
      mkdirSync(src);
      writeFileSync(join(src, "infisical"), "#!/bin/sh\necho fake\n");
      writeFileSync(join(src, "README.md"), "not the binary");
      const archive = join(dir, "release.tar.gz");
      execFileSync("tar", [
        "-czf",
        archive,
        "-C",
        src,
        "infisical",
        "README.md",
      ]);
      const bytes = readFileSync(archive);
      const name = assetFor("linux", "x64").name;
      const cacheDir = join(dir, "cache");

      const path = await ensureBinary({
        platform: "linux",
        arch: "x64",
        cacheDir,
        checksums: { [name]: createHash("sha256").update(bytes).digest("hex") },
        fetchImpl: fakeFetch(bytes),
        extract: extractWithSystemTar,
      });

      assert.equal(path, join(cacheDir, "infisical"));
      assert.equal(readFileSync(path, "utf8"), "#!/bin/sh\necho fake\n");
      assert.ok(
        statSync(path).mode & 0o100,
        "the cached binary must be executable",
      );
      assert.equal(
        existsSync(join(cacheDir, "README.md")),
        false,
        "only the binary is extracted",
      );
      assert.deepEqual(
        (await import("node:fs")).readdirSync(cacheDir),
        ["infisical"],
        "the download's work directory is cleaned up",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("on Windows, runs System32's tar by full path, never a PATH lookup", () => {
  // Git Bash puts Git's GNU tar first on PATH, and it can't read the zip.
  assert.equal(
    systemTar("win32", { SystemRoot: "D:\\Win" }),
    "D:\\Win\\System32\\tar.exe",
  );
  assert.equal(systemTar("win32", {}), "C:\\Windows\\System32\\tar.exe");
  assert.equal(systemTar("linux", {}), "tar");
  assert.equal(systemTar("darwin", {}), "tar");
});

test("the binary is cached in the gitignored .cache/, so npm ci keeps it", () => {
  assert.equal(DEFAULT_CACHE, join(repoRoot, ".cache", "infisical", VERSION));
});
