#!/usr/bin/env node

// The updater's entry point on the machine: console-release.service runs this
// file, and everything it does is in console-release.mjs beside it.

import { main } from "./console-release.mjs";

main(process.argv.slice(2)).catch((error) => {
  console.error(JSON.stringify({ event: "run_failed", reason: error.message }));
  process.exit(1);
});
