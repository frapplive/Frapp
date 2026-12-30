import { describe, expect, it } from "vitest";
import type { OutsidePerson } from "@repo/chat-core/first-message";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import {
  dmChannelIdOf,
  NEW_GROUP_NOT_MEMBERS,
  newGroupFailedBody,
  memberTitle,
  messageableMembers,
  normalizeDmSearchText,
  searchNewMessage,
  type DmSearchConversation,
} from "./dm-search";
import {
  directFixture,
  outsidePersonFixture,
  sharedGroupFixture,
} from "./shared-conversation-fixtures";
import { othersIn } from "./shared-conversations";
import type { SharedGroup } from "./shared-conversations-cache";

const VIEWER = "viewer";
const names = {
  [VIEWER]: "Shawn Klein",
  paul: "Paul Carlson",
  pauline: "Pauline Park",
  winston: "Winston Lee",
  evan: "Evan Ruiz",
  jose: "José Alvarez",
  blocked: "Paula Blocked",
  hidden: "Paulo Hidden",
};
const roster = Object.entries(names).map(([user_id, display_name]) => ({
  user_id,
  display_name,
}));

type Row = DmSearchConversation & { title: string };
const dm = (id: string, other: string): Row => ({
  id,
  type: "DM",
  member_ids: [VIEWER, other],
  title: names[other as keyof typeof names],
});

describe("normalizeDmSearchText", () => {
  it("lowercases, strips accents and collapses spaces", () => {
    expect(normalizeDmSearchText("  José   ÁLVAREZ ")).toBe("jose alvarez");
  });
});

describe("dmChannelIdOf", () => {
  it("reads the channel id from the DM response", () => {
    expect(dmChannelIdOf({ id: "c1", type: "DM" })).toBe("c1");
  });

  // Every case a caller must report as a failure rather than open a thread
  // with no id (moved from the phone's start-dm spec with the reader).
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a bare string", "c1"],
    ["a body with no id", { type: "DM" }],
    ["an empty id", { id: "" }],
    ["a non-string id", { id: 42 }],
  ])("returns null for %s", (_, body) => {
    expect(dmChannelIdOf(body)).toBeNull();
  });
});

describe("New message (#6190)", () => {
  const roster = [
    { user_id: VIEWER, display_name: "Shawn Klein" },
    { user_id: "paul", display_name: "Paul Carlson" },
    { user_id: SYSTEM_SENDER_ID, display_name: "Frapp" },
    { user_id: "blocked", display_name: "Paula Blocked" },
    { user_id: "paul", display_name: "Paul Carlson" },
    { user_id: "winston", display_name: "Winston Lee" },
  ];

  it("offers the roster but you, the system actor and who you blocked, once each", () => {
    expect(
      messageableMembers({
        roster,
        viewerId: VIEWER,
        blockedIds: new Set(["blocked"]),
        blockListReady: true,
      }).map((member) => member.user_id),
    ).toEqual(["paul", "winston"]);
  });

  it("offers nobody until the viewer and the block list are known", () => {
    const base = { roster, blockedIds: new Set<string>() };
    expect(
      messageableMembers({ ...base, viewerId: null, blockListReady: true }),
    ).toEqual([]);
    expect(
      messageableMembers({ ...base, viewerId: VIEWER, blockListReady: false }),
    ).toEqual([]);
  });

  it("says who left on a 404, to wait on a 429, and the fallback otherwise", () => {
    expect(newGroupFailedBody({ statusCode: 404 }, "fallback")).toBe(
      NEW_GROUP_NOT_MEMBERS,
    );
    expect(newGroupFailedBody({ statusCode: 429 }, "fallback")).toMatch(
      /Wait a minute/,
    );
    expect(newGroupFailedBody({ statusCode: 500 }, "fallback")).not.toBe(
      NEW_GROUP_NOT_MEMBERS,
    );
  });
});

describe("searchNewMessage (#6450)", () => {
  const group: Row = {
    id: "group",
    type: "GROUP_DM",
    member_ids: [VIEWER, "evan", "pauline"],
    title: "Evan, Pauline",
  };
  const conversations = [
    dm("dm-winston", "winston"),
    group,
    dm("dm-paul", "paul"),
  ];
  const people = roster.filter(
    (member) => member.user_id !== VIEWER && member.user_id !== "blocked",
  );
  const find = (
    query: string,
    to: (string | OutsidePerson)[] = [],
    among: Row[] = conversations,
  ) =>
    searchNewMessage<Row>({
      query,
      to,
      conversations: among,
      titleOf: (row) => row.title,
      othersOf: (row) => othersIn(row, VIEWER, names),
      people,
    });
  const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
  const userIds = (rows: { user_id: string }[]) =>
    rows.map((row) => row.user_id);

  it("offers everyone by name before anything is typed, and no conversation", () => {
    const result = find("");
    expect(result.conversations).toEqual([]);
    expect(result.exact).toBeNull();
    expect(userIds(result.people)).toEqual([
      "evan",
      "jose",
      "paul",
      "pauline",
      "hidden",
      "winston",
    ]);
  });

  it("finds conversations by a name first, a one-to-one before a group", () => {
    const result = find("pau");
    expect(ids(result.conversations)).toEqual(["dm-paul", "group"]);
    // Someone with a conversation is still offered: they can join a group.
    expect(userIds(result.people)).toEqual(["paul", "pauline", "hidden"]);
  });

  it("names the conversation with exactly the people picked", () => {
    expect(find("", ["paul"]).exact?.id).toBe("dm-paul");
    expect(ids(find("", ["paul"]).conversations)).toEqual(["dm-paul"]);
    // In either order, and never a one-to-one for two people.
    expect(find("", ["pauline", "evan"]).exact?.id).toBe("group");
    expect(find("", ["evan"]).exact).toBeNull();
    expect(find("", ["evan"]).conversations).toEqual([]);
  });

  it("never takes a group one other person is left in for the one-to-one", () => {
    // A group is only archived once one member is left, so it can hold the
    // viewer and one other: a message to that person alone isn't the group's.
    const leftover: Row = {
      id: "leftover",
      type: "GROUP_DM",
      member_ids: [VIEWER, "paul"],
      title: "Paul Carlson",
    };
    expect(
      find("", ["paul"], [leftover, dm("dm-paul", "paul")]).exact?.id,
    ).toBe("dm-paul");
    expect(find("", ["paul"], [leftover]).exact).toBeNull();
  });

  it("with people picked, finds the groups that hold them and the name typed", () => {
    const result = find("paul", ["evan"]);
    expect(ids(result.conversations)).toEqual(["group"]);
    expect(result.exact).toBeNull();
    // A one-to-one can't hold someone picked and someone else.
    expect(ids(find("pau", ["paul"]).conversations)).toEqual([]);
    // Someone already in To isn't matched again, by name or by the title.
    expect(ids(find("pauline", ["pauline"]).conversations)).toEqual([]);
  });

  describe("with people of other chapters", () => {
    const KAI = outsidePersonFixture();
    const EVAN = {
      user_id: "evan",
      name: "Evan Ruiz",
      avatar_url: null,
      chapter_id: "chapter-1",
    };
    const kai = {
      user_id: "kai",
      name: "Kai Reyes",
      avatar_url: null,
      chapter_id: "delta",
    };
    const shared = (id: string, over: Partial<SharedGroup> = {}): Row => ({
      ...sharedGroupFixture(id, { people: [EVAN, kai], ...over }),
      member_ids: [],
      title: over.name ?? "Evan Ruiz, Kai Reyes",
    });
    const direct: Row = {
      ...directFixture("d-kai"),
      member_ids: ["kai"],
      title: "Kai Reyes",
    };

    it("names the group with exactly them, for the chapter each is in it for", () => {
      const both = shared("both", { name: "Rush week" });
      expect(find("", ["evan", KAI], [both]).exact?.id).toBe("both");
      expect(find("", [KAI], [both, direct]).exact?.id).toBe("d-kai");
      const sigma = { ...KAI, chapter: { ...KAI.chapter, id: "sigma" } };
      expect(find("", ["evan", sigma], [both]).exact).toBeNull();
      // Here as a member, and not as someone of the other chapter.
      expect(find("", ["evan", "kai"], [both]).exact).toBeNull();
    });

    it("goes by who is in it now, and never by one everyone left", () => {
      const three = shared("three", {
        people: [EVAN, kai, { ...kai, user_id: "lee", name: "Lee Park" }],
      });
      expect(find("", ["evan", KAI], [three]).exact).toBeNull();
      const gone = shared("gone", { people: [], closed: "gone" });
      expect(find("", ["evan", KAI], [gone]).exact).toBeNull();
    });

    it("never takes one for the chapter's own group of the same people", () => {
      const own = shared("own", {
        people: [EVAN, { ...EVAN, user_id: "pauline" }],
      });
      expect(find("", ["evan", "pauline"], [own]).exact).toBeNull();
      expect(find("", ["evan", "pauline"], [own, group]).exact?.id).toBe(
        "group",
      );
    });

    it("finds them by the name of anyone in them, among those holding everyone picked", () => {
      const both = shared("both", { name: "Rush week" });
      expect(ids(find("kai", [], [both, direct]).conversations)).toEqual([
        "d-kai",
        "both",
      ]);
      expect(ids(find("evan", [KAI], [both, direct]).conversations)).toEqual([
        "both",
      ]);
      expect(ids(find("rush", [], [both]).conversations)).toEqual(["both"]);
    });
  });
});

describe("memberTitle (#7220)", () => {
  it("is the roster's title, and null for none, a blank one or a roster from before the field", () => {
    expect(
      memberTitle({ user_id: "a", display_name: "A", title: "Events Chair" }),
    ).toBe("Events Chair");
    expect(
      memberTitle({ user_id: "a", display_name: "A", title: null }),
    ).toBeNull();
    expect(
      memberTitle({ user_id: "a", display_name: "A", title: "  " }),
    ).toBeNull();
    expect(memberTitle({ user_id: "a", display_name: "A" })).toBeNull();
  });

  it("is carried through who may be messaged", () => {
    const [member] = messageableMembers({
      roster: [{ user_id: "a", display_name: "A", title: "Treasurer" }],
      viewerId: "me",
      blockedIds: new Set(),
      blockListReady: true,
    });
    expect(memberTitle(member!)).toBe("Treasurer");
  });
});
