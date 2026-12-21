import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { SCHEDULE_FIND_TIME_LABEL } from "@repo/chat-core/find-times";
import { REPORTS_PAGE_WORDS } from "@repo/hooks/reports-settings";
import { MORE_CARD_WORDS } from "@repo/validation";
import { resetEmojiChoicesForTests } from "./emoji-choices";
import { MessageRow, type RowKit } from "./message-row";

/**
 * The cards #7590 brought into the new look from today's chat: a sign-up,
 * Find a time, a form, a posted answer, points, hours, a role picker, a
 * recruitment candidate and an announcement, drawn by the message row in
 * place of the card's one line.
 */
const data = vi.hoisted(() => ({
  now: 0,
  permissions: [] as string[] | undefined,
  formResponse: null as unknown,
  serviceEntry: undefined as unknown,
  serviceEntryIds: [] as string[],
  pickable: {
    roles: [] as {
      id: string;
      name: string;
      held: boolean;
      joinable: boolean;
    }[],
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  chapterRoles: [] as unknown[],
  setPicked: vi.fn(),
  candidate: undefined as unknown,
  vote: vi.fn(),
  bid: vi.fn(),
  rushOn: true,
  hold: null as string | null,
  toast: vi.fn(),
  exportRows: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => data.now,
  useMyPermissions: () => ({
    data: data.permissions ? { permissions: data.permissions } : undefined,
  }),
  useCurrentChapter: () => ({ data: { enabled_modules: {} } }),
  useServiceEntry: (id: string) => {
    data.serviceEntryIds.push(id);
    return { data: id ? data.serviceEntry : undefined };
  },
  usePickableRoles: () => data.pickable,
  useRoles: () => ({ data: data.chapterRoles }),
  useSetPickedRole: () => ({ mutateAsync: data.setPicked }),
  useRushCandidate: (id: string | undefined) => ({
    data: id ? data.candidate : undefined,
    isError: false,
  }),
  useVoteRushCandidate: () => ({ mutate: data.vote, isPending: false }),
  useBidRushCandidate: () => ({ mutate: data.bid, isPending: false }),
  // A posted answer's source chips.
  useFetchBackworkResource: () => vi.fn(),
  useMinutesMeetings: () => ({ byId: new Map() }),
}));

// The hours card reads its entry through `@repo/hooks/card-service-entry`,
// which takes these two from their own modules.
// The source chip names points in the chapter's word (#7551).
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
  pointWordsOf: () => ({ point: "point", points: "points" }),
}));
vi.mock("@repo/hooks/use-service-entries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-service-entries")>()),
  useServiceEntry: (id: string) => {
    data.serviceEntryIds.push(id);
    return { data: id ? data.serviceEntry : undefined };
  },
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({
    data: data.permissions ? { permissions: data.permissions } : undefined,
  }),
}));
// The form card's own read, through the route as `useOwnFormResponse` reads
// it, with this file's answers in place of the server's.
vi.mock("@repo/hooks/own-form-response", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  const { fetchOwnFormResponse, formResponseKey } =
    await import("@repo/chat-core/forms");
  const client = {
    GET: async () => ({ data: { response: data.formResponse } }),
  };
  return {
    useOwnFormResponse: (messageId: string, enabled: boolean) =>
      useQuery({
        queryKey: formResponseKey(messageId),
        queryFn: () =>
          fetchOwnFormResponse(
            client as unknown as Parameters<typeof fetchOwnFormResponse>[0],
            messageId,
          ),
        enabled,
      }),
  };
});
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => key !== "rush" || data.rushOn,
    pollsGate: "on",
    retry: vi.fn(),
  }),
  usePaidWriteHold: () => ({ hold: data.hold, loading: false }),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("./message-files", () => ({ MessageFiles: () => null }));
// The sign-up card's Export writes through Reports' own writer (#7590).
vi.mock("../settings/reports-export", () => ({
  exportReportRows: data.exportRows,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  toast: data.toast,
}));

const VIEWER = "viewer-1";
const NOW = new Date(2026, 11, 1, 12, 0);

beforeEach(() => {
  resetEmojiChoicesForTests();
  data.now = NOW.getTime();
  data.permissions = [];
  data.formResponse = null;
  data.serviceEntry = undefined;
  data.serviceEntryIds = [];
  data.pickable = {
    roles: [],
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  };
  data.chapterRoles = [];
  data.setPicked.mockReset();
  data.candidate = undefined;
  data.vote.mockReset();
  data.bid.mockReset();
  data.rushOn = true;
  data.hold = null;
  data.toast.mockReset();
  data.exportRows.mockReset();
  data.exportRows.mockResolvedValue(undefined);
});
afterEach(cleanup);

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "brothers",
    sender_id: "member-2",
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "the card's line",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-11-29T16:02:00Z",
    client_message_id: "client-m1",
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

function draw(entry: ChatMessage, kit: Partial<RowKit> = {}) {
  const act = vi.fn();
  const full: RowKit = {
    viewerId: VIEWER,
    authorOf: () => ({ name: "Elias Brandt", src: null, tint: null }),
    openProfile: null,
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: (id) => `Person ${id}`,
    reactionsOf: (message) => message.reactions,
    menuOf: () => [],
    canReply: true,
    startReply: vi.fn(),
    toggleReaction: vi.fn(),
    canReact: true,
    openThread: null,
    retry: vi.fn(),
    discard: vi.fn(),
    jumpTo: vi.fn(),
    act,
    memberCount: 47,
    ...kit,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <VirtuosoMockContext.Provider
        value={{ viewportHeight: 288, itemHeight: 32 }}
      >
        <div role="list">
          <MessageRow message={entry} startsRun tombstone={false} kit={full} />
        </div>
      </VirtuosoMockContext.Provider>
    </QueryClientProvider>,
  );
  return { act };
}

function claim(userId: string, slotIds: string[], at = "2026-11-30T10:00:00Z") {
  return {
    id: `a-${userId}`,
    message_id: "m1",
    user_id: userId,
    action_type: "signup",
    payload: { slot_ids: slotIds },
    created_at: at,
  };
}

const SIGNUP = {
  title: "Car wash",
  slots: [
    { id: "s1", label: "Friday morning", capacity: 2 },
    { id: "s2", label: "Saturday", capacity: 1 },
  ],
};

describe("the sign-up card", () => {
  it("draws how full it is, each slot with who holds it, and what you hold", () => {
    draw(
      message({
        kind: "signup",
        payload: SIGNUP,
        actions: [
          claim(VIEWER, ["s1"]),
          claim("b", ["s1"]),
          claim("c", ["s2"]),
        ],
      } as Partial<ChatMessage>),
    );
    expect(screen.getByText("Sign-up · Full")).toBeTruthy();
    expect(screen.getByText("Car wash")).toBeTruthy();
    expect(screen.getByText("You and Person b")).toBeTruthy();
    expect(
      screen.getByText("You're signed up for Friday morning"),
    ).toBeTruthy();
    // A full slot the viewer doesn't hold can't be taken.
    const full = screen.getByRole("button", { name: "Full: Saturday" });
    expect((full as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("the card's line")).toBeNull();
  });

  it("takes a slot with a press", async () => {
    const { act } = draw(message({ kind: "signup", payload: SIGNUP }));
    await userEvent.click(
      screen.getByRole("button", { name: "Sign up: Friday morning" }),
    );
    expect(act).toHaveBeenCalledWith(expect.anything(), "signup", {
      slot_ids: ["s1"],
    });
  });

  it("takes nothing once closed, or on a message still sending", () => {
    draw(
      message({
        kind: "signup",
        payload: { ...SIGNUP, closed_at: "2026-11-30T00:00:00Z" },
      }),
    );
    expect(screen.getByText("Sign-up · Closed")).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Sign up: Friday morning",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    cleanup();

    // A card still in the outbox, open, takes nothing either.
    const { act } = draw(
      message({ kind: "signup", payload: SIGNUP, _status: "pending" }),
    );
    const slot = screen.getByRole("button", {
      name: "Sign up: Friday morning",
    }) as HTMLButtonElement;
    expect(slot.disabled).toBe(true);
    slot.click();
    expect(act).not.toHaveBeenCalled();
  });

  it("answers a headcount with Going or Can't make it, and saves a note", async () => {
    const answered = { ...HEADCOUNT_CLAIM, payload: { slot_ids: ["going"] } };
    const { act } = draw(
      message({
        kind: "signup",
        payload: HEADCOUNT,
        actions: [answered],
      } as Partial<ChatMessage>),
    );
    // Going is the viewer's answer; Can't make it moves it there.
    await userEvent.click(
      screen.getByRole("button", { name: "Answer: Can't make it" }),
    );
    expect(act).toHaveBeenLastCalledWith(expect.anything(), "signup", {
      slot_ids: ["not_going"],
    });
    act.mockClear();
    cleanup();

    const second = draw(
      message({
        kind: "signup",
        payload: HEADCOUNT,
        actions: [answered],
      } as Partial<ChatMessage>),
    );
    // Pressing your own answer again takes it back.
    await userEvent.click(
      screen.getByRole("button", { name: "Your answer: Going" }),
    );
    expect(second.act).toHaveBeenLastCalledWith(expect.anything(), "signup", {
      slot_ids: [],
    });
    cleanup();

    const third = draw(
      message({
        kind: "signup",
        payload: HEADCOUNT,
        actions: [answered],
      } as Partial<ChatMessage>),
    );
    await userEvent.click(
      screen.getByRole("button", { name: MORE_CARD_WORDS.addNote }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: MORE_CARD_WORDS.noteLabel }),
      "  Running late  ",
    );
    await userEvent.click(
      screen.getByRole("button", { name: MORE_CARD_WORDS.saveNote }),
    );
    expect(third.act).toHaveBeenLastCalledWith(expect.anything(), "signup", {
      slot_ids: ["going"],
      note: "Running late",
    });
  });

  it("offers no note, and takes no answer, on a closed headcount", () => {
    const { act } = draw(
      message({
        kind: "signup",
        payload: { ...HEADCOUNT, closed_at: "2026-11-30T00:00:00Z" },
        actions: [{ ...HEADCOUNT_CLAIM, payload: { slot_ids: ["going"] } }],
      } as Partial<ChatMessage>),
    );
    expect(
      screen.queryByRole("button", { name: MORE_CARD_WORDS.addNote }),
    ).toBeNull();
    const answer = screen.getByRole("button", {
      name: "Answer: Can't make it",
    }) as HTMLButtonElement;
    expect(answer.disabled).toBe(true);
    answer.click();
    expect(act).not.toHaveBeenCalled();
  });
});

describe("the sign-up card's Export (#7590)", () => {
  const signedUp = (overrides: Partial<ChatMessage> = {}) =>
    message({
      kind: "signup",
      payload: SIGNUP,
      actions: [claim("b", ["s1"]), claim("c", ["s2"])],
      ...overrides,
    } as Partial<ChatMessage>);
  const exportButton = () =>
    screen.queryByRole("button", { name: MORE_CARD_WORDS.exportList });

  it("offers its poster today's three file types, each built from the card's rows", async () => {
    draw(signedUp({ sender_id: VIEWER }));
    await userEvent.click(exportButton()!);
    expect(
      screen.getByRole("menuitem", { name: REPORTS_PAGE_WORDS.xlsx }),
    ).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: REPORTS_PAGE_WORDS.sheets }),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("menuitem", { name: REPORTS_PAGE_WORDS.csv }),
    );
    expect(data.exportRows).toHaveBeenCalledTimes(1);
    const [rows, prefix, format] = data.exportRows.mock.calls[0]!;
    expect(format).toBe("csv");
    expect(prefix).toBe("signup-car-wash");
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).toContain("Person b");
  });

  it("says how many rows it copied for a Google Sheet, and when a copy failed", async () => {
    draw(signedUp({ sender_id: VIEWER }));
    await userEvent.click(exportButton()!);
    await userEvent.click(
      screen.getByRole("menuitem", { name: REPORTS_PAGE_WORDS.sheets }),
    );
    await waitFor(() =>
      expect(data.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: REPORTS_PAGE_WORDS.copied(2),
        }),
      ),
    );
    data.exportRows.mockRejectedValueOnce(new Error("denied"));
    await userEvent.click(exportButton()!);
    await userEvent.click(
      screen.getByRole("menuitem", { name: REPORTS_PAGE_WORDS.sheets }),
    );
    await waitFor(() =>
      expect(data.toast).toHaveBeenLastCalledWith({
        line: REPORTS_PAGE_WORDS.copyFailed,
      }),
    );
  });

  it("is a manager's too, never another member's, and waits for a first sign-up", () => {
    // Another member's card, without `channels:manage`.
    draw(signedUp());
    expect(exportButton()).toBeNull();
    cleanup();

    data.permissions = ["channels:manage"];
    draw(signedUp());
    expect(exportButton()).toBeTruthy();
    cleanup();

    // Nobody has signed up yet: nothing to export.
    draw(message({ kind: "signup", payload: SIGNUP, sender_id: VIEWER }));
    expect(exportButton()).toBeNull();
  });
});

const HEADCOUNT = {
  title: "Formal",
  format: "headcount",
  slots: [
    { id: "going", label: "Going", capacity: null },
    { id: "not_going", label: "Can't make it", capacity: null },
  ],
};
const HEADCOUNT_CLAIM = claim(VIEWER, []);

const FIND_TIME = {
  title: "Exec dinner",
  duration_minutes: 60,
  options: [
    { id: "o1", starts_at: new Date(2026, 11, 3, 19, 0).toISOString() },
    { id: "o2", starts_at: new Date(2026, 11, 4, 19, 0).toISOString() },
  ],
};

describe("the Find a time card", () => {
  it("draws each time with its counts and who said what", () => {
    draw(
      message({
        kind: "find_time",
        payload: FIND_TIME,
        actions: [
          {
            id: "a1",
            message_id: "m1",
            user_id: "b",
            action_type: "availability",
            payload: { answers: { o1: "yes" } },
            created_at: "2026-11-30T10:00:00Z",
          },
        ],
      } as Partial<ChatMessage>),
    );
    expect(screen.getByText("Find a time · No end date")).toBeTruthy();
    expect(screen.getByText("Exec dinner")).toBeTruthy();
    expect(screen.getByText("1 yes")).toBeTruthy();
    expect(screen.getByText("Yes: Person b")).toBeTruthy();
  });

  it("answers a time with a press", async () => {
    const { act } = draw(message({ kind: "find_time", payload: FIND_TIME }));
    const yes = screen.getAllByRole("button", { name: /^Yes for / })[0]!;
    await userEvent.click(yes);
    expect(act).toHaveBeenCalledWith(expect.anything(), "availability", {
      answers: { o1: "yes" },
    });
  });

  it("marks the scheduled time and links to its event", () => {
    draw(
      message({
        kind: "find_time",
        payload: {
          ...FIND_TIME,
          closed_at: "2026-11-30T00:00:00Z",
          scheduled_option_id: "o2",
          event_id: "e9",
        },
      }),
    );
    expect(screen.getByText("Find a time · Scheduled")).toBeTruthy();
    expect(screen.getByText("Scheduled")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "View event" }).getAttribute("href"),
    ).toBe("/events?event=e9");
  });
});

describe("the Find a time card's Schedule (#7590)", () => {
  const MAKES_EVENTS = ["events:create", "members:view"];
  const spoken = /^Schedule /;

  it("offers its poster Schedule on each time, which hands that time over", async () => {
    data.permissions = MAKES_EVENTS;
    const scheduleFindTime = vi.fn();
    const entry = message({
      kind: "find_time",
      payload: FIND_TIME,
      sender_id: VIEWER,
    });
    draw(entry, { scheduleFindTime });
    const buttons = screen.getAllByRole("button", { name: spoken });
    expect(buttons).toHaveLength(2);
    expect(buttons[1]!.textContent).toBe(SCHEDULE_FIND_TIME_LABEL);
    await userEvent.click(buttons[1]!);
    expect(scheduleFindTime).toHaveBeenCalledWith(entry, "o2");
  });

  it("is a manager's who can make events, never a member's or someone who can't", () => {
    const scheduleFindTime = vi.fn();
    // Another member's card.
    data.permissions = MAKES_EVENTS;
    draw(message({ kind: "find_time", payload: FIND_TIME }), {
      scheduleFindTime,
    });
    expect(screen.queryByRole("button", { name: spoken })).toBeNull();
    cleanup();

    // A manager who can make events.
    data.permissions = ["channels:manage", ...MAKES_EVENTS];
    draw(message({ kind: "find_time", payload: FIND_TIME }), {
      scheduleFindTime,
    });
    expect(screen.getAllByRole("button", { name: spoken })).toHaveLength(2);
    cleanup();

    // The poster, whose role can't make events.
    data.permissions = ["events:create"];
    draw(
      message({ kind: "find_time", payload: FIND_TIME, sender_id: VIEWER }),
      { scheduleFindTime },
    );
    expect(screen.queryByRole("button", { name: spoken })).toBeNull();
  });

  it("is gone once a time is scheduled, and where nothing may be answered", () => {
    data.permissions = MAKES_EVENTS;
    const scheduleFindTime = vi.fn();
    draw(
      message({
        kind: "find_time",
        sender_id: VIEWER,
        payload: { ...FIND_TIME, scheduled_option_id: "o2", event_id: "e9" },
      }),
      { scheduleFindTime },
    );
    expect(screen.queryByRole("button", { name: spoken })).toBeNull();
    cleanup();

    draw(
      message({ kind: "find_time", payload: FIND_TIME, sender_id: VIEWER }),
      { scheduleFindTime, act: null },
    );
    expect(screen.queryByRole("button", { name: spoken })).toBeNull();
  });
});

const FORM = {
  title: "Formal RSVP",
  description: "Tell us your plus one.",
  questions: [
    { id: "q1", type: "short_answer", title: "Name" },
    { id: "q2", type: "paragraph", title: "Notes" },
  ],
};

describe("the form card", () => {
  it("draws its title, how many questions and when it closes, with no buttons", () => {
    draw(message({ kind: "form", payload: FORM }));
    expect(screen.getByText("Form")).toBeTruthy();
    expect(screen.getByText("Formal RSVP")).toBeTruthy();
    expect(screen.getByText("2 questions")).toBeTruthy();
    expect(screen.queryByText("You answered")).toBeNull();
  });

  it("says you answered once your answers are read, and Closed once closed", async () => {
    data.formResponse = { answers: {} };
    draw(
      message({
        kind: "form",
        payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" },
      }),
    );
    expect(screen.getByText("2 questions · Closed")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("You answered")).toBeTruthy());
  });

  it("opens the form, and its Responses for the member who posted it", async () => {
    const openForm = vi.fn();
    const entry = message({ kind: "form", payload: FORM, sender_id: VIEWER });
    draw(entry, { openForm });
    const fill = await screen.findByRole("button", { name: "Fill out" });
    await userEvent.click(fill);
    await userEvent.click(screen.getByRole("button", { name: "Responses" }));
    expect(openForm.mock.calls).toEqual([
      [entry, "fill"],
      [entry, "responses"],
    ]);
  });

  it("shows a member no Responses, and holds Fill out where nothing is answered", async () => {
    draw(message({ kind: "form", payload: FORM }), {
      openForm: vi.fn(),
      act: null,
    });
    const fill = await screen.findByRole("button", { name: "Fill out" });
    expect(fill.getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByRole("button", { name: "Responses" })).toBeNull();
  });
});

describe("a posted answer", () => {
  it("names who asked, their question, then the answer and its sources", async () => {
    draw(
      message({
        kind: "ask_answer",
        content: "Chapter meeting is Sunday at 7.",
        payload: {
          v: 1,
          ask_id: "ask-1",
          asked_by: "sam",
          question: "When is chapter meeting?",
          citations: [],
          sources: [
            {
              kind: "points",
              title: "Your points",
              detail: null,
              date: null,
              target: null,
              own: true,
            },
          ],
        },
      }),
    );
    expect(screen.getByText("Person sam asked Frapp")).toBeTruthy();
    expect(screen.getByText("When is chapter meeting?")).toBeTruthy();
    expect(screen.getByText("Chapter meeting is Sunday at 7.")).toBeTruthy();
    expect(screen.queryByText("Person sam's points")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /1 source$/ }));
    expect(screen.getByText("Person sam's points")).toBeTruthy();
  });
});

describe("the points card", () => {
  it("says who granted how many to whom, and why", () => {
    draw(
      message({
        kind: "points",
        payload: {
          actor_name: "Sam Abernathy",
          recipient_name: "Jordan Ellis",
          amount: -3,
          category: "FINE",
          reason: "Late to chapter",
        },
      }),
    );
    expect(screen.getByText("Points")).toBeTruthy();
    expect(screen.getByText("−3 points").className).toContain("fr:text-bad");
    expect(screen.getByText("Jordan Ellis")).toBeTruthy();
    expect(screen.getByText(/Late to chapter/)).toBeTruthy();
  });
});

const HOURS = {
  entry_id: "h1",
  user_id: VIEWER,
  user_name: "Devin Okafor",
  duration_minutes: 120,
  description: "Food bank",
  date: "2026-11-14",
};

describe("the hours card", () => {
  it("draws who logged how long and when, with its status as it is now", () => {
    data.permissions = ["members:view"];
    data.serviceEntry = { id: "h1", status: "APPROVED" };
    draw(message({ kind: "hours", payload: HOURS }));
    expect(screen.getByText("Service hours · Approved")).toBeTruthy();
    expect(screen.getByText("Devin Okafor")).toBeTruthy();
    expect(screen.getByText(/Food bank/)).toBeTruthy();
  });

  it("reads no entry, and draws no status, for someone who can't read it", () => {
    draw(message({ kind: "hours", payload: { ...HOURS, user_id: "other" } }));
    expect(screen.getByText("Service hours")).toBeTruthy();
    expect(data.serviceEntryIds.every((id) => id === "")).toBe(true);
  });
});

describe("the role picker card", () => {
  const PICKER = { title: "Pick your interests", role_ids: ["r1", "r2", "r3"] };

  it("offers Join, Leave, or says a role is closed", () => {
    data.pickable.roles = [
      { id: "r1", name: "Intramurals", held: false, joinable: true },
      { id: "r2", name: "Philanthropy", held: true, joinable: true },
    ];
    data.chapterRoles = [{ id: "r3", name: "Social" }];
    draw(message({ kind: "role_picker", payload: PICKER }));
    expect(screen.getByText("Role picker")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Join Intramurals" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Leave Philanthropy" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Closed. An officer can add or remove it."),
    ).toBeTruthy();
  });

  it("joins a role with a press, and says why a refused press failed", async () => {
    data.pickable.roles = [
      { id: "r1", name: "Intramurals", held: false, joinable: true },
    ];
    data.setPicked.mockRejectedValueOnce(new Error("boom"));
    draw(message({ kind: "role_picker", payload: PICKER }));
    await userEvent.click(
      screen.getByRole("button", { name: "Join Intramurals" }),
    );
    expect(data.setPicked).toHaveBeenCalledWith({ id: "r1", join: true });
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
  });

  it("waits for the viewer's own roles before offering a button", () => {
    data.pickable.heldKnown = false;
    draw(message({ kind: "role_picker", payload: PICKER }));
    expect(screen.getByText("Loading roles…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Join / })).toBeNull();
  });
});

const RUSH = {
  candidate_id: "c1",
  display_name: "Jordan Ellis",
  added_by_name: "Sam Abernathy",
};

describe("the recruitment card", () => {
  beforeEach(() => {
    data.permissions = [
      "members:view",
      "rush:view",
      "rush:vote",
      "rush:bid",
      "rush:view_results",
    ];
  });

  it("draws the candidate, who added them, the votes and where the bid stands", () => {
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      vote_count: 3,
      viewer_has_voted: true,
      bid_status: "none",
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.getByText("Rush · Open")).toBeTruthy();
    expect(screen.getByText("Jordan Ellis")).toBeTruthy();
    expect(
      screen.getByText("added by Sam Abernathy · 3 votes · you voted"),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Voted" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("says an interest-form card came from the form, not a member (#5985)", () => {
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      vote_count: 3,
      viewer_has_voted: false,
      bid_status: "none",
      bid_state: "none",
    };
    draw(
      message({
        kind: "rush",
        payload: {
          candidate_id: "c1",
          display_name: "Jordan Ellis",
          stage: "new",
          from_interest_form: true,
        },
      }),
    );
    expect(screen.getByText("From interest form · 3 votes")).toBeTruthy();
    expect(screen.queryByText(/added by/)).toBeNull();
  });

  it("keeps a deleted PNM's card as Withdrawn prospect, Closed, with no Vote or Extend bid (#5985)", () => {
    // A namesake link left the card on a hand-added prospect, who keeps the
    // name a member typed; deleting the PNM's information rewrote the card.
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      vote_count: 0,
      viewer_has_voted: false,
      bid_status: "none",
      bid_state: "none",
      stage: "closed",
      closed_reason: "deleted_info",
    };
    draw(
      message({
        kind: "rush",
        payload: {
          candidate_id: "c1",
          display_name: "Withdrawn prospect",
          stage: "new",
          from_interest_form: true,
        },
      }),
    );
    expect(screen.getByText("Withdrawn prospect")).toBeTruthy();
    expect(screen.queryByText("Jordan Ellis")).toBeNull();
    expect(screen.getByText("Rush · Closed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Vote" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Extend bid" })).toBeNull();
  });

  it("votes and extends a bid with a press", async () => {
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      vote_count: 0,
      viewer_has_voted: false,
      bid_status: "none",
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH }));
    await userEvent.click(screen.getByRole("button", { name: "Vote" }));
    expect(data.vote).toHaveBeenCalledWith("c1", expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Extend bid" }));
    expect(data.bid).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("offers nothing while Recruitment is off, and holds a lapsed chapter's press", async () => {
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      vote_count: 0,
      viewer_has_voted: false,
      bid_status: "none",
      bid_state: "none",
    };
    data.rushOn = false;
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.queryByRole("button", { name: "Vote" })).toBeNull();
    cleanup();

    data.rushOn = true;
    data.hold = "Payment past due";
    draw(message({ kind: "rush", payload: RUSH }));
    await userEvent.click(screen.getByRole("button", { name: "Vote" }));
    expect(data.vote).not.toHaveBeenCalled();
  });
});

describe("the announcement card", () => {
  it("draws Announcement over its words, once", () => {
    draw(
      message({
        kind: "announcement",
        content: "Chapter is **moved** to Monday.",
        payload: { body: "Chapter is **moved** to Monday." },
      }),
    );
    expect(screen.getByText("Announcement")).toBeTruthy();
    expect(screen.getByText("moved").tagName).toBe("STRONG");
    expect(screen.getAllByText(/Chapter is/)).toHaveLength(1);
  });
});
