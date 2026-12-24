// Numbered lines in the shape the API writes them, for scripts/gcp/lake-proof.sh,
// then the ending it is asked for. No secrets, no database, nobody's data.
//
// ENDING: `exit`, `crash` or `memory` after LINES lines; `stop` keeps writing
// until Cloud Run stops this copy. A crash is `process.abort()`: the first
// process in a container can't kill itself with a signal.
const { ENDING = "exit", LINES = "2500", PORT = "8080" } = process.env;
const last = ENDING === "stop" ? Infinity : Number(LINES);
const boot = require("node:crypto").randomUUID();
let sent = 0;
let slowest = 0;
let stopping = false;

function put(row, done) {
  const started = performance.now();
  const rows = JSON.stringify([{ kind: "proof", boot, ending: ENDING, ...row }]);
  process.stdout.write(`${JSON.stringify({ lake: 1, rows })}\n`, () => {
    slowest = Math.max(slowest, performance.now() - started);
    done?.();
  });
}

function end() {
  if (ENDING === "crash") process.abort();
  if (ENDING === "memory") for (const hog = []; ; ) hog.push(Buffer.alloc(5e7, 1));
  process.exit(0);
}

// 250 lines a second. One in 500 is near the API's own 16 KB limit for a line.
function write() {
  for (let i = 0; i < 25 && sent < last; i++) {
    sent += 1;
    put({ n: sent, pad: "x".repeat(sent % 500 ? 700 : 15000) });
  }
  if (stopping || sent >= last) put({ wrote: sent, slowest_ms: Math.round(slowest) }, end);
  else setTimeout(write, 100);
}

process.on("SIGTERM", () => {
  stopping = true;
});
if (ENDING === "stop") require("node:http").createServer((_, res) => res.end("ok")).listen(PORT, write);
else write();
