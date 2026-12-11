import { describe, expect, it } from "vitest";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import {
  MESSAGE_MENU_ROW_LABELS,
  messageMenuRows,
  savePhotosLabel,
  type MessageMenuRowsInput,
} from "./message-menu";
import { CLOSE_POLL_LABEL } from "./polls";

const NONE: MessageMenuRowsInput = {
  own: false,
  actions: {
    canEdit: false,
    canReply: false,
    canReport: false,
    canDelete: false,
  },
  canCopyText: false,
  saved: false,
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
  saved: false,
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
      main: ["reply", "replyInThread", "copyText", "save"],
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
      main: ["edit", "replyInThread", "copyText", "save"],
      rare: ["closePoll", "pin", "remindMe", "forward", "copyLink"],
      last: ["delete"],
    });
  });

  it("puts Forward right after Reply in thread on the phone, on your own too (#7028)", () => {
    expect(
      messageMenuRows({ ...everything(false), forwardIn: "main" }),
    ).toEqual({
      main: ["reply", "replyInThread", "forward", "copyText", "save"],
      rare: ["closePoll", "pin", "remindMe", "markUnread", "copyLink"],
      last: ["report", "delete"],
    });
    expect(
      messageMenuRows({ ...everything(true), forwardIn: "main" }).main,
    ).toEqual(["edit", "replyInThread", "forward", "copyText", "save"]);
  });

  it("keeps Forward's place where no thread is offered, and lists it once", () => {
    const rows = messageMenuRows({
      ...everything(false),
      canThread: false,
      forwardIn: "main",
    });
    expect(rows.main).toEqual(["reply", "forward", "copyText", "save"]);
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

  it("reads Saved and Pinned back as their undo", () => {
    const rows = messageMenuRows({
      ...NONE,
      saved: true,
      canPin: true,
      pinned: true,
    });
    expect(rows.main).toEqual(["unsave"]);
    expect(rows.rare).toEqual(["unpin"]);
  });

  it("offers only Save where nothing else is allowed", () => {
    expect(messageMenuRows(NONE)).toEqual({
      main: ["save"],
      rare: [],
      last: [],
    });
  });

  it("words every row from the shared words", () => {
    expect(MESSAGE_MENU_ROW_LABELS.unsave).toBe(MESSAGE_MENU_WORDS.saved);
    expect(MESSAGE_MENU_ROW_LABELS.closePoll).toBe(CLOSE_POLL_LABEL);
    expect(MESSAGE_MENU_ROW_LABELS.replyInThread).toBe(
      MESSAGE_MENU_WORDS.replyInThread,
    );
  });

  it("puts a photo message's Save or Download right after Copy text (#7567)", () => {
    expect(
      messageMenuRows({ ...everything(false), canSavePhotos: true }).main,
    ).toEqual(["reply", "replyInThread", "copyText", "savePhotos", "save"]);
    expect(messageMenuRows({ ...NONE, canSavePhotos: true }).main).toEqual([
      "savePhotos",
      "save",
    ]);
    expect(messageMenuRows(everything(false)).main).not.toContain("savePhotos");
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
      main: ["reply", "replyInThread", "copyText", "save"],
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
    expect([...rows.main, ...rows.rare, ...rows.last]).toEqual(["save"]);
  });

  it("words each row once for both apps", () => {
    expect(MESSAGE_MENU_ROW_LABELS.flag).toBe(MESSAGE_MENU_WORDS.flag);
    expect(MESSAGE_MENU_ROW_LABELS.block).toBe("Block this member");
    expect(MESSAGE_MENU_ROW_LABELS.timeOut).toBe("Time out");
  });
});
