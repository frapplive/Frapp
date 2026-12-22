// What the emulator walk asks of the server (#8707): a message or photo that
// never arrived, or arrived broken, is named, and a server that can't be asked is no pass.
//
// Not under `scripts/ci/__tests__/`, because that suite runs with no `npm ci`
// and these make and decode photos with sharp. `npm run check:brand-assets`
// runs this file, in the `lint-and-typecheck` job.
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { missingSince, NO_MESSAGE, shortOf } from "../../ci/walk-arrived.mjs";
import { WALK_GREYS, writeWalkPhoto } from "../../ci/walk-photo.mjs";

describe("what the server got (#8707)", () => {
  const since = "2026-12-22T16:00:00Z";
  const stack = { url: "http://stack", key: "service" };
  const said = { content: "Emulator proof 1797957096000", chat_message_attachments: [] };
  const claims = [1, 2].map((n) => ({ bucket: "chat", storage_path: `chapters/a/chat/${n}.jpg` }));
  const sent = { content: "", chat_message_attachments: claims };
  let photos;
  before(async () => {
    const dir = mkdtempSync(join(tmpdir(), "walk-photo-"));
    photos = await Promise.all(
      WALK_GREYS.map(async (grey) => {
        const out = join(dir, `${grey}.jpg`);
        await writeWalkPhoto(out, grey);
        // As the app sends it: re-encoded, its longest side brought down to 2560.
        return sharp(out).resize({ width: 2560 }).jpeg({ quality: 80 }).toBuffer();
      }),
    );
  });
  /** A stack holding `messages`, which hands out `file` for the first photo and the real one for the second. */
  const holding = (messages, file) => async (url, { headers }) => {
    assert.equal(headers.Authorization, "Bearer service");
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/rest/v1/chat_messages") {
      assert.equal(searchParams.get("created_at"), `gte.${since}`);
      return Response.json(messages);
    }
    if (pathname.endsWith("/2.jpg")) return new Response(photos[1]);
    assert.equal(pathname, "/storage/v1/object/chat/chapters/a/chat/1.jpg");
    return file ? new Response(file) : new Response("", { status: 404 });
  };
  const missing = (messages, file) => missingSince(since, stack, holding(messages, file));

  it("finds nothing missing when the message is there and both photos open", async () => {
    assert.deepEqual(await missing([said, sent], photos[0]), []);
  });

  it("names the message or the photos that never came", async () => {
    assert.deepEqual(await missing([], null), [NO_MESSAGE, shortOf(0)]);
    assert.deepEqual(await missing([said, { content: "", chat_message_attachments: [claims[1]] }], null), [shortOf(1)]);
    assert.deepEqual(await missing([sent, { content: "a member's own words", chat_message_attachments: [] }], photos[0]), [NO_MESSAGE]);
  });

  it("doesn't take a row for the file: a lost, cut or different one is missing", async () => {
    const answer = async (file) => (await missing([said, sent], file)).join();
    assert.match(await answer(null), /^couldn't read what the server got: .* HTTP 404$/);
    assert.match(await answer(photos[0].subarray(0, photos[0].length / 2)), /bytes that don't open as a picture/);
    assert.match(await answer(await sharp(photos[0]).resize(500, 500).jpeg().toBuffer()), /is 500 by 500, not the shape it was sent in/);
    assert.match(await answer(await sharp(photos[0]).linear(0, 0).jpeg().toBuffer()), /is a grey of 0, which neither photo was/);
    assert.equal(await answer(photos[1]), "the server has the same photo twice");
  });

  it("never passes a server it couldn't ask", async () => {
    const down = async () => {
      throw new Error("connection refused");
    };
    assert.deepEqual(await missingSince(since, stack, down), ["couldn't read what the server got: connection refused"]);
    const refusing = async () => new Response("", { status: 503 });
    assert.deepEqual(await missingSince(since, stack, refusing), ["couldn't read what the server got: reading its messages failed: HTTP 503"]);
  });
});
