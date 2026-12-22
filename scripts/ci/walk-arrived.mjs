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
import { WALK_PHOTO } from "./walk-photo.mjs";

export const NO_MESSAGE = "the server never got the message";
/** The flow picks two at once: they ask for their upload links together. */
export const PHOTOS = 2;
export const shortOf = (count) => `the server got ${count} of the ${PHOTOS} photos`;

/** What the flow writes (channel-hang.yaml's `output.stamp`). */
const STAMP = /^Emulator proof \d+$/;

async function ask(fetchFn, { url, key }, path) {
  const response = await fetchFn(`${url}${path}`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${path.split("?")[0]} answered ${response.status}`);
  return response;
}

/** Why `bytes` aren't one of the walk's photos, or null: every pixel must decode, in the shape it was sent. */
async function photoFault(bytes) {
  let info;
  try {
    ({ info } = await sharp(bytes, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true }));
  } catch (error) {
    return `is ${bytes.length} bytes that don't open as a picture (${error.message})`;
  }
  const off = Math.abs(info.width / info.height - WALK_PHOTO.width / WALK_PHOTO.height);
  return off > 0.01 ? `is ${info.width} by ${info.height}, not the shape it was sent in` : null;
}

export async function missingSince(since, stack, fetchFn = fetch) {
  try {
    const query = new URLSearchParams({
      select: "content,chat_message_attachments(bucket,storage_path)",
      created_at: `gte.${since}`,
    });
    const messages = await (await ask(fetchFn, stack, `/rest/v1/chat_messages?${query}`)).json();
    const missing = [];
    if (!messages.some(({ content }) => STAMP.test(content ?? ""))) missing.push(NO_MESSAGE);
    const photos = messages.flatMap((message) => message.chat_message_attachments);
    if (photos.length < PHOTOS) missing.push(shortOf(photos.length));
    for (const { bucket, storage_path } of photos) {
      const file = await ask(fetchFn, stack, `/storage/v1/object/${bucket}/${storage_path}`);
      const fault = await photoFault(Buffer.from(await file.arrayBuffer()));
      if (fault) missing.push(`a photo on the server ${fault}`);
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
