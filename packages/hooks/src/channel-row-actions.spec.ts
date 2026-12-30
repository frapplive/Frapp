import { describe, expect, it } from "vitest";
import {
  channelRowActions,
  type ChannelRowActionInput,
} from "./channel-row-actions";

const WEB = { copyLink: true, edit: true };
const MOBILE = { copyLink: false, edit: true, arrange: true };

function input(
  over: Partial<ChannelRowActionInput> = {},
): ChannelRowActionInput {
  return {
    channel: { type: "PUBLIC", name: "general" },
    unread: false,
    pinned: false,
    permissions: [],
    surface: WEB,
    ...over,
  };
}

describe("channelRowActions", () => {
  it("gives a member their own actions and nothing an officer does", () => {
    expect(channelRowActions(input())).toEqual({
      member: ["toggle-pin", "notifications", "copy-link"],
      officer: [],
    });
  });

  it("offers Mark as read only on an unread row", () => {
    expect(channelRowActions(input({ unread: true })).member[0]).toBe(
      "mark-read",
    );
  });

  it("offers no pin when the surface has no arrangement, or the DM is hidden", () => {
    expect(channelRowActions(input({ pinned: null })).member).not.toContain(
      "toggle-pin",
    );
    const hidden = input({
      channel: { type: "DM", name: "dm-a-b", hidden: true },
    });
    expect(channelRowActions(hidden).member).not.toContain("toggle-pin");
    expect(channelRowActions(hidden).member).not.toContain("hide");
  });

  it("offers Hide on a 1:1 DM only", () => {
    expect(
      channelRowActions(input({ channel: { type: "DM", name: "dm-a-b" } }))
        .member,
    ).toContain("hide");
    expect(
      channelRowActions(input({ channel: { type: "GROUP_DM", name: "g" } }))
        .member,
    ).not.toContain("hide");
  });

  it("scopes Edit and Delete to channels:manage, and the wildcard", () => {
    for (const permissions of [["channels:manage"], ["*"]]) {
      expect(channelRowActions(input({ permissions })).officer).toEqual([
        "edit",
        "delete",
      ]);
    }
    expect(
      channelRowActions(input({ permissions: ["chat:post"] })).officer,
    ).toEqual([]);
    // Unknown permissions fail closed.
    expect(
      channelRowActions(input({ permissions: undefined })).officer,
    ).toEqual([]);
  });

  it("never offers Edit or Delete on a DM or the audit channel", () => {
    const permissions = ["*"];
    for (const channel of [
      { type: "DM", name: "dm-a-b" },
      { type: "GROUP_DM", name: "g" },
      { type: "PRIVATE", name: "chapter-audit" },
    ]) {
      expect(
        channelRowActions(input({ channel, permissions })).officer,
      ).toEqual([]);
    }
  });

  it("leaves out what the surface can't do", () => {
    expect(
      channelRowActions(
        input({
          surface: { copyLink: false, edit: false },
          permissions: ["*"],
        }),
      ),
    ).toEqual({ member: ["toggle-pin", "notifications"], officer: ["delete"] });
  });

  it("gives the phone Edit, Arrange and Delete, with Delete last (#3838)", () => {
    expect(
      channelRowActions(input({ surface: MOBILE, permissions: ["*"] })),
    ).toEqual({
      member: ["toggle-pin", "notifications"],
      officer: ["edit", "arrange", "delete"],
    });
  });

  describe("the new look's sidebar (#7833)", () => {
    const NEW_LOOK = {
      copyLink: true,
      edit: true,
      details: true,
      newChannel: true,
    };

    it("gives a member Channel details and no officer rows", () => {
      expect(channelRowActions(input({ surface: NEW_LOOK }))).toEqual({
        member: ["toggle-pin", "notifications", "details", "copy-link"],
        officer: [],
      });
    });

    it("gives an officer Edit channel in its place, then New channel here", () => {
      expect(
        channelRowActions(input({ surface: NEW_LOOK, permissions: ["*"] })),
      ).toEqual({
        member: ["toggle-pin", "notifications", "copy-link"],
        officer: ["edit", "new-channel", "delete"],
      });
    });

    it("offers New channel here only to who may also make one, as the + is", () => {
      expect(
        channelRowActions(
          input({ surface: NEW_LOOK, permissions: ["channels:manage"] }),
        ).officer,
      ).toEqual(["edit", "delete"]);
    });

    it("keeps Channel details for an officer on the audit log, which they can't edit here", () => {
      expect(
        channelRowActions(
          input({
            surface: NEW_LOOK,
            permissions: ["*"],
            channel: { type: "PUBLIC", name: "chapter-audit" },
          }),
        ),
      ).toEqual({
        member: ["toggle-pin", "notifications", "details", "copy-link"],
        officer: [],
      });
    });
  });

  it("offers only a member's own rows between chapters, whoever they are", () => {
    for (const type of ["COUNCIL_JOB", "COUNCIL_ANNOUNCEMENTS"]) {
      expect(
        channelRowActions(
          input({
            channel: { type, name: "Presidents" },
            permissions: ["*"],
            unread: true,
            surface: { ...MOBILE, copyLink: true, people: true },
          }),
        ),
      ).toEqual({
        member: ["mark-read", "notifications", "people", "copy-link"],
        officer: [],
      });
    }
  });

  it("offers a group between chapters its people and Leave, and Name once somebody answered", () => {
    const offered = (over: { texts_left?: number | null; closed?: string }) =>
      channelRowActions(
        input({
          channel: {
            type: "SHARED_GROUP",
            name: "",
            texts_left: null,
            ...over,
          },
          permissions: ["*"],
          unread: true,
          pinned: false,
          surface: {
            ...MOBILE,
            copyLink: true,
            people: true,
            group: true,
            report: true,
          },
        }),
      );
    const rest = ["notifications", "people", "copy-link", "leave"];
    expect(offered({})).toEqual({
      member: ["mark-read", "notifications", "name", ...rest.slice(1)],
      officer: [],
    });
    for (const over of [
      { texts_left: 3 },
      { texts_left: 0 },
      { closed: "gone" },
    ]) {
      expect(offered(over).member).toEqual(["mark-read", ...rest]);
    }
  });

  it("offers a conversation with someone at another chapter only what is the member's own, then Report", () => {
    const offered = (over: { hidden?: boolean; can_report?: boolean } = {}) =>
      channelRowActions(
        input({
          channel: {
            type: "SHARED_DM",
            name: "Kai Reyes",
            can_report: true,
            ...over,
          },
          permissions: ["*"],
          pinned: false,
          unread: true,
          surface: {
            ...MOBILE,
            copyLink: true,
            people: true,
            pinnedMessages: true,
            photoAlbum: true,
            report: true,
          },
        }),
      );
    expect(offered()).toEqual({
      member: ["mark-read", "notifications", "copy-link", "hide", "report"],
      officer: [],
    });
    expect(offered({ hidden: true }).member).not.toContain("hide");
    // Nothing of theirs to report until they have written.
    expect(offered({ can_report: false }).member).not.toContain("report");
  });

  describe("a channel's photo album", () => {
    const surface = { ...WEB, photoAlbum: true };
    const offered = (
      photo_album_id: string | null | undefined,
      over: Partial<ChannelRowActionInput> = {},
      type = "PUBLIC",
      name = "general",
    ) =>
      channelRowActions(
        input({ surface, ...over, channel: { type, name, photo_album_id } }),
      ).member.includes("photo-album");

    it("opens for everyone who reads the channel, an open one or a locked one", () => {
      for (const type of ["PUBLIC", "PRIVATE", "ROLE_GATED"])
        expect(offered("album-1", {}, type)).toBe(true);
      // Who the member is doesn't matter, known or not.
      expect(offered("album-1", { permissions: undefined })).toBe(true);
    });

    it("is made only by who may turn it on", () => {
      for (const type of ["PUBLIC", "PRIVATE", "ROLE_GATED"]) {
        expect(offered(null, {}, type)).toBe(false);
        expect(offered(null, { permissions: ["channels:create"] }, type)).toBe(
          false,
        );
        expect(offered(null, { permissions: ["channels:manage"] }, type)).toBe(
          true,
        );
      }
      expect(offered(null, { permissions: undefined })).toBe(false);
    });

    it("is left out while whether there is one isn't known", () => {
      expect(offered(undefined, { permissions: ["*"] })).toBe(false);
    });

    it("is left out of a DM, a group DM and the audit log, which keep none", () => {
      const permissions = ["*"];
      for (const [type, name] of [
        ["DM", "dm-a-b"],
        ["GROUP_DM", "g"],
        ["PRIVATE", "chapter-audit"],
      ]) {
        expect(offered(null, { permissions }, type, name)).toBe(false);
        expect(offered("album-1", { permissions }, type, name)).toBe(false);
      }
    });

    it("is left out where the surface has no album to open", () => {
      const without = { surface: WEB, permissions: ["*"] };
      expect(offered("album-1", without)).toBe(false);
      expect(offered(null, without)).toBe(false);
    });
  });
});
