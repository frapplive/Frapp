/** @vitest-environment jsdom */
import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { useChapterModulesRead } from "./chapter-gates";
import { useComposerMentions } from "./composer-mentions";
import {
  ConversationPeopleProvider,
  useConversationPeople,
  type SharedPerson,
} from "./conversation-people";
import { useRecordMentionsOn } from "./record-mentions";
import { sharedPersonFixture } from "./shared-conversation-fixtures";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useCurrentChapter } from "./use-chapters";
import { useChatRowPeople, useMentionTargets } from "./use-chat-row-people";
import { usePageOf } from "./use-page-of";
import {
  resetRosterCatchUpForTests,
  useChapterRoster,
  useMemberDisplayNames,
  useRosterCatchUp,
} from "./use-members";

const ME = "me";
const OUTSIDER = "kai";
const SHARED = { id: "s-presidents", type: "COUNCIL_JOB" };

const PEOPLE = [
  sharedPersonFixture(ME, { name: "Ana Reyes", chapter_id: "sigma" }),
  sharedPersonFixture(OUTSIDER, {
    name: "Kai Brooks",
    chapter_id: "delta",
    avatar_url: "https://cdn.test/kai.png",
  }),
  // Was an officer of one chapter when they wrote; nobody here now.
  sharedPersonFixture("former", {
    name: "Lee Park",
    chapter_id: "delta",
    here: false,
    title: null,
  }),
];

afterEach(() => resetRosterCatchUpForTests());

/** Renders `read` in `channel`, with the API answering `people` for it. */
function inConversation<Result>(
  read: () => Result,
  channel: { id: string; type: string } | null,
  people: SharedPerson[] | null = PEOPLE,
) {
  const server = { people, reads: [] as string[] };
  const client = {
    GET: vi.fn(async (path: string) => {
      server.reads.push(path);
      switch (path) {
        case "/v1/shared-conversations/{id}/people":
          if (!server.people) return { error: { message: "down" } };
          return {
            data: {
              people: server.people,
              chapters: [
                { id: "sigma", name: "Sigma", mark_text: "ΣΦ", color: null },
                { id: "delta", name: "Delta", mark_text: "ΔΧ", color: null },
              ],
            },
          };
        case "/v1/members/roster":
          return {
            data: [
              { id: "m1", user_id: ME, display_name: "Ana Reyes" },
              { id: "m2", user_id: "tess", display_name: "Tess Vaughn" },
            ],
          };
        case "/v1/users/me":
          return { data: { id: ME } };
        case "/v1/chapters/current":
          return {
            data: { id: "chapter-1", enabled_modules: { polls: false } },
          };
        default:
          return { data: [] };
      }
    }),
  };
  const Outer = createHookWrapper({
    client,
    queryClient: createTestQueryClient(),
    chapterId: "chapter-1",
    userId: ME,
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      Outer,
      null,
      channel
        ? createElement(ConversationPeopleProvider, { channel }, children)
        : children,
    );
  return { server, ...renderHook(read, { wrapper }) };
}

const message = (over: Partial<ChatMessage>) =>
  ({
    id: "m",
    kind: "text",
    _status: "confirmed",
    ...over,
  }) as unknown as ChatMessage;

const useNamesAndTargets = () => ({
  names: useMemberDisplayNames(),
  targets: useMentionTargets(),
});

describe("people from other chapters", () => {
  it("are named inside their conversation, photos included", async () => {
    const { result } = inConversation(useNamesAndTargets, SHARED);
    await waitFor(() =>
      expect(result.current.names.nameFor(OUTSIDER)).toBe("Kai Brooks"),
    );
    expect(result.current.names.avatarFor(OUTSIDER)).toBe(
      "https://cdn.test/kai.png",
    );
    expect(
      result.current.targets.members?.map((person) => person.user_id),
    ).toContain(OUTSIDER);
  });

  it.each([
    ["in a chapter's own channel", { id: "general", type: "PUBLIC" }],
    ["outside any conversation", null],
  ])("have no name and can't be mentioned %s", async (_where, channel) => {
    const { result, server } = inConversation(useNamesAndTargets, channel);
    await waitFor(() =>
      expect(result.current.names.nameFor("tess")).toBe("Tess Vaughn"),
    );
    expect(result.current.names.nameFor(OUTSIDER)).toBeNull();
    expect(
      result.current.targets.members?.map((person) => person.user_id),
    ).toEqual([ME, "tess"]);
    expect(server.reads).not.toContain("/v1/shared-conversations/{id}/people");
  });
});

describe("the @ between chapters", () => {
  it("offers who is there now, with their chapter, and no roles", async () => {
    const cal = sharedPersonFixture("cal", {
      name: "Cal Ortiz",
      chapter_id: "ifc",
      council: true,
      title: "VP Judicial",
    });
    const { result, server } = inConversation(
      () => useComposerMentions(SHARED.id),
      SHARED,
      [...PEOPLE, cal],
    );
    await waitFor(() =>
      expect(result.current.members.map((person) => person.user_id)).toEqual([
        ME,
        OUTSIDER,
        "cal",
      ]),
    );
    expect(result.current.roles).toEqual([]);
    expect(result.current.titleOf(OUTSIDER)).toBe("Delta");
    expect(result.current.titleOf("cal")).toBe("VP Judicial");
    // Both answer 404 for a conversation the chapter doesn't own.
    expect(server.reads).not.toContain("/v1/channels/{id}/members");
    expect(server.reads).not.toContain("/v1/channels/mention-roles");
  });

  it("offers nobody while the people can't be read, not the chapter's roster", async () => {
    const { result } = inConversation(
      () => ({
        picker: useComposerMentions(SHARED.id),
        people: useConversationPeople(),
        roster: useChapterRoster(),
      }),
      SHARED,
      null,
    );
    await waitFor(() => expect(result.current.people?.read.isError).toBe(true));
    await waitFor(() => expect(result.current.roster.data).toHaveLength(2));
    expect(result.current.picker.members).toEqual([]);
  });
});

describe("a sender's tag", () => {
  const tagOf = async (
    over: Partial<ChatMessage>,
    people = PEOPLE,
    channel = SHARED,
  ) => {
    const { result } = inConversation(
      () => useConversationPeople(),
      channel,
      people,
    );
    await waitFor(() => expect(result.current?.people).toBeDefined());
    await waitFor(() => expect(result.current?.viewerId).toBe(ME));
    return result.current!.tagFor(message(over));
  };

  it("is the chapter they wrote for, and what they do there", async () => {
    expect(
      await tagOf({ sender_id: OUTSIDER, from_chapter_id: "delta" }),
    ).toMatchObject({ chapter: { name: "Delta" }, role: "President" });
  });

  it("keeps the chapter and drops the job once they have left it", async () => {
    expect(
      await tagOf({ sender_id: "former", from_chapter_id: "delta" }),
    ).toMatchObject({ chapter: { name: "Delta" }, role: null });
  });

  it("stays the chapter a message was written for when they are here for another", async () => {
    const both = [
      sharedPersonFixture("former", { chapter_id: "delta", here: false }),
      sharedPersonFixture("former", { chapter_id: "sigma", title: "Advisor" }),
    ];
    expect(
      await tagOf({ sender_id: "former", from_chapter_id: "delta" }, both),
    ).toMatchObject({ chapter: { name: "Delta" }, role: null });
    expect(
      await tagOf({ sender_id: "former", from_chapter_id: "sigma" }, both),
    ).toMatchObject({ chapter: { name: "Sigma" }, role: "Advisor" });
  });

  it("is on the viewer's own message from the moment it is sent", async () => {
    expect(await tagOf({ sender_id: ME, _status: "pending" })).toMatchObject({
      chapter: { name: "Sigma" },
      role: "President",
    });
  });

  it("is on the other person's messages alone, with one other person there", async () => {
    const direct = { id: "d-1", type: "SHARED_DM" };
    expect(
      await tagOf({ sender_id: ME, from_chapter_id: "sigma" }, PEOPLE, direct),
    ).toBeNull();
    expect(
      await tagOf(
        { sender_id: OUTSIDER, from_chapter_id: "delta" },
        PEOPLE,
        direct,
      ),
    ).toMatchObject({ chapter: { name: "Delta" }, role: "President" });
  });

  it("is on those of other chapters alone in a group", async () => {
    const group = { id: "g-1", type: "SHARED_GROUP" };
    const reid = sharedPersonFixture("reid", { chapter_id: "sigma" });
    const people = [...PEOPLE, reid];
    for (const sender_id of [ME, "reid"]) {
      expect(
        await tagOf({ sender_id, from_chapter_id: "sigma" }, people, group),
      ).toBeNull();
    }
    expect(
      await tagOf(
        { sender_id: OUTSIDER, from_chapter_id: "delta" },
        people,
        group,
      ),
    ).toMatchObject({ chapter: { name: "Delta" }, role: "President" });
  });

  it.each(["SHARED_DM", "SHARED_GROUP"])(
    "is the old name of a chapter that was deleted, in a %s",
    async (type) => {
      const gone = sharedPersonFixture(OUTSIDER, {
        chapter_id: null,
        chapter_name: "Delta Nu Rho",
        here: false,
        title: null,
      });
      // The second was read before it was deleted.
      for (const from_chapter_id of [undefined, "deleted"]) {
        expect(
          await tagOf(
            { sender_id: OUTSIDER, from_chapter_id },
            [PEOPLE[0]!, gone],
            { id: "s-1", type },
          ),
        ).toEqual({
          chapter: { name: "Delta Nu Rho", mark_text: null, color: null },
          role: null,
        });
      }
      const nameless = { ...gone, chapter_name: null };
      expect(
        await tagOf({ sender_id: OUTSIDER }, [nameless], { id: "s-1", type }),
      ).toBeNull();
    },
  );

  it("is never guessed for a message the server has", async () => {
    expect(await tagOf({ sender_id: OUTSIDER })).toBeNull();
    expect(await tagOf({ sender_id: null })).toBeNull();
  });
});

describe("a row between chapters", () => {
  it("names and tags its sender, and gives each something to open", async () => {
    const { result } = inConversation(
      () =>
        useChatRowPeople({
          channelId: SHARED.id,
          messages: [],
          viewerId: ME,
          systemAvatar: () => "",
        }),
      SHARED,
    );
    const theirs = message({ sender_id: OUTSIDER, from_chapter_id: "delta" });
    await waitFor(() =>
      expect(result.current.authorOf(theirs)).toMatchObject({
        name: "Kai Brooks",
        profileId: OUTSIDER,
        tag: { chapter: { name: "Delta" }, role: "President" },
      }),
    );
    await waitFor(() =>
      expect(
        result.current.authorOf(
          message({ sender_id: ME, from_chapter_id: "sigma" }),
        ).profileId,
      ).toBe(ME),
    );
  });
});

describe("usePageOf", () => {
  const own = { kind: "member", userId: ME };
  const card = { kind: "outside", userId: OUTSIDER, chapterId: "delta" };

  it("is a member's page in the chapter's own channels", () => {
    const { result } = inConversation(usePageOf, null);
    expect(result.current(OUTSIDER)).toEqual({
      kind: "member",
      userId: OUTSIDER,
    });
  });

  it("is the card for the other chapters' people in a council's channel", async () => {
    const { result } = inConversation(usePageOf, SHARED);
    await waitFor(() => expect(result.current(OUTSIDER)).toEqual(card));
    await waitFor(() => expect(result.current(ME)).toEqual(own));
    expect(result.current("former")).toBeNull();
    expect(result.current("stranger")).toBeNull();
  });

  it("is only the council's people in its announcements, unless the viewer is one", async () => {
    const announcements = { id: "s-news", type: "COUNCIL_ANNOUNCEMENTS" };
    const officer = sharedPersonFixture("lee", {
      chapter_id: "council",
      council: true,
    });
    const { result } = inConversation(usePageOf, announcements, [
      ...PEOPLE,
      officer,
    ]);
    await waitFor(() =>
      expect(result.current("lee")).toMatchObject({ kind: "outside" }),
    );
    expect(result.current(OUTSIDER)).toBeNull();

    const council = inConversation(usePageOf, announcements, [
      sharedPersonFixture(ME, { council: true }),
      ...PEOPLE.slice(1),
    ]).result;
    await waitFor(() => expect(council.current(OUTSIDER)).toEqual(card));
  });

  it("is always the card for the other person in a conversation of two", async () => {
    const direct = { id: "d-1", type: "SHARED_DM" };
    // On the viewer's own roster too.
    const both = sharedPersonFixture("tess", { chapter_id: "delta" });
    const { result } = inConversation(usePageOf, direct, [PEOPLE[0]!, both]);
    await waitFor(() =>
      expect(result.current("tess")).toEqual({
        kind: "outside",
        userId: "tess",
        chapterId: "delta",
      }),
    );
    await waitFor(() => expect(result.current(ME)).toEqual(own));
  });

  it("goes by the chapter each is in a group for", async () => {
    const { result } = inConversation(
      usePageOf,
      { id: "g-1", type: "SHARED_GROUP" },
      [
        ...PEOPLE,
        // On the viewer's own roster, and here for the other chapter.
        sharedPersonFixture("tess", { chapter_id: "delta" }),
        sharedPersonFixture("reid", { chapter_id: "sigma" }),
        sharedPersonFixture("left", { chapter_id: "sigma", here: false }),
      ],
    );
    await waitFor(() => expect(result.current(OUTSIDER)).toEqual(card));
    await waitFor(() => expect(result.current(ME)).toEqual(own));
    expect(result.current("tess")).toEqual({ ...card, userId: "tess" });
    expect(result.current("reid")).toEqual({ kind: "member", userId: "reid" });
    for (const id of ["former", "left", "stranger"]) {
      expect(result.current(id)).toBeNull();
    }
  });
});

const NO_TYPISTS: string[] = [];
const NEW_SENDER = [{ sender_id: "new" }];

describe("what one chapter switched on or off", () => {
  const useSwitches = () => {
    const chapter = useCurrentChapter();
    return {
      isRead: chapter.data !== undefined,
      modules: useChapterModulesRead(chapter, false),
      records: useRecordMentionsOn(),
    };
  };

  it("decides in its own channels", async () => {
    const { result } = inConversation(useSwitches, null);
    await waitFor(() => expect(result.current.isRead).toBe(true));
    expect(result.current.modules.pollsEnabled).toBe(false);
    expect(result.current.records.any).toBe(true);
  });

  it("decides nothing between chapters: polls work, and no record is linked", async () => {
    const { result } = inConversation(useSwitches, SHARED);
    expect(result.current.modules).toMatchObject({
      status: "ready",
      pollsEnabled: true,
    });
    await waitFor(() => expect(result.current.isRead).toBe(true));
    expect(result.current.modules.isEnabled("polls")).toBe(true);
    expect(result.current.records.any).toBe(false);
  });
});

describe("whose names are on their way", () => {
  it("is said until the first read answers or fails", async () => {
    const answered = inConversation(() => useConversationPeople(), SHARED);
    expect(answered.result.current?.coming).toBe(true);
    await waitFor(() =>
      expect(answered.result.current?.people).toHaveLength(3),
    );
    expect(answered.result.current?.coming).toBe(false);

    const failed = inConversation(() => useConversationPeople(), SHARED, null);
    await waitFor(() => expect(failed.result.current?.read.isError).toBe(true));
    expect(failed.result.current?.coming).toBe(false);
  });
});

describe("someone who writes before they are known", () => {
  it("reads the people again, not the chapter's roster", async () => {
    const { result, server } = inConversation(() => {
      useRosterCatchUp(NO_TYPISTS, NEW_SENDER);
      return useMemberDisplayNames();
    }, SHARED);
    await waitFor(() =>
      expect(result.current.nameFor(OUTSIDER)).toBe("Kai Brooks"),
    );
    await waitFor(() =>
      expect(
        server.reads.filter(
          (path) => path === "/v1/shared-conversations/{id}/people",
        ).length,
      ).toBe(2),
    );
    await act(async () => {});
    expect(
      server.reads.filter((path) => path === "/v1/members/roster").length,
    ).toBeLessThanOrEqual(1);
  });
});
