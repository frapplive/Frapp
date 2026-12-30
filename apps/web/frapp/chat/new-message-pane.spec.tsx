import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DM_SEARCH_CHECKING_BLOCK_LIST,
  dmSearchNoMatches,
  NEW_MESSAGE_MEMBERS_FAILED,
} from "@repo/hooks/dm-search";
import type { OutsidePerson } from "@repo/hooks/other-chapters";
import type { OtherChaptersRow } from "@repo/hooks/other-chapters-view";
import {
  directFixture,
  outsidePersonFixture,
  sharedGroupFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  COMPOSER_WORDS,
  ERROR_CARD_WORDS,
  NEW_MESSAGE_WORDS,
  SHARED_REQUEST_MAX_CHARS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  takeFirstMessage,
  writeDraftToOutside,
} from "@repo/chat-core/first-message";
import { NewMessagePane } from "./new-message-pane";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * A new message (R15Messages, #6450): who it is to, what a name finds, and
 * what Send does. The rules for who is offered and what matches are
 * `@repo/hooks/dm-search`'s own spec; here the pane is driven as a member
 * drives it.
 */
const NAMES: Record<string, string> = {
  me: "Elias Brandt",
  sam: "Sam Whitlock",
  devin: "Devin Okafor",
  ravi: "Ravi Shah",
  brandon: "Brandon Yee",
};

const page = vi.hoisted(() => ({
  roster: { data: undefined as unknown, isError: false, isFetching: false },
  refetchRoster: vi.fn(),
  blockStatus: "ready" as "ready" | "pending" | "unavailable",
  blocked: new Set<string>(),
  offline: false,
  viewerId: "me" as string | null,
  council: false,
  startDm: vi.fn(),
  startGroup: vi.fn(),
  startDirect: vi.fn(),
  startShared: vi.fn(),
  /** Who of the member's own chapter can be in a group with another. */
  groupIds: undefined as string[] | undefined,
  /** The row that opens the other chapters; without one, nobody is there. */
  chaptersRow: null as OtherChaptersRow | null,
  /** What a name finds at other chapters. */
  elsewhere: {} as {
    people?: OutsidePerson[];
    coming?: boolean;
    failed?: boolean;
    error?: { statusCode: number };
    retry?: () => void;
  },
}));

const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: false, provider: "" }),
  useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
}));
// What the shared `useNewMessage` reads, mocked where each one lives.
vi.mock("@repo/hooks/tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCouncil: () => page.council,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useViewerUserId: () => "me",
}));
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => "chapter",
  }),
);
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterRoster: () => ({
    ...page.roster,
    fetchStatus: "idle",
    refetch: page.refetchRoster,
  }),
  useMemberDisplayNames: () => ({
    byId: NAMES,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlockedUserIds: () => ({
    ids: page.blocked,
    status: page.blockStatus,
    isRetrying: false,
    isPaused: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGetOrCreateDm: () => ({ mutateAsync: page.startDm }),
  useCreateGroupDm: () => ({ mutateAsync: page.startGroup }),
}));
// Nobody at another chapter to message (`noOtherChapters`), until a test says.
vi.mock("@repo/hooks/other-chapters", async (importOriginal) => {
  const { noOtherChapters } =
    await import("@repo/hooks/shared-conversation-fixtures");
  const none = noOtherChapters();
  return {
    ...(await importOriginal<object>()),
    ...none,
    // As the API answers a name: only someone who may be written to asks.
    useOutsidePeople: (query: string, { enabled }: { enabled: boolean }) =>
      enabled && query.trim()
        ? { ...none.useOutsidePeople(), asked: true, ...page.elsewhere }
        : none.useOutsidePeople(),
    useStartDirect: () => ({ mutateAsync: page.startDirect }),
    useGroupPeople: () => ({ data: page.groupIds, isError: false }),
    useStartGroup: () => ({ mutateAsync: page.startShared }),
  };
});
vi.mock("@repo/hooks/message-requests", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/shared-conversation-fixtures")).noRequests(),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSharedConversations: () => ({ data: undefined }),
}));
vi.mock("@repo/hooks/other-chapters-view", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/shared-conversation-fixtures")
  ).noOtherChapters(),
  useFinderState: () => (page.chaptersRow ? "open" : "none"),
  useFindsPeople: () => page.chaptersRow !== null,
  useOtherChaptersRow: () => page.chaptersRow,
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => taskLabelForStub,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
}));
vi.mock("@/lib/chat/viewer-id", () => ({
  useChatViewerId: () => page.viewerId,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: page.offline }),
}));
vi.mock("./emoji-picker", () => ({ EmojiPicker: () => null }));
const toasts = vi.hoisted(() => ({
  toast: vi.fn(),
  errorToast: vi.fn(),
  dismissToast: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toasts.toast),
}));

const DM_SAM: ChatChannel = {
  id: "dm-sam",
  name: "",
  type: "DM",
  member_ids: ["me", "sam"],
};
const GROUP: ChatChannel = {
  id: "group",
  name: "",
  type: "GROUP_DM",
  member_ids: ["me", "sam", "devin", "ravi"],
};

const onOpen = vi.fn();
const onOpenRequest = vi.fn();
const onOtherChapters = vi.fn();
const onClose = vi.fn();

const queries = new QueryClient();
const Queries = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queries}>{children}</QueryClientProvider>
);

function open(
  conversations: ChatChannel[] = [DM_SAM, GROUP],
  previewOf = (channel: ChatChannel) => `last line of ${channel.id}`,
) {
  return render(
    <NewMessagePane
      conversations={conversations}
      previewOf={previewOf}
      onOpen={onOpen}
      onOpenRequest={onOpenRequest}
      onOtherChapters={onOtherChapters}
      onClose={onClose}
    />,
    { wrapper: Queries },
  );
}

const to = () => screen.getByRole("combobox", { name: NEW_MESSAGE_WORDS.to });
// A row's words, without the initials its face may draw.
const options = () =>
  screen
    .getAllByRole("option")
    .map((option) => option.lastElementChild?.textContent);
const box = () => screen.getByRole("textbox");

beforeEach(() => {
  page.roster = {
    data: Object.entries(NAMES).map(([user_id, display_name]) => ({
      user_id,
      display_name,
    })),
    isError: false,
    isFetching: false,
  };
  page.refetchRoster = vi.fn();
  page.blockStatus = "ready";
  page.blocked = new Set();
  page.offline = false;
  page.viewerId = "me";
  page.council = false;
  page.startDm = vi.fn(async () => ({ id: "dm-new" }));
  page.startGroup = vi.fn(async () => ({ id: "group-new" }));
  page.startDirect = vi.fn(async () => ({ id: "d-kai" }));
  page.startShared = vi.fn(async () => ({
    conversation: sharedGroupFixture("g-new", { texts_left: 3 }),
    created: true,
  }));
  page.groupIds = undefined;
  page.chaptersRow = null;
  page.elsewhere = {};
  onOtherChapters.mockReset();
  onOpen.mockReset();
  onClose.mockReset();
  toasts.toast.mockReset();
  keepNewMessageDraft("me", "chapter", { to: [], text: "" });
});
afterEach(cleanup);

describe("who a new message is to", () => {
  it("opens on the field, with everyone who may be messaged by name", () => {
    open();
    expect(to()).toHaveFocus();
    expect(options()).toEqual([
      "Brandon Yee",
      "Devin Okafor",
      "Ravi Shah",
      "Sam Whitlock",
    ]);
  });

  it("draws a person's title under their name, and the name alone without one (#7220)", () => {
    page.roster.data = Object.entries(NAMES).map(([user_id, display_name]) => ({
      user_id,
      display_name,
      // Brandon has a title, Devin's is null, and the rest come from a
      // roster kept from before the field existed.
      ...(display_name === "Brandon Yee" ? { title: "Events Chair" } : {}),
      ...(display_name === "Devin Okafor" ? { title: null } : {}),
    }));
    open();
    expect(options()).toEqual([
      "Brandon YeeEvents Chair",
      "Devin Okafor",
      "Ravi Shah",
      "Sam Whitlock",
    ]);
  });

  it("finds the conversation you already have first, then the people", async () => {
    open();
    await userEvent.type(to(), "sa");
    expect(options()).toEqual([
      "Sam Whitlocklast line of dm-sam",
      "Sam Whitlock, Devin Okafor, Ravi Shahlast line of group",
      "Sam Whitlock",
    ]);
    expect(
      screen.getByRole("group", { name: NEW_MESSAGE_WORDS.haveAlready }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: NEW_MESSAGE_WORDS.people }),
    ).toBeInTheDocument();
  });

  it("draws emoji in a conversation's last line as Noto's (#6735)", async () => {
    open([DM_SAM], () => "see you there 🎉");
    await userEvent.type(to(), "sa");
    const row = screen.getAllByRole("option")[0]!;
    expect(row).toHaveTextContent("see you there 🎉");
    expect(row.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f389.png",
    );
  });

  it("opens a conversation that is picked, and writes nothing", async () => {
    open();
    await userEvent.type(to(), "sa{Enter}");
    expect(onOpen).toHaveBeenCalledWith("dm-sam");
    expect(page.startDm).not.toHaveBeenCalled();
  });

  it("picks people with the arrows and Enter, and takes the last one back with Backspace", async () => {
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Ravi Shah"),
      }),
    ).toBeInTheDocument();
    expect(to()).toHaveValue("");
    expect(to()).toHaveFocus();
    // Its X takes them out too, and the field keeps the focus.
    const ravi = NEW_MESSAGE_WORDS.remove("Ravi Shah");
    await userEvent.click(screen.getByRole("button", { name: ravi }));
    expect(screen.queryByRole("button", { name: ravi })).toBeNull();
    expect(to()).toHaveFocus();
    await userEvent.type(to(), "ra{Enter}");
    // Someone picked is no longer offered.
    await userEvent.type(to(), "ra");
    expect(options()).toEqual(["Brandon Yee"]);
    await userEvent.clear(to());
    await userEvent.type(to(), "{Backspace}");
    expect(
      screen.queryByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Ravi Shah"),
      }),
    ).not.toBeInTheDocument();
  });

  it("draws emoji in a picked person's chip as Noto's, keeping the name (#6796)", async () => {
    const before = NAMES.ravi!;
    NAMES.ravi = "Ravi 🏈";
    page.roster.data = Object.entries(NAMES).map(([user_id, display_name]) => ({
      user_id,
      display_name,
    }));
    try {
      open([]);
      await userEvent.type(to(), "ra{Enter}");
      const chip = screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Ravi 🏈"),
      }).parentElement!;
      expect(chip).toHaveTextContent("Ravi 🏈");
      expect(emojiSources(chip)).toContain(notoPath("🏈"));
    } finally {
      NAMES.ravi = before;
    }
  });

  it("says nobody matches in one line", async () => {
    open();
    await userEvent.type(to(), "zzz");
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(
      screen.getAllByText(dmSearchNoMatches("zzz")).length,
    ).toBeGreaterThan(0);
  });

  it("Escape clears the name first, then closes", async () => {
    open();
    await userEvent.type(to(), "sa{Escape}");
    expect(to()).toHaveValue("");
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.type(to(), "{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Escape goes back to the list in a narrow window", async () => {
    const onBack = vi.fn();
    render(
      <NewMessagePane
        conversations={[]}
        previewOf={() => ""}
        onOpen={onOpen}
        onOpenRequest={onOpenRequest}
        onOtherChapters={onOtherChapters}
        onClose={onClose}
        back={{ to: "Messages", onBack }}
      />,
      { wrapper: Queries },
    );
    await userEvent.type(to(), "{Escape}");
    expect(onBack).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("walks what a name found with the arrows, round both ends, and says how many", async () => {
    open([]);
    const on = () =>
      screen.getByRole("option", { selected: true }).textContent ?? "";
    await userEvent.type(to(), "ra");
    expect(screen.getByRole("status")).toHaveTextContent(
      NEW_MESSAGE_WORDS.resultCount(2),
    );
    expect(on()).toContain("Ravi Shah");
    await userEvent.keyboard("{ArrowDown}");
    expect(on()).toContain("Brandon Yee");
    await userEvent.keyboard("{ArrowDown}");
    expect(on()).toContain("Ravi Shah");
    await userEvent.keyboard("{ArrowUp}");
    expect(on()).toContain("Brandon Yee");
    await userEvent.keyboard("{Enter}");
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Brandon Yee"),
      }),
    ).toBeInTheDocument();
  });

  it("shows it is loading while the members are on their way", () => {
    page.roster = { data: undefined, isError: false, isFetching: true };
    open([]);
    expect(
      screen.getByLabelText(NEW_MESSAGE_WORDS.loading),
    ).toBeInTheDocument();
  });

  it.each([
    ["says To is full at the most a group may hold", null, false],
    [
      "says that of the chapter's own to somebody who finds others elsewhere",
      { title: "", line: null, chapters: [], coming: false },
      true,
    ],
  ])("%s", (_, chaptersRow, inChapter) => {
    page.chaptersRow = chaptersRow;
    const many = Array.from({ length: 9 }, (_, i) => `p${i}`);
    page.roster.data = many.map((user_id) => ({
      user_id,
      display_name: `Person ${user_id}`,
    }));
    keepNewMessageDraft("me", "chapter", { to: many, text: "" });
    open([]);
    expect(
      screen.getByText(NEW_MESSAGE_WORDS.full(10, inChapter)),
    ).toBeInTheDocument();
  });

  it("offers nobody until the block list is read, and says so", async () => {
    page.blockStatus = "pending";
    open();
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(screen.getByText(DM_SEARCH_CHECKING_BLOCK_LIST)).toBeInTheDocument();
    // Nobody is listed yet, which isn't nobody matching.
    await userEvent.type(to(), "zzz");
    expect(screen.queryByText(dmSearchNoMatches("zzz"))).toBeNull();
  });

  it("never offers a member you blocked", () => {
    page.blocked = new Set(["ravi"]);
    open();
    expect(options()).not.toContain("Ravi Shah");
  });

  it("says the members didn't load, with a way to try again", async () => {
    page.roster = { data: undefined, isError: true, isFetching: false };
    open();
    expect(screen.getByText(NEW_MESSAGE_MEMBERS_FAILED)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(page.refetchRoster).toHaveBeenCalledOnce();
  });
});

describe("someone at another chapter", () => {
  const KAI = outsidePersonFixture();
  const LEE = outsidePersonFixture({ user_id: "lee", name: "Lee Marsh" });
  /** Someone nobody else can be put beside. */
  const ALONE = outsidePersonFixture({ can_group: false });
  const ROW: OtherChaptersRow = {
    title: BETWEEN_WORDS.otherChapters,
    line: "Westfield University",
    chapters: ["ΔΝΡ", "ΑΘΡ", "ΒΘΩ", "ΚΣΤ", "ΖΗΨ"].map((mark_text, index) => ({
      id: `c${index}`,
      name: `Chapter ${index}`,
      mark_text,
      color: "#6C2D7E",
      kind: "chapter",
      school: { name: "Westfield University" },
    })),
    coming: false,
  };
  const row = () =>
    screen.queryByRole("button", { name: BETWEEN_WORDS.otherChapters });
  beforeEach(() => {
    page.chaptersRow = ROW;
  });

  it("is reached from a row over the people, until a name is typed or someone is picked", async () => {
    open([]);
    await userEvent.click(row()!);
    expect(onOtherChapters).toHaveBeenCalledOnce();
    expect(screen.getByText("Westfield University")).toBeInTheDocument();
    // Three marks, and the rest neither drawn nor counted.
    expect(screen.getByText("ΒΘΩ")).toBeInTheDocument();
    expect(screen.queryByText("ΚΣΤ")).toBeNull();
    expect(screen.queryByText(/^\+\d/)).toBeNull();

    await userEvent.type(to(), "ra");
    expect(row()).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(row()).toBeNull();
  });

  it("holds the row's place while the chapters are read, and has none for whoever can't write to them", () => {
    page.chaptersRow = { ...ROW, chapters: [], line: null, coming: true };
    const { unmount } = open([]);
    expect(
      screen.getByRole("status", { name: BETWEEN_WORDS.chaptersLoading }),
    ).toBeInTheDocument();
    expect(row()).toBeNull();
    unmount();
    page.chaptersRow = null;
    open([]);
    expect(row()).toBeNull();
    expect(screen.queryByRole("status", { name: /chapters/ })).toBeNull();
  });

  it("is found by name after the chapter's own, and picked with the arrows and Enter, alone", async () => {
    page.elsewhere = { people: [ALONE] };
    open([]);
    await userEvent.type(to(), "a");
    const rows = options();
    expect(rows.at(-1)).toBe("Kai ReyesPresident, Delta Nu Rho");
    expect(
      screen.getByRole("group", { name: BETWEEN_WORDS.otherChapters }),
    ).toHaveTextContent("ΔΝΡ");
    // Up from the first goes round to the last.
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Kai Reyes"),
      }),
    ).toBeInTheDocument();
    // Nobody joins them, so there is no box to type a name in.
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(box()).toHaveFocus();
    await userEvent.click(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Kai Reyes"),
      }),
    );
    expect(to()).toHaveValue("");
    expect(to()).toHaveFocus();
    expect(options().length).toBeGreaterThan(1);
  });

  it("keeps the caret in To after one is pressed whom others can be beside", async () => {
    page.elsewhere = { people: [KAI] };
    open([]);
    await userEvent.type(to(), "kai");
    await userEvent.click(screen.getByRole("option", { name: /Kai Reyes/ }));
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Kai Reyes"),
      }),
    ).toBeInTheDocument();
    expect(to()).toHaveValue("");
    expect(to()).toHaveFocus();
  });

  it.each([
    ["Message all", [KAI, LEE], { all: true }],
    ["Message on somebody's card", [KAI], {}],
  ])("gives the message box the caret after %s", (_, people, how) => {
    writeDraftToOutside("me", "chapter", people, how);
    open([]);
    // There is still a box to type another name in.
    expect(to()).toHaveValue("");
    expect(box()).toHaveFocus();
  });

  it("goes in a group with one of the chapter's own and another, picked by name", async () => {
    page.groupIds = ["ravi"];
    page.elsewhere = { people: [KAI, LEE] };
    open([]);
    await userEvent.type(to(), "ravi{Enter}");
    for (const name of ["Kai Reyes", "Lee Marsh"]) {
      await userEvent.type(to(), name.slice(0, 3));
      await userEvent.click(
        screen.getByRole("option", { name: new RegExp(name) }),
      );
      expect(
        screen.getByRole("button", { name: NEW_MESSAGE_WORDS.remove(name) }),
      ).toBeInTheDocument();
    }
    await userEvent.type(box(), "mixer on the 16th?{Enter}");
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("g-new"));
    expect(page.startShared).toHaveBeenCalledExactlyOnceWith({
      people: [
        { user_id: "ravi", chapter_id: "chapter" },
        { user_id: "kai", chapter_id: "delta" },
        { user_id: "lee", chapter_id: "delta" },
      ],
    });
    expect(page.startGroup).not.toHaveBeenCalled();
    expect(takeFirstMessage("g-new", "me")?.text).toBe("mixer on the 16th?");
  });

  it("says which chapter they are from in a conversation already started", async () => {
    // As `useAllChannels` lists it.
    open([
      { ...directFixture("d-kai"), name: KAI.name, member_ids: [KAI.user_id] },
    ] as ChatChannel[]);
    await userEvent.type(to(), "kai");
    expect(
      screen.getByRole("option", { name: /Delta Nu Rho/ }),
    ).toHaveTextContent("last line of d-kai");
  });

  it("stands under Chapters for a council, as on its page", async () => {
    page.council = true;
    page.elsewhere = { people: [KAI] };
    open([]);
    await userEvent.type(to(), "kai");
    expect(
      screen.getByRole("group", { name: BETWEEN_WORDS.chapters }),
    ).toHaveTextContent("Kai Reyes");
  });

  it("says nothing of a list of people that didn't load, to someone written to alone", () => {
    page.roster = { data: undefined, isError: true, isFetching: false };
    keepNewMessageDraft("me", "chapter", { to: [ALONE], text: "" });
    open([]);
    expect(screen.queryByText(NEW_MESSAGE_MEMBERS_FAILED)).toBeNull();
    expect(box()).toHaveFocus();
  });

  it("keeps the chapter's own people when the other chapters can't be searched, and offers another try", async () => {
    const retry = vi.fn();
    page.elsewhere = { failed: true, error: { statusCode: 500 }, retry };
    open([]);
    await userEvent.type(to(), "ravi");
    expect(options()).toEqual(["Ravi Shah"]);
    expect(screen.getByText(BETWEEN_WORDS.peopleFailed)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
    );
    expect(retry).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("group", { name: BETWEEN_WORDS.otherChapters }),
    ).toBeNull();
  });

  it("says nobody matches only once the other chapters have answered too", async () => {
    page.elsewhere = { coming: true };
    const { rerender } = open([]);
    await userEvent.type(to(), "zzz");
    const nobody = dmSearchNoMatches("zzz", "everywhere");
    expect(screen.queryByText(nobody)).toBeNull();
    page.elsewhere = {};
    rerender(
      <NewMessagePane
        conversations={[]}
        previewOf={() => ""}
        onOpen={onOpen}
        onOpenRequest={onOpenRequest}
        onOtherChapters={onOtherChapters}
        onClose={onClose}
      />,
    );
    // Drawn, and said.
    expect(screen.getAllByText(nobody)).toHaveLength(2);
  });

  it("says a first message goes as a request to someone who can only be asked, and holds one too long", async () => {
    const said = () => screen.queryByText(BETWEEN_WORDS.goesAsRequest);
    keepNewMessageDraft("me", "chapter", { to: [KAI], text: "" });
    open([]);
    expect(said()).toBeNull();
    cleanup();
    keepNewMessageDraft("me", "chapter", {
      to: [{ ...KAI, reach: "request", can_group: false }],
      text: "a".repeat(SHARED_REQUEST_MAX_CHARS),
    });
    open([]);
    // Heard as they are picked, too.
    expect(said()!.parentElement).toHaveAttribute("aria-live", "polite");
    const send = () => screen.getByRole("button", { name: /^Send/ });
    expect(send()).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.type(box(), "b");
    expect(send()).toHaveAccessibleDescription(BETWEEN_WORDS.requestTooLong);
    await userEvent.click(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Kai Reyes"),
      }),
    );
    expect(said()).toBeNull();
  });

  it("is written to at the chapter they were found in", async () => {
    keepNewMessageDraft("me", "chapter", { to: [KAI], text: "" });
    open([]);
    expect(box()).toHaveAttribute(
      "placeholder",
      COMPOSER_WORDS.personPlaceholder("Kai Reyes"),
    );
    await userEvent.type(box(), "want to plan a mixer{Enter}");
    expect(page.startDirect).toHaveBeenCalledWith({
      user_id: "kai",
      chapter_id: "delta",
    });
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("d-kai"));
    expect(takeFirstMessage("d-kai", "me")?.text).toBe("want to plan a mixer");
  });
});

describe("sending a new message", () => {
  it("holds Send until someone is picked, and says so on a press", async () => {
    open();
    await userEvent.type(box(), "are you around");
    const send = screen.getByRole("button", { name: COMPOSER_WORDS.send });
    expect(send).toHaveAttribute("aria-disabled", "true");
    expect(send).toHaveAccessibleDescription(NEW_MESSAGE_WORDS.needsSomeone);
    await userEvent.click(send);
    expect(page.startDm).not.toHaveBeenCalled();
    expect(
      screen.getByText(NEW_MESSAGE_WORDS.needsSomeone, { selector: "p" }),
    ).toBeInTheDocument();
  });

  it("starts a direct conversation with one person and hands its words over", async () => {
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    expect(box()).toHaveAttribute("placeholder", "Message Ravi Shah");
    await userEvent.type(box(), "are you around{Enter}");
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("dm-new"));
    expect(page.startDm).toHaveBeenCalledWith({ member_id: "ravi" });
    // Still the kept draft until the conversation has queued the words, so
    // a conversation that never opens, or can't queue them, loses nothing.
    expect(readNewMessageDraft("me", "chapter")).toEqual({
      to: ["ravi"],
      text: "are you around",
    });
    const first = takeFirstMessage("dm-new");
    expect(first?.text).toBe("are you around");
    expect(readNewMessageDraft("me", "chapter").text).toBe("are you around");
    first?.sent();
    expect(readNewMessageDraft("me", "chapter")).toEqual({ to: [], text: "" });
  });

  it("starts a group with several", async () => {
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(to(), "bra{Enter}");
    await userEvent.type(box(), "who can drive{Enter}");
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("group-new"));
    expect(page.startGroup).toHaveBeenCalledWith({
      member_ids: ["ravi", "brandon"],
    });
    expect(takeFirstMessage("group-new")?.text).toBe("who can drive");
  });

  it("writes into the conversation these people already have, never a second one", async () => {
    open();
    for (const name of ["sam", "devin", "ravi"]) {
      await userEvent.type(to(), name);
      // The person, under any conversation the name also finds.
      const people = screen.getByRole("group", {
        name: NEW_MESSAGE_WORDS.people,
      });
      await userEvent.click(within(people).getByRole("option"));
    }
    // It is named before anything is sent.
    expect(options()[0]).toContain("last line of group");
    await userEvent.type(box(), "leaving at six{Enter}");
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("group"));
    expect(page.startGroup).not.toHaveBeenCalled();
    expect(takeFirstMessage("group")?.text).toBe("leaving at six");
  });

  it("holds the box, words and all, while the conversation starts", async () => {
    let answer: (dm: { id: string }) => void = () => undefined;
    page.startDm = vi.fn(
      () => new Promise<{ id: string }>((resolve) => (answer = resolve)),
    );
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(box(), "first{Enter}");
    expect(box()).toHaveValue("first");
    expect(box()).toHaveAttribute("readonly");
    // A second Enter sends nothing more and clears nothing.
    await userEvent.type(box(), " second{Enter}");
    expect(box()).toHaveValue("first");
    expect(page.startDm).toHaveBeenCalledOnce();
    answer({ id: "dm-new" });
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("dm-new"));
    expect(takeFirstMessage("dm-new")?.text).toBe("first");
  });

  it("sends nothing and moves nobody when it was closed while starting", async () => {
    let answer: (dm: { id: string }) => void = () => undefined;
    page.startDm = vi.fn(
      () => new Promise<{ id: string }>((resolve) => (answer = resolve)),
    );
    const pane = open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(box(), "never mind{Enter}");
    pane.unmount();
    answer({ id: "dm-new" });
    await Promise.resolve();
    await Promise.resolve();
    expect(onOpen).not.toHaveBeenCalled();
    expect(takeFirstMessage("dm-new")).toBeNull();
    // What was written is still under the pencil.
    expect(readNewMessageDraft("me", "chapter")).toEqual({
      to: ["ravi"],
      text: "never mind",
    });
  });

  it("keeps the words in the box when the conversation couldn't be started", async () => {
    page.startDm = vi.fn(async () => {
      throw new Error("no");
    });
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(box(), "are you around{Enter}");
    await vi.waitFor(() => expect(toasts.toast).toHaveBeenCalledOnce());
    expect(toasts.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining(NEW_MESSAGE_WORDS.startFailed),
        track: "new-message-pane: error copy",
      }),
    );
    expect(box()).toHaveValue("are you around");
    expect(box()).not.toHaveAttribute("readonly");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("can't start one offline, and says why", async () => {
    page.offline = true;
    open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(box(), "are you around{Enter}");
    expect(page.startDm).not.toHaveBeenCalled();
    expect(
      screen.getByText(NEW_MESSAGE_WORDS.offline, { selector: "p" }),
    ).toBeInTheDocument();
  });
});

describe("a new message left unsent", () => {
  it("comes back once who is signed in is known, and keeps nothing under nobody", async () => {
    page.viewerId = null;
    const early = open([]);
    await userEvent.type(box(), "written early");
    expect(readNewMessageDraft(null, "chapter").text).toBe("");
    early.unmount();

    keepNewMessageDraft("me", "chapter", { to: ["ravi"], text: "hello" });
    const pane = open([]);
    expect(box()).toHaveValue("");
    page.viewerId = "me";
    pane.rerender(
      <NewMessagePane
        conversations={[]}
        previewOf={() => ""}
        onOpen={onOpen}
        onOpenRequest={onOpenRequest}
        onOtherChapters={onOtherChapters}
        onClose={onClose}
      />,
    );
    expect(box()).toHaveValue("hello");
  });

  it("comes back as it was left", async () => {
    const first = open([]);
    await userEvent.type(to(), "ra{Enter}");
    await userEvent.type(box(), "are you");
    first.unmount();
    open([]);
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Ravi Shah"),
      }),
    ).toBeInTheDocument();
    expect(box()).toHaveValue("are you");
  });

  it("drops someone kept who can't be messaged anymore", () => {
    keepNewMessageDraft("me", "chapter", { to: ["ravi", "sam"], text: "" });
    page.blocked = new Set(["ravi"]);
    open([]);
    expect(
      screen.queryByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Ravi Shah"),
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: NEW_MESSAGE_WORDS.remove("Sam Whitlock"),
      }),
    ).toBeInTheDocument();
  });
});
