/*
  `plugins: [sharedWorker()]` in a suite's vitest.config.ts runs its spec files
  in shared processes instead of one process each. What each file still starts
  with, and what to do when one reaches the next: `shared-worker-runner.mjs`.
*/
import { hash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { BaseSequencer } from "vitest/node";

const here = import.meta.dirname;
const require = createRequire(import.meta.url);
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`));

/**
 * These hold on to the page they loaded in, so they load again with each new
 * one. Two of them need their ESM builds for that: the CommonJS ones load their
 * own files through Node, which keeps them.
 */
const TESTING_LIBRARY = /\/@testing-library\/(dom|react|user-event)\//;
const TESTING_LIBRARY_ESM = {
  "@testing-library/dom": "dist/@testing-library/dom.esm.js",
  "@testing-library/react": "dist/@testing-library/react.esm.js",
};

/** The file's own `@vitest-environment` comment, or the suite's setting. */
const environmentOf = ({ moduleId, project }) =>
  /@(?:vitest|jest)-environment\s+([\w-]+)/.exec(
    readFileSync(moduleId, "utf8"),
  )?.[1] ?? project.config.environment;

/**
 * Files that need a page together, and files that need none together: a process
 * serves one or the other, and alternating would start a new one every time.
 * `npm test -- --sequence.seed=7` runs each group in an order of its own, which
 * is how to look for a file that reaches the next.
 */
class SharedWorkerSequencer extends BaseSequencer {
  async sort(specs) {
    const { seed } = this.ctx.config.sequence;
    const place = ({ moduleId }) => hash("md5", `${seed} ${moduleId}`);
    const ordered =
      seed === undefined
        ? await super.sort(specs)
        : specs.toSorted((a, b) => (place(a) < place(b) ? -1 : 1));
    return Object.values(Object.groupBy(ordered, environmentOf)).flat();
  }
}

/** @param {{ inline?: (string | RegExp)[] }} [options] */
export function sharedWorker({ inline = [] } = {}) {
  return {
    name: "frapp:shared-worker",
    config: () => ({
      resolve: {
        alias: Object.entries(TESTING_LIBRARY_ESM).map(([name, file]) => ({
          find: new RegExp(`^${name}$`),
          replacement: join(packageDir(name), file),
        })),
      },
      test: {
        isolate: false,
        sequence: { sequencer: SharedWorkerSequencer },
        execArgv: ["--import", join(here, "shared-worker-page.mjs")],
        runner: join(here, "shared-worker-runner.mjs"),
        server: {
          deps: {
            inline: [TESTING_LIBRARY, ...inline],
            // The runner remembers how the process started, so a spec's own
            // `vi.resetModules()` must not load it again.
            external: [/\/scripts\/vitest\//],
          },
        },
      },
    }),
  };
}
