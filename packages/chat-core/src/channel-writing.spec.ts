import { describe, expect, it } from "vitest";
import {
  ARCHIVED_CHANNEL_LINE,
  BETWEEN_WORDS,
  COMPOSER_WORDS,
} from "@repo/validation";
import { channelWriting } from "./channel-writing";
import type { ComposerHold } from "./composer-hold";

const HOLD: ComposerHold = {
  kind: "stop",
  title: BETWEEN_WORDS.stopped,
  detail: null,
  label: BETWEEN_WORDS.stopped,
  endsAt: null,
};
const OPEN = {
  canPost: true,
  canReact: true,
  held: null,
  closedLine: null,
  textOnly: false,
};
const HELD = { ...OPEN, canPost: false, canReact: false, held: HOLD };
const closed = (closedLine: string, canReact = false) => ({
  canPost: false,
  canReact,
  held: null,
  closedLine,
  textOnly: false,
});

const writing = (
  channel: Parameters<typeof channelWriting>[0]["channel"],
  {
    hold = null,
    isCouncil = false,
  }: Partial<{
    hold: ComposerHold | null;
    isCouncil: boolean;
  }> = {},
) => {
  const { thread, ...here } = channelWriting({ channel, hold, isCouncil });
  return { here, thread };
};

describe("writing in a chapter's own channel", () => {
  it.each([
    [{}],
    [{ can_post: true }],
    // A who-can-post list, for one of the people on it (#3722).
    [{ can_post: true, is_read_only: true }],
  ])("is open where the member may post: %o", (channel) => {
    expect(writing(channel)).toEqual({ here: OPEN, thread: OPEN });
  });

  it("takes a thread's replies where a who-can-post list leaves them out (#3785)", () => {
    const listed = { here: closed(COMPOSER_WORDS.readOnly), thread: OPEN };
    expect(writing({ can_post: false, is_read_only: true })).toEqual(listed);
    expect(writing({ is_read_only: true })).toEqual(listed);
  });

  it.each([
    [{ can_post: false }, COMPOSER_WORDS.readOnly],
    [{ can_post: true, is_audit_log: true }, "Only Frapp posts here."],
    [
      { can_post: false, archived_at: "2026-12-01T00:00:00Z" },
      ARCHIVED_CHANNEL_LINE,
    ],
  ])("is closed, its threads too: %o", (channel, line) => {
    expect(writing(channel)).toEqual({
      here: closed(line),
      thread: closed(line),
    });
  });

  it("holds the composer, but where the channel is closed anyway", () => {
    expect(writing({ can_post: true }, { hold: HOLD })).toEqual({
      here: HELD,
      thread: HELD,
    });
    expect(
      writing({ can_post: false, is_read_only: true }, { hold: HOLD }),
    ).toEqual({ here: closed(COMPOSER_WORDS.readOnly), thread: HELD });
  });
});

describe("writing between chapters", () => {
  const job = { type: "COUNCIL_JOB" };
  const announcements = { type: "COUNCIL_ANNOUNCEMENTS" };

  it.each([[true], [false]])(
    "is open in a job's channel, with a row that still says can_post: %s from a stop that ended",
    (can_post) => {
      expect(writing({ ...job, can_post })).toEqual({
        here: OPEN,
        thread: OPEN,
      });
    },
  );

  it("lets the chapters react to what the council announces, not post", () => {
    const here = closed(BETWEEN_WORDS.onlyCouncil, true);
    expect(writing({ ...announcements, can_post: false })).toEqual({
      here,
      thread: here,
    });
  });

  it("lets the council post its announcements, as soon as a stop ends", () => {
    expect(
      writing({ ...announcements, can_post: false }, { isCouncil: true }),
    ).toEqual({ here: OPEN, thread: OPEN });
    // Before the open space is known to be a council, the row says.
    expect(writing({ ...announcements, can_post: true }).here).toEqual(OPEN);
  });

  it("holds everyone Frapp stopped, and takes their reactions away", () => {
    const row = { can_post: false };
    const held = { here: HELD, thread: HELD };
    expect(writing({ ...job, ...row }, { hold: HOLD })).toEqual(held);
    expect(
      writing({ ...announcements, ...row }, { hold: HOLD, isCouncil: true }),
    ).toEqual(held);
    expect(writing({ ...announcements, ...row }, { hold: HOLD }).here).toEqual(
      closed(BETWEEN_WORDS.onlyCouncil),
    );
  });
});

describe.each([
  ["two people at two chapters", "SHARED_DM"],
  ["a group between chapters", "SHARED_GROUP"],
])("%s writing to each other", (_, type) => {
  const direct = { type, closed: null, texts_left: null };
  const waiting: ComposerHold = { ...HOLD, kind: "texts" };
  const both = (here: ReturnType<typeof writing>["here"]) => ({
    here,
    thread: here,
  });

  it("is open, whatever can_post says of a stop that ended", () => {
    for (const can_post of [true, false]) {
      expect(writing({ ...direct, can_post })).toEqual(both(OPEN));
    }
  });

  it("takes text alone until a reply, and holds once it is used up", () => {
    expect(writing({ ...direct, texts_left: 2 })).toEqual(
      both({ ...OPEN, textOnly: true }),
    );
    expect(writing({ ...direct, texts_left: 0 }, { hold: waiting })).toEqual(
      both({ ...HELD, held: waiting, textOnly: true }),
    );
  });

  it("closes once either of them can't read it, a stop said first", () => {
    const gone = { ...direct, closed: "gone" as const, can_post: false };
    expect(writing(gone)).toEqual(both(closed(BETWEEN_WORDS.closed)));
    expect(writing(gone, { hold: HOLD })).toEqual(both(HELD));
  });
});
