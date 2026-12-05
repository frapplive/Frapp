import { describe, expect, it } from "vitest";
import {
  findPhotoBursts,
  PHOTO_BURST_MIN,
  type PhotoBurstMessage,
} from "./photo-burst";

const ME = "me";
const START = Date.parse("2026-12-05T18:00:00Z");
const MINUTE = 60_000;

const photos = (count: number) =>
  Array.from({ length: count }, () => ({
    width: 800,
    height: 600,
    thumbhash: null,
  }));

/** A message `minutes` after the start, carrying `count` photos. */
function sent(
  id: string,
  minutes: number,
  count: number,
  over: Partial<PhotoBurstMessage> = {},
): PhotoBurstMessage {
  return {
    id,
    sender_id: ME,
    created_at: new Date(START + minutes * MINUTE).toISOString(),
    is_deleted: false,
    attachment_photos: count > 0 ? photos(count) : undefined,
    _status: "confirmed",
    ...over,
  };
}

describe("findPhotoBursts (#6462)", () => {
  it("finds four photos in one message", () => {
    expect(findPhotoBursts([sent("a", 0, PHOTO_BURST_MIN)], ME)).toEqual([
      {
        key: "a",
        messageIds: ["a"],
        anchorId: "a",
        photoCount: 4,
        lastAt: START,
      },
    ]);
  });

  it("joins two messages of two sent inside the window, and sits under the last", () => {
    const [burst] = findPhotoBursts([sent("a", 0, 2), sent("b", 4, 2)], ME);
    expect(burst).toMatchObject({
      key: "a",
      messageIds: ["a", "b"],
      anchorId: "b",
      photoCount: 4,
      lastAt: START + 4 * MINUTE,
    });
  });

  it("finds nothing when the two are either side of the window", () => {
    expect(findPhotoBursts([sent("a", 0, 2), sent("b", 5, 2)], ME)).toEqual([]);
  });

  it("finds nothing when someone else's message is between them", () => {
    expect(
      findPhotoBursts(
        [
          sent("a", 0, 2),
          sent("x", 1, 0, { sender_id: "them" }),
          sent("b", 2, 2),
        ],
        ME,
      ),
    ).toEqual([]);
  });

  it("never counts someone else's photos, or anything for nobody", () => {
    const theirs = [sent("a", 0, 6, { sender_id: "them" })];
    expect(findPhotoBursts(theirs, ME)).toEqual([]);
    expect(findPhotoBursts([sent("a", 0, 6)], null)).toEqual([]);
  });

  it("counts photos, not files: three photos and a file is no burst", () => {
    // The file is in `attachment_count` only; `attachment_photos` holds three.
    expect(findPhotoBursts([sent("a", 0, 3)], ME)).toEqual([]);
  });

  it("drops a deleted message without breaking the run around it", () => {
    const rows = [
      sent("a", 0, 2),
      sent("gone", 1, 4, { is_deleted: true }),
      sent("x", 1, 0, { sender_id: "them", is_deleted: true }),
      sent("b", 2, 2),
    ];
    expect(findPhotoBursts(rows, ME)).toMatchObject([
      { key: "a", messageIds: ["a", "b"], photoCount: 4 },
    ]);
    expect(findPhotoBursts(rows.slice(0, 3), ME)).toEqual([]);
  });

  it("leaves a thread's replies out: they aren't in the conversation", () => {
    const reply = { thread_root_id: "root" };
    expect(
      findPhotoBursts(
        [
          sent("a", 0, 2),
          sent("x", 1, 0, { sender_id: "them", ...reply }),
          sent("mine", 1, 4, reply),
          sent("b", 2, 2),
        ],
        ME,
      ),
    ).toMatchObject([{ messageIds: ["a", "b"], photoCount: 4 }]);
  });

  it("counts a message only once it is sent", () => {
    const pending = sent("b", 1, 2, { _status: "pending" });
    expect(findPhotoBursts([sent("a", 0, 2), pending], ME)).toEqual([]);
    expect(
      findPhotoBursts(
        [sent("a", 0, 2), { ...pending, _status: "confirmed" }],
        ME,
      ),
    ).toHaveLength(1);
  });

  it("finds nothing in messages the server never stamped photos on", () => {
    expect(
      findPhotoBursts(
        [sent("a", 0, 0), sent("b", 1, 0, { attachment_photos: undefined })],
        ME,
      ),
    ).toEqual([]);
  });

  it("keeps its key as it grows, and lets your own words ride inside it", () => {
    const first = [sent("words", 0, 0), sent("a", 1, 4)];
    const grown = [...first, sent("more words", 3, 0), sent("b", 6, 3)];
    expect(findPhotoBursts(first, ME)[0]).toMatchObject({ key: "a" });
    expect(findPhotoBursts(grown, ME)).toMatchObject([
      { key: "a", messageIds: ["a", "b"], anchorId: "b", photoCount: 7 },
    ]);
  });

  it("finds each burst of a conversation, oldest first", () => {
    const rows = [sent("a", 0, 4), sent("b", 30, 5)];
    expect(findPhotoBursts(rows, ME).map((burst) => burst.key)).toEqual([
      "a",
      "b",
    ]);
  });

  it("ends a run at a message whose time can't be read", () => {
    expect(
      findPhotoBursts(
        [sent("a", 0, 2), sent("b", 1, 2, { created_at: "not a time" })],
        ME,
      ),
    ).toEqual([]);
  });
});
