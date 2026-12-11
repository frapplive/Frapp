#!/usr/bin/env node

// A TCP proxy that adds network latency, for measuring a read on the local
// stack as if the database were a real network hop away (#7606).
//
//   node scripts/latency-proxy.mjs --listen 64321 --target 127.0.0.1:54321 \
//     [--min 40] [--max 60] [--seed 7606]
//
// The local stack has no network between the API and the database, so it
// shows how many trips a read makes but not what they cost. This sits in
// front of PostgREST (:54321) or Postgres (:54322) and holds each chunk of
// the server's answer back by a delay drawn between --min and --max
// milliseconds (one draw per answer: every chunk of one answer is held back
// by the same amount, so a large answer pays it once), which is one network
// round trip per request and answer. Chunks keep their order. Bandwidth is not limited.
//
// It listens on 127.0.0.1 only and forwards to the one target named, so it
// can't be used to reach anything else.

import net from "node:net";

function args() {
  const options = { min: "40", max: "60", seed: "7606" };
  const rest = process.argv.slice(2);
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i].startsWith("--") || rest[i + 1] === undefined) {
      console.error(`Unreadable argument: ${rest[i]}`);
      process.exit(1);
    }
    options[rest[i].slice(2)] = rest[i + 1];
  }
  if (!options.listen || !options.target) {
    console.error(
      "Usage: --listen <port> --target <host:port> [--min ms] [--max ms]",
    );
    process.exit(1);
  }
  return options;
}

const options = args();
const [targetHost, targetPort] = options.target.split(":");
const min = Number(options.min);
const max = Number(options.max);

// A small seeded generator, so two runs draw the same delays.
let state = Number(options.seed) >>> 0 || 1;
function random() {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) / 0x100000000;
}

const server = net.createServer((client) => {
  const upstream = net.connect(Number(targetPort), targetHost);
  // One delay per answer: drawn on the first chunk after the client last
  // wrote, then every chunk of that answer is held back by the same amount,
  // in order, as a constant one-way latency would.
  let delay = 0;
  let answering = false;
  let releaseAt = 0;
  client.on("data", (chunk) => {
    answering = false;
    upstream.write(chunk);
  });
  client.on("end", () => upstream.end());
  upstream.on("data", (chunk) => {
    const now = performance.now();
    if (!answering) {
      delay = min + random() * (max - min);
      answering = true;
    }
    releaseAt = Math.max(releaseAt, now + delay);
    setTimeout(() => client.write(chunk), releaseAt - now);
  });
  upstream.on("end", () =>
    setTimeout(() => client.end(), Math.max(0, releaseAt - performance.now())),
  );
  const close = () => {
    client.destroy();
    upstream.destroy();
  };
  client.on("error", close);
  upstream.on("error", close);
  client.on("close", () => upstream.destroy());
});

server.listen(Number(options.listen), "127.0.0.1", () => {
  console.log(
    `latency-proxy: 127.0.0.1:${options.listen} -> ${options.target}, +${min}-${max} ms per answer`,
  );
});
