// @vitest-environment node
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

/*
  Spec files that share a process can't reach each other (#8796):
  `scripts/vitest/shared-worker-runner.mjs`, run for real on the two small
  suites in `shared-worker/`.
*/
type FileResult = {
  name: string;
  message: string;
  assertionResults: {
    title: string;
    status: string;
    failureMessages: string[];
  }[];
};

const root = join(import.meta.dirname, "shared-worker");
const vitest = join(
  dirname(createRequire(import.meta.url).resolve("vitest/package.json")),
  "vitest.mjs",
);

const run = (suite: string, processes: number) =>
  new Promise<FileResult[]>((resolve, reject) => {
    const args = ["run", suite, "--root", root, "--reporter=json"];
    execFile(
      process.execPath,
      [vitest, ...args, `--maxWorkers=${processes}`],
      (_, stdout, stderr) => {
        const start = stdout.indexOf('{"');
        if (start === -1) reject(new Error(`${stdout}\n${stderr}`));
        else resolve(JSON.parse(stdout.slice(start)).testResults);
      },
    );
  });

it.each([
  { processes: 1, handedOver: "all at once" },
  // Vitest does more between these, such as loading the runner again.
  { processes: 2, handedOver: "one at a time" },
])(
  "starts each file as if it had the process to itself, $handedOver",
  { timeout: 60_000 },
  async ({ processes }) => {
    const files = await run("leaks", processes);
    const tests = files.flatMap((file) => file.assertionResults);
    expect(files.map((file) => file.message)).toEqual(["", "", ""]);
    expect(tests.flatMap((test) => test.failureMessages)).toEqual([]);
    expect(tests.map((test) => test.status)).toEqual(Array(12).fill("passed"));
    const used = files.map((file) => file.assertionResults[0]?.title);
    expect(new Set(used).size).toBe(processes);
  },
);

it.each([
  {
    suite: "stuck",
    problem: /^Not run: a test in (\S+) never finished its act/,
  },
  { suite: "fixed", problem: /^Not run: (\S+) defined leftBehind so that it/ },
])(
  "names the file that spoilt the process, in every file after it: $suite",
  { timeout: 60_000 },
  async ({ suite, problem }) => {
    const files = await run(suite, 1);
    const after = files.filter((file) => problem.test(file.message));
    expect(after).toHaveLength(files.length - 1);
    const [culprit] = files.filter((file) => !after.includes(file));
    for (const { message } of after)
      expect(culprit!.name).toContain(problem.exec(message)![1]);
  },
);
