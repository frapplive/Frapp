import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { SYSTEM_SENDER_ID, mentionChipFilter } from "@repo/validation";
import { chatRowPeople, mentionTargets } from "./chat-row-people";

const TINT = { fill: "#111111", text: "#eeeeee" };

function people() {
  return chatRowPeople({
    nameFor: (id) => (id === "u1" ? "Maya Kim" : null),
    avatarFor: (id) => (id === "u1" ? "https://cdn.test/u1.png" : null),
    avatarTintFor: () => TINT,
    roleColorFor: (id) => (id === "u1" ? "#F2994A" : null),
    imported: undefined,
    channels: [],
    viewerId: "u1",
    systemAvatar: () => "crest",
  });
}

const row = (over: Partial<ChatMessage>) =>
  ({ id: "m1", channel_id: "c1", content: "hi", ...over }) as ChatMessage;

/** One set of people for web's and the phone's chat rows (#7602). */
describe("chatRowPeople", () => {
  it("draws a member by their photo, role colour and profile", () => {
    expect(people().authorOf(row({ sender_id: "u1" }))).toEqual({
      name: "Maya Kim",
      src: "https://cdn.test/u1.png",
      tint: TINT,
      roleColor: "#F2994A",
      profileId: "u1",
      tag: null,
    });
  });

  it("opens no profile for someone it can name who has none here", () => {
    const { authorOf, mentionedIn } = chatRowPeople({
      nameFor: (id) => ({ u1: "Maya Kim", u9: "Kai Brooks" })[id] ?? null,
      avatarFor: () => null,
      avatarTintFor: () => null,
      roleColorFor: () => null,
      imported: undefined,
      channels: [],
      viewerId: "me",
      systemAvatar: () => "crest",
      opens: (id) => id === "u1",
    });
    expect(authorOf(row({ sender_id: "u9" }))).toMatchObject({
      name: "Kai Brooks",
      profileId: null,
    });
    const both = row({ sender_id: "u1", mentions: ["u1", "u9"] });
    expect(authorOf(both).profileId).toBe("u1");
    expect(mentionedIn(both, "@Maya")).toBe("u1");
    expect(mentionedIn(both, "@Kai")).toBeNull();
  });

  it("draws Frapp's crest on its own posts, which open no one", () => {
    const author = people().authorOf(row({ sender_id: SYSTEM_SENDER_ID }));
    expect(author.src).toBe("crest");
    expect(author.profileId).toBeNull();
  });

  it("gives a face by id its photo, for who answered a thread", () => {
    expect(people().faceOf("u1")).toEqual({
      name: "Maya Kim",
      src: "https://cdn.test/u1.png",
      tint: TINT,
    });
    expect(people().faceOf("gone").src).toBeNull();
  });

  it("names who flagged a message, unless the viewer blocked them", () => {
    const flagged = row({
      sender_id: "u2",
      flag: "important",
      flagged_by: "u3",
    });
    const flagOf = (blocked: string[]) =>
      chatRowPeople({
        nameFor: (id) => (id === "u3" ? "Sam Rivera" : null),
        avatarFor: () => null,
        avatarTintFor: () => TINT,
        roleColorFor: () => null,
        imported: undefined,
        channels: [],
        viewerId: "u1",
        systemAvatar: () => "crest",
      }).flagOf(flagged, {
        status: "ready",
        ids: new Set(blocked),
        unblocked: new Set(),
        cleared: new Set(),
      });
    expect(flagOf([])).toMatchObject({
      label: "Important",
      flaggedBy: "Sam Rivera",
    });
    expect(flagOf(["u3"])?.flaggedBy).toBeNull();
  });
});

describe("chatRowPeople with nicknames (#8231)", () => {
  const nicknamed = chatRowPeople({
    nameFor: (id) => (id === "u1" ? "Maya Kim" : null),
    chatNameFor: (id) => (id === "u1" ? "Mayo" : null),
    avatarFor: () => null,
    avatarTintFor: () => TINT,
    roleColorFor: () => null,
    imported: undefined,
    channels: [],
    viewerId: "u1",
    systemAvatar: () => "crest",
  });

  it("names the author by their nickname", () => {
    expect(nicknamed.authorOf(row({ sender_id: "u1" })).name).toBe("Mayo");
    expect(nicknamed.nameOf("u1")).toBe("Mayo");
  });

  it("opens the member from a chip spelling either name", () => {
    const message = row({ mentions: ["u1"] } as Partial<ChatMessage>);
    expect(nicknamed.mentionedIn(message, "@Mayo")).toBe("u1");
    expect(nicknamed.mentionedIn(message, "@Maya Kim")).toBe("u1");
  });
});

describe("mentionTargets", () => {
  const members = [
    { user_id: "u1", display_name: "Ann Lee" },
    { user_id: "u2", display_name: "Jane Roe" },
  ];

  it("names the chapter's roles, so a spaced role name is read whole", () => {
    const targets = mentionTargets(members, [
      { role_id: "r1", name: "New Member" },
    ]);
    expect(targets.roleNames).toEqual(["New Member"]);
    const chips = mentionChipFilter(["u1"], targets);
    expect(chips("New Member")).toBe(true);
    // Not every `@` word of a message that pinged someone (#6794).
    expect(chips("Ann")).toBe(true);
    expect(chips("Jane")).toBe(false);
  });

  it("is empty-handed until the two reads land", () => {
    expect(mentionTargets(undefined, undefined)).toEqual({
      members: undefined,
      roleNames: undefined,
    });
  });
});
