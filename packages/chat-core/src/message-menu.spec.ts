import { describe, expect, it } from "vitest";
import { MESSAGE_MENU_WORDS, PHOTOS_COPY } from "@repo/validation";
import type { BlockState } from "./blocks";
import { CLOSE_FIND_TIME_CONFIRM_TITLE } from "./find-times";
import { CLOSE_FORM_LABEL } from "./forms";
import {
  closableCardKind,
  closeCardQuestion,
  mayWriteAs,
  MESSAGE_MENU_ROW_LABELS,
  messageMenuInputFor,
  messageMenuRows,
  savePhotosLabel,
  type MessageMenuContext,
  type MessageMenuRowsInput,
} from "./message-menu";
import { CLOSE_POLL_LABEL } from "./polls";
import { CLOSE_SIGNUP_LABEL } from "./signups";
import { normalizeRow, type ChatMessage, type RawChatMessage } from "./types";

const NONE: MessageMenuRowsInput = {
  own: false,
  actions: {
    canEdit: false,
    canReply: false,
    canReport: false,
    canDelete: false,
  },
  canCopyText: false,
  canPin: false,
  pinned: false,
  canMarkUnread: false,
  canCopyLink: false,
  canThread: false,
  canRemind: false,
  canClosePoll: false,
  canForward: false,
  forwardIn: "rare",
};

const everything = (own: boolean): MessageMenuRowsInput => ({
  own,
  actions: { canEdit: true, canReply: true, canReport: !own, canDelete: true },
  canCopyText: true,
  canPin: true,
  pinned: false,
  canMarkUnread: !own,
  canCopyLink: true,
  canThread: true,
  canRemind: true,
  canClosePoll: true,
  canForward: true,
  forwardIn: "rare",
});

describe("messageMenuRows", () => {
  it("orders someone else's message for a moderator", () => {
    expect(messageMenuRows(everything(false))).toEqual({
      main: ["reply", "replyInThread", "copyText"],
      rare: [
        "closePoll",
        "pin",
        "remindMe",
        "markUnread",
        "forward",
        "copyLink",
      ],
      last: ["report", "delete"],
    });
  });

  it("offers Add to agenda after Remind me, where the channel has a next meeting (#7689)", () => {
    const rows = messageMenuRows({
      ...everything(false),
      canAddToAgenda: true,
    });
    expect(rows.rare).toEqual([
      "closePoll",
      "pin",
      "remindMe",
      "addToAgenda",
      "markUnread",
      "forward",
      "copyLink",
    ]);
    expect(MESSAGE_MENU_ROW_LABELS.addToAgenda).toBe(
      MESSAGE_MENU_WORDS.addToAgenda,
    );
  });

  it("puts Edit in Reply's place and Delete in Report's on your own", () => {
    expect(messageMenuRows(everything(true))).toEqual({
      main: ["edit", "replyInThread", "copyText"],
      rare: ["closePoll", "pin", "remindMe", "forward", "copyLink"],
      last: ["delete"],
    });
  });

  it("puts Forward right after Reply in thread on the phone, on your own too (#7028)", () => {
    expect(
      messageMenuRows({ ...everything(false), forwardIn: "main" }),
    ).toEqual({
      main: ["reply", "replyInThread", "forward", "copyText"],
      rare: ["closePoll", "pin", "remindMe", "markUnread", "copyLink"],
      last: ["report", "delete"],
    });
    expect(
      messageMenuRows({ ...everything(true), forwardIn: "main" }).main,
    ).toEqual(["edit", "replyInThread", "forward", "copyText"]);
  });

  it("keeps Forward's place where no thread is offered, and lists it once", () => {
    const rows = messageMenuRows({
      ...everything(false),
      canThread: false,
      forwardIn: "main",
    });
    expect(rows.main).toEqual(["reply", "forward", "copyText"]);
    expect(rows.rare).not.toContain("forward");
  });

  it("offers no Forward on a message that can't be passed on, wherever it sits", () => {
    for (const forwardIn of ["main", "rare"] as const) {
      const rows = messageMenuRows({
        ...everything(false),
        canForward: false,
        forwardIn,
      });
      expect([...rows.main, ...rows.rare]).not.toContain("forward");
    }
  });

  it("reads Pinned back as its undo", () => {
    const rows = messageMenuRows({ ...NONE, canPin: true, pinned: true });
    expect(rows.rare).toEqual(["unpin"]);
  });

  it("offers nothing where nothing is allowed", () => {
    expect(messageMenuRows(NONE)).toEqual({ main: [], rare: [], last: [] });
  });

  it("words every row from the shared words", () => {
    expect(MESSAGE_MENU_ROW_LABELS.closePoll).toBe(CLOSE_POLL_LABEL);
    expect(MESSAGE_MENU_ROW_LABELS.replyInThread).toBe(
      MESSAGE_MENU_WORDS.replyInThread,
    );
  });

  it("puts a photo message's Save or Download right after Copy text (#7567)", () => {
    expect(
      messageMenuRows({ ...everything(false), canSavePhotos: true }).main,
    ).toEqual(["reply", "replyInThread", "copyText", "savePhotos"]);
    expect(messageMenuRows({ ...NONE, canSavePhotos: true }).main).toEqual([
      "savePhotos",
    ]);
    expect(messageMenuRows(everything(false)).main).not.toContain("savePhotos");
  });

  it("puts Copy Image between Copy text and the photo row (#8634)", () => {
    expect(
      messageMenuRows({
        ...everything(false),
        canCopyImage: true,
        canSavePhotos: true,
      }).main,
    ).toEqual([
      "reply",
      "replyInThread",
      "copyText",
      "copyImage",
      "savePhotos",
    ]);
    expect(messageMenuRows(everything(false)).main).not.toContain("copyImage");
    expect(MESSAGE_MENU_ROW_LABELS.copyImage).toBe(PHOTOS_COPY.copyImage);
    expect(PHOTOS_COPY.copyImage).toBe("Copy Image");
  });

  it("words the photo row for each app (#7567)", () => {
    expect(savePhotosLabel({ app: "web" }, 1)).toBe("Download photo");
    expect(savePhotosLabel({ app: "web" }, 3)).toBe("Download 3 photos");
    expect(savePhotosLabel({ app: "phone", place: "Photos" }, 1)).toBe(
      "Save to Photos",
    );
    expect(savePhotosLabel({ app: "phone", place: "your gallery" }, 2)).toBe(
      "Save 2 photos to your gallery",
    );
  });
});

describe("today's rows the new look keeps (#7590)", () => {
  it("places Flag, Mention, the GIF star, Remove preview and the moderation rows", () => {
    expect(
      messageMenuRows({
        ...everything(false),
        canFlag: true,
        canMention: true,
        gifFavorite: "add",
        canRemovePreview: false,
        canTimeOut: true,
        canMute: true,
        canBlock: true,
      }),
    ).toEqual({
      main: ["reply", "replyInThread", "copyText"],
      rare: [
        "closePoll",
        "flag",
        "mention",
        "pin",
        "remindMe",
        "markUnread",
        "favoriteGif",
        "forward",
        "copyLink",
      ],
      last: ["report", "timeOut", "mute", "block", "delete"],
    });
  });

  it("offers Remove preview and Remove GIF from favorites on your own", () => {
    const rows = messageMenuRows({
      ...everything(true),
      gifFavorite: "remove",
      canRemovePreview: true,
    });
    expect(rows.rare.slice(-4)).toEqual([
      "unfavoriteGif",
      "forward",
      "copyLink",
      "removePreview",
    ]);
  });

  it("draws none of them where nothing allows it", () => {
    const rows = messageMenuRows(NONE);
    expect([...rows.main, ...rows.rare, ...rows.last]).toEqual([]);
  });

  it("words each row once for both apps", () => {
    expect(MESSAGE_MENU_ROW_LABELS.flag).toBe(MESSAGE_MENU_WORDS.flag);
    expect(MESSAGE_MENU_ROW_LABELS.block).toBe("Block this member");
    expect(MESSAGE_MENU_ROW_LABELS.timeOut).toBe("Time out");
  });
});

describe("a message between chapters", () => {
  it("offers no row for what a chapter keeps to its own channels", () => {
    const { main, rare, last } = messageMenuRows({
      ...everything(false),
      canFlag: true,
      canMention: true,
      canAddToAgenda: true,
      canRemovePreview: true,
      canTimeOut: true,
      canMute: true,
      canBlock: true,
      between: true,
    });
    expect(main).toEqual(["reply", "replyInThread", "copyText"]);
    expect(rare).toEqual(["closePoll", "mention", "markUnread", "copyLink"]);
    expect(last).toEqual(["report", "block", "delete"]);
  });
});

describe("mayWriteAs", () => {
  const post = { canPost: true, canReply: false };
  const answer = { canPost: false, canReply: true };

  it("reads a thread's reply as a reply, and its first message as a post", () => {
    expect(mayWriteAs("r1", "root", answer)).toBe(true);
    expect(mayWriteAs("r1", "root", post)).toBe(false);
    expect(mayWriteAs("root", "root", post)).toBe(true);
    expect(mayWriteAs("root", "root", answer)).toBe(false);
  });

  it("reads every message outside a thread as a post", () => {
    expect(mayWriteAs("m1", null, post)).toBe(true);
    expect(mayWriteAs("m1", null, answer)).toBe(false);
  });
});

describe("messageMenuInputFor", () => {
  const VIEWER = "11111111-1111-4111-8111-111111111111";
  const AUTHOR = "22222222-2222-4222-8222-222222222222";
  const FORWARDER = "33333333-3333-4333-8333-333333333333";
  const blocks = (ids: string[] = []): BlockState => ({
    status: "ready",
    ids: new Set(ids),
    unblocked: new Set(),
    cleared: new Set(),
  });
  // Built as the cache builds a row: the server's shape through
  // `normalizeRow`, so `_status` and the block verdict are the real ones.
  const raw = (overrides: Partial<RawChatMessage> = {}): RawChatMessage => ({
    id: "m1",
    channel_id: "chan",
    sender_id: FORWARDER,
    content: "hello",
    kind: "text",
    created_at: "2026-11-13T18:00:00.000Z",
    sender_blocked: false,
    ...overrides,
  });
  const context = (
    over: Partial<MessageMenuContext> = {},
  ): MessageMenuContext => ({
    isMember: () => true,
    canReply: true,
    canPost: true,
    canManageChannel: false,
    blockState: blocks(),
    threads: true,
    forwardIn: "rare",
    ...over,
  });

  it("derives the shared rows for someone else's message", () => {
    const { actions, copyText, rows } = messageMenuInputFor(
      normalizeRow(raw()),
      VIEWER,
      context(),
    );
    expect(actions.canOpen).toBe(true);
    expect(copyText).toBe("hello");
    expect(rows).toMatchObject({
      own: false,
      canCopyText: true,
      canPin: false,
      pinned: false,
      canMarkUnread: true,
      canCopyLink: true,
      canThread: true,
      canRemind: true,
      canClosePoll: false,
      canForward: true,
      forwardIn: "rare",
    });
  });

  it("lets nobody forward out of a conversation between chapters", () => {
    const { actions, rows } = messageMenuInputFor(
      normalizeRow(raw()),
      VIEWER,
      context({ between: true, canManageChannel: true }),
    );
    expect(actions).toMatchObject({ canForward: false, canDelete: true });
    expect(messageMenuRows(rows).rare).not.toContain("pin");
  });

  it("offers Pin to a manager, and no Mark unread on the viewer's own", () => {
    const { rows } = messageMenuInputFor(
      normalizeRow(raw({ sender_id: VIEWER })),
      VIEWER,
      context({ canManageChannel: true, threads: false, forwardIn: "main" }),
    );
    expect(rows).toMatchObject({
      own: true,
      canPin: true,
      canMarkUnread: false,
      canThread: false,
      forwardIn: "main",
    });
  });

  it("gives a thread reply no Copy link, and an imported row no Mark unread", () => {
    expect(
      messageMenuInputFor(
        normalizeRow(raw({ thread_root_id: "root" })),
        VIEWER,
        context(),
      ).rows.canCopyLink,
    ).toBe(false);
    expect(
      messageMenuInputFor(
        normalizeRow(raw({ kind: "imported" })),
        VIEWER,
        context(),
      ).rows.canMarkUnread,
    ).toBe(false);
  });

  it("copies nothing of a forward the viewer's block list hides (#6997)", () => {
    // A realtime echo: the server hasn't masked it, the list hides its author.
    const forward = normalizeRow(
      raw({
        content: "",
        sender_blocked: undefined,
        forwarded_from: {
          message_id: "orig",
          channel_id: "source",
          sender_id: AUTHOR,
          author_name: "Member",
          content: "words the list hides",
          gif: null,
          attachment_count: 0,
          created_at: "2026-11-12T20:00:00.000Z",
        },
      }),
    );
    const hidden = messageMenuInputFor(
      forward,
      VIEWER,
      context({ blockState: blocks([AUTHOR]) }),
    );
    expect(hidden.copyText).toBeNull();
    expect(hidden.rows.canCopyText).toBe(false);
    expect(messageMenuInputFor(forward, VIEWER, context()).copyText).toBe(
      "words the list hides",
    );
  });

  it("offers nothing on a row the API hasn't confirmed", () => {
    const { actions } = messageMenuInputFor(
      { ...normalizeRow(raw()), _status: "pending" },
      VIEWER,
      context(),
    );
    expect(actions.canOpen).toBe(false);
  });
});

describe("closing a sign-up, a form or a Find a time early (#7590)", () => {
  it("puts Close in the poll's place among the rare rows, in today's words", () => {
    for (const [kind, id, label] of [
      ["signup", "closeSignup", CLOSE_SIGNUP_LABEL],
      ["form", "closeForm", CLOSE_FORM_LABEL],
      ["find_time", "closeFindTime", "Close Find a time"],
    ] as const) {
      const rows = messageMenuRows({
        ...everything(false),
        canClosePoll: false,
        closeCard: kind,
      });
      expect(rows.rare[0]).toBe(id);
      expect(MESSAGE_MENU_ROW_LABELS[id]).toBe(label);
    }
    expect(CLOSE_SIGNUP_LABEL).toBe("Close sign-ups");
    expect(CLOSE_FORM_LABEL).toBe("Close form");
    // The menu row names the card its question names.
    expect(CLOSE_FIND_TIME_CONFIRM_TITLE).toBe("Close Find a time?");
  });

  it("says when closing a Find a time makes its event", () => {
    const now = Date.parse("2026-12-20T00:00:00Z");
    const body = (on_end: "make" | "ask", answers: string[]) =>
      closeCardQuestion(
        {
          kind: "find_time",
          payload: {
            title: "Cabinet planning",
            duration_minutes: 60,
            on_end,
            options: [
              { id: "a", starts_at: "2026-12-30T00:00:00Z" },
              { id: "b", starts_at: "2026-12-31T00:00:00Z" },
            ],
          },
          actions: answers.map((option, i) => ({
            user_id: `u${i}`,
            action_type: "availability",
            payload: { answers: { [option]: "yes" } },
            created_at: "2026-12-19T00:00:00Z",
          })),
        } as unknown as ChatMessage,
        "find_time",
        now,
      ).body;
    const makes = "It makes the event now, and can't be reopened.";
    expect(body("make", ["a"])).toBe(makes);
    // Tied, unanswered or set to ask: closing makes nothing by itself.
    expect(body("make", ["a", "b"])).toBe("It can't be reopened.");
    expect(body("make", [])).toBe("It can't be reopened.");
    expect(body("ask", ["a"])).toBe("It can't be reopened.");
  });

  it("draws no Close row without a closable card", () => {
    const rows = messageMenuRows({ ...everything(false), closeCard: null });
    expect(rows.rare).not.toContain("closeSignup");
    expect(rows.rare).not.toContain("closeForm");
    expect(rows.rare).not.toContain("closeFindTime");
  });
});

describe("closableCardKind (#7590)", () => {
  const NOW = Date.parse("2026-12-01T12:00:00.000Z");
  const payloads = {
    signup: { title: "Rides", slots: [{ id: "s1", label: "Car 1" }] },
    form: {
      title: "Dues survey",
      questions: [{ id: "q1", type: "short_answer", title: "Name?" }],
    },
    find_time: {
      title: "Formal planning",
      duration_minutes: 60,
      options: [{ id: "a", starts_at: "2026-12-03T03:00:00.000Z" }],
    },
    poll: { question: "Pizza?", options: [{ id: "o1", label: "Yes" }] },
  } as const;
  const card = (
    kind: keyof typeof payloads,
    extra: Record<string, unknown> = {},
    row: Partial<ChatMessage> = {},
  ): ChatMessage =>
    ({
      id: `m-${kind}`,
      channel_id: "c1",
      sender_id: "poster",
      kind,
      _status: "confirmed",
      is_deleted: false,
      payload: { ...payloads[kind], ...extra },
      actions: [],
      ...row,
    }) as unknown as ChatMessage;

  it("offers its poster Close on each open card", () => {
    expect(closableCardKind(card("signup"), "poster", NOW, false)).toBe(
      "signup",
    );
    expect(closableCardKind(card("form"), "poster", NOW, false)).toBe("form");
    expect(closableCardKind(card("find_time"), "poster", NOW, false)).toBe(
      "find_time",
    );
  });

  it("offers it to a channels:manage holder on someone else's card, never to another member", () => {
    expect(closableCardKind(card("signup"), "officer", NOW, true)).toBe(
      "signup",
    );
    expect(closableCardKind(card("signup"), "member", NOW, false)).toBeNull();
    expect(closableCardKind(card("signup"), null, NOW, true)).toBeNull();
  });

  it("offers nothing on a closed, sending or deleted card, or a poll", () => {
    expect(
      closableCardKind(
        card("form", { closed_at: "2026-12-01T00:00:00.000Z" }),
        "poster",
        NOW,
        false,
      ),
    ).toBeNull();
    expect(
      closableCardKind(
        card("find_time", { closes_at: "2026-12-01T11:00:00.000Z" }),
        "poster",
        NOW,
        false,
      ),
    ).toBeNull();
    expect(
      closableCardKind(
        card("signup", {}, { _status: "pending" }),
        "poster",
        NOW,
        false,
      ),
    ).toBeNull();
    expect(
      closableCardKind(
        card("signup", {}, { is_deleted: true }),
        "poster",
        NOW,
        false,
      ),
    ).toBeNull();
    expect(closableCardKind(card("poll"), "poster", NOW, false)).toBeNull();
  });
});
