import { describe, expect, it } from "vitest";
import {
  memberDetails,
  memberMarks,
  memberMenuActions,
  type MemberMenuIcon,
} from "./member-page";
import { DEFAULT_POINT_WORDS } from "@repo/validation";

const ICONS: Record<MemberMenuIcon, string> = {
  edit: "edit",
  role: "role",
  adjust: "adjust",
  restore: "restore",
  message: "message",
  copy: "copy",
  remove: "remove",
  timeOut: "timeOut",
  mute: "mute",
  block: "block",
};

const dir = (giveRole: boolean) => ({
  can: { invite: false, giveRole, order: false, seesPhoneReach: false },
  chapterName: "Alpha Beta",
  pointWords: DEFAULT_POINT_WORDS,
});

const moderation = {
  self: false,
  timeoutRunning: false,
  mutes: [],
  blocked: false,
  name: "Sam",
  onUnmute: () => {},
};

const labels = (entries: ReturnType<typeof memberMenuActions<string>>) =>
  entries.map((entry) => (entry === "separator" ? "—" : entry.label));

describe("memberMenuActions (#7898 row 6)", () => {
  it("puts an exec's actions in Paul's order, Block and Remove last", () => {
    expect(
      labels(
        memberMenuActions({
          profile: {
            viewer_can_edit_profile: true,
            viewer_can_remove: true,
            viewer_can_timeout: true,
            viewer_can_mute: true,
          },
          dir: dir(true),
          givable: [{}],
          ask: () => {},
          icons: ICONS,
          moderation,
          canAdjust: true,
          canRestore: true,
        }),
      ),
    ).toEqual([
      "Roles",
      "Adjust points",
      "Restore extension requests",
      "Edit name and year",
      "Time out",
      "Mute in all channels",
      "—",
      "Block Sam",
      "Remove from Alpha Beta",
    ]);
  });

  it("gives a committee chair only what they hold", () => {
    expect(
      labels(
        memberMenuActions({
          profile: {
            viewer_can_edit_profile: false,
            viewer_can_remove: false,
            viewer_can_timeout: false,
            viewer_can_mute: false,
          },
          dir: dir(true),
          givable: [{}],
          ask: () => {},
          icons: ICONS,
          moderation,
          plain: { message: () => {} },
        }),
      ),
    ).toEqual(["Roles", "—", "Block Sam"]);
  });

  it("gives a member Message and Copy before Block, never a lone Block", () => {
    expect(
      labels(
        memberMenuActions({
          profile: undefined,
          dir: dir(false),
          givable: [],
          ask: () => {},
          icons: ICONS,
          moderation,
          plain: {
            message: () => {},
            copy: { label: "Copy number", onSelect: () => {} },
          },
        }),
      ),
    ).toEqual(["Message", "Copy number", "—", "Block Sam"]);
  });

  it("asks for the right thing", () => {
    const asked: string[] = [];
    const entries = memberMenuActions({
      profile: undefined,
      dir: dir(true),
      givable: [{}],
      ask: (what) => asked.push(what),
      icons: ICONS,
      moderation: { ...moderation, self: true },
      canAdjust: true,
    });
    for (const entry of entries) if (entry !== "separator") entry.onSelect();
    expect(asked).toEqual(["role", "adjust"]);
  });
});

describe("memberMarks (#7898 row 14)", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  it("draws a timeout, each mute, a block on extensions and the phone's reach as symbols", () => {
    const marks = memberMarks({
      timeoutUntil: "2026-12-14T15:00:00Z",
      timeoutReason: " Spam ",
      mutes: [
        { channelId: "c1", channelName: "general", reason: "Off topic" },
      ] as Parameters<typeof memberMarks>[0]["mutes"],
      blockedFromExtensions: true,
      reach: { state: "off" },
      now,
    });
    expect(marks.map((mark) => [mark.key, mark.status])).toEqual([
      ["timeout", "waiting"],
      ["mute:c1", "absent"],
      ["extensions", "waiting"],
      ["reach", "absent"],
    ]);
    expect(marks[0]!.word).toMatch(/^Timed out until /);
    expect(marks[0]!.detail).toBe("Spam");
    expect(marks[1]!.word).toBe("Muted in #general");
    expect(marks[1]!.detail).toBe("Off topic");
    expect(marks[3]!.word).toBe("Phone app: Notifications off");
  });

  it("is empty for a member with nothing running", () => {
    expect(
      memberMarks({
        timeoutUntil: "2026-12-13T15:00:00Z",
        timeoutReason: null,
        mutes: [],
        blockedFromExtensions: false,
        reach: null,
        now,
      }),
    ).toEqual([]);
  });
});

describe("memberDetails (#7898 row 3)", () => {
  it("keeps the answers given, in the words today's profile shows", () => {
    expect(
      memberDetails([
        {
          field_id: "f1",
          key: "shirt",
          label: "Shirt size",
          type: "text",
          visibility: "chapter",
          value: "L",
        },
        {
          field_id: "f2",
          key: "allergies",
          label: "Allergies",
          type: "text",
          visibility: "exec",
          value: "  ",
        },
      ]),
    ).toEqual([{ id: "f1", label: "Shirt size", value: "L" }]);
    expect(memberDetails(undefined)).toEqual([]);
  });
});
