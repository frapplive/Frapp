#!/usr/bin/env node
// What the server holds of what the emulator walk sent (#8707). The phone
// shows a message and its photos before the server has any of them, so the screen
// proves nothing: this asks the throwaway stack itself.
//
//   node --env-file=apps/api/.env.local scripts/ci/walk-arrived.mjs <since, ISO time> <out.json>
//
// Writes `{ "missing": [...] }`, one sentence for each thing sent since then
// that the server doesn't hold, which emulator-open-times.mjs fails the run
// on. A server that can't be asked is a sentence too, never a pass.
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { downloadObject } from "../storage-backup.mjs";
import { WALK_GREYS, WALK_PHOTO } from "./walk-photo.mjs";

export const NO_MESSAGE = "the server never got the message";
export const shortOf = (count) => `the server got ${count} of the ${WALK_GREYS.length} photos`;

/** What the flow writes (channel-hang.yaml's `output.stamp`). */
const STAMP = /^Emulator proof \d+$/;

/** Which of the walk's photos `bytes` is, or why it's neither: every pixel must decode, in the shape and grey it was sent in. */
async function readPhoto(bytes) {
  let data, info;
  try {
    ({ data, info } = await sharp(bytes, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true }));
  } catch (error) {
    return { fault: `is ${bytes.length} bytes that don't open as a picture (${error.message})` };
  }
  const { width, height, channels } = info;
  if (Math.abs(width / height - WALK_PHOTO.width / WALK_PHOTO.height) > 0.01) {
    return { fault: `is ${width} by ${height}, not the shape it was sent in` };
  }
  const { mean } = (await sharp(data, { raw: { width, height, channels } }).stats()).channels[0];
  const grey = WALK_GREYS.find((sent) => Math.abs(sent - mean) < 20);
  return grey === undefined ? { fault: `is a grey of ${Math.round(mean)}, which neither photo was` } : { grey };
}

export async function missingSince(since, { url, key }, fetchFn = fetch) {
  const timed = (address, init) => fetchFn(address, { ...init, signal: AbortSignal.timeout(30_000) });
  try {
    const query = new URLSearchParams({
      select: "content,chat_message_attachments(bucket,storage_path)",
      created_at: `gte.${since}`,
    });
    const response = await timed(`${url}/rest/v1/chat_messages?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!response.ok) throw new Error(`reading its messages failed: HTTP ${response.status}`);
    const messages = await response.json();
    const missing = [];
    if (!messages.some(({ content }) => STAMP.test(content ?? ""))) missing.push(NO_MESSAGE);
    const photos = messages.flatMap((message) => message.chat_message_attachments);
    if (photos.length < WALK_GREYS.length) missing.push(shortOf(photos.length));
    const greys = new Set();
    for (const { bucket, storage_path: path } of photos) {
      const { fault, grey } = await readPhoto(
        await downloadObject({ supabaseUrl: url, serviceKey: key, bucket, path, fetchImpl: timed }),
      );
      if (fault) missing.push(`a photo on the server ${fault}`);
      else if (greys.has(grey)) missing.push("the server has the same photo twice");
      else greys.add(grey);
    }
    return missing;
  } catch (error) {
    return [`couldn't read what the server got: ${error.message}`];
  }
}

if (isInvokedDirectly(import.meta.url)) {
  const [since, out] = process.argv.slice(2);
  const stack = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  if (!since || !out || !stack.url || !stack.key) {
    console.error("usage: node --env-file=apps/api/.env.local walk-arrived.mjs <since> <out.json>");
    process.exit(2);
  }
  const missing = await missingSince(since, stack);
  writeFileSync(out, `${JSON.stringify({ missing })}\n`);
  console.log(missing.length ? missing.join("\n") : "the server has the message and both photos");
}
