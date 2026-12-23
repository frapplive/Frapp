import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Handing `Sentry` itself to a function makes the bundler keep all of it:
 * session replay, the feedback form and every other framework's router, about
 * 220 KB on every page (#8692). Hand over the calls instead:
 * `{ captureMessage: Sentry.captureMessage }`.
 */
function handsOverWhole(source: string): boolean {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/^import [^;]*;$/gm, "")
    .replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
  // Any mention that isn't one call or type of it: `Sentry.captureMessage`,
  // `typeof Sentry.x`, or a property that happens to have the name.
  return /(?<![\w$])(?<!(?<!\.)\.)Sentry(?![\w$]|\s*[.:])/.test(code);
}

const WEB = join(__dirname, "../..");
const FOLDERS = ["app", "frapp", "lib", "components"];

function browserFiles(): string[] {
  const inFolders = FOLDERS.flatMap((folder) =>
    readdirSync(join(WEB, folder), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.spec\.tsx?$/.test(file))
      .map((file) => join(folder, file)),
  );
  return ["instrumentation-client.ts", ...inFolders];
}

describe("the Sentry SDK in what a page loads", () => {
  it("is never handed over whole", () => {
    const files = browserFiles();
    expect(files.length).toBeGreaterThan(200);
    const whole = files.filter((file) =>
      handsOverWhole(readFileSync(join(WEB, file), "utf8")),
    );
    expect(whole).toEqual([]);
  });

  it.each([
    "report(problem, Sentry)",
    "reporter(Sentry);",
    "f({ sentry: Sentry })",
    "const sdk = Sentry;",
    "const all = [Sentry];",
    "const mine = { ...Sentry };",
    "<Host sentry={Sentry} />",
  ])("catches %s", (code) => {
    expect(handsOverWhole(code)).toBe(true);
  });

  it.each([
    'import * as Sentry from "@sentry/nextjs";',
    "report(problem, Sentry.captureMessage)",
    "Sentry\n  .captureMessage(text)",
    "// errors are reported (Sentry)",
    "/** goes to PostHog, Sentry, and the log */",
    'const label = "Sentry";',
  ])("leaves %s alone", (code) => {
    expect(handsOverWhole(code)).toBe(false);
  });
});
