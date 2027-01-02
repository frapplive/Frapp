import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { FIND_TIME_CARD_WORDS } from "@repo/chat-core/find-time-card";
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
  rushOn: true,
  toast: vi.fn(),
  exportRows: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => data.now,
  useMyPermissions: () => ({
    data: data.permissions ? { permissions: data.permissions } : undefined,
  }),
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", enabled_modules: {} },
  }),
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
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("./message-files", () => ({ MessageAttachments: () => null }));
// The sign-up card's Export writes through Reports' own writer (#7590).
vi.mock("../settings/reports-export", () => ({
  exportReportRows: data.exportRows,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(data.toast),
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
  data.rushOn = true;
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
    replay: null,
    jumpTo: vi.fn(),
    act,
    readerIds: Array.from({ length: 47 }, (_, index) => `r${index}`),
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
    const faint = (slot: string) =>
      screen.getByText(slot).className.includes("label--gone-yes");
    expect(["Friday morning", "Saturday"].map(faint)).toEqual([false, true]);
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
      expect(data.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          line: REPORTS_PAGE_WORDS.copyFailed,
          tone: "error",
        }),
      ),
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

/** Each member's answers to the card's times. */
const answers = (said: Record<string, Record<string, string>>) =>
  Object.entries(said).map(([userId, payload]) => ({
    id: `a-${userId}`,
    message_id: "m1",
    user_id: userId,
    action_type: "availability",
    payload: { answers: payload },
    created_at: "2026-11-30T10:00:00Z",
  })) as unknown as ChatMessage["actions"];

describe("the Find a time card", () => {
  const MAKES_EVENTS = ["events:create", "members:view"];
  const HERE = [VIEWER, "b", "c", "d"];
  const card = (overrides: Partial<ChatMessage> = {}) =>
    message({ kind: "find_time", payload: FIND_TIME, ...overrides });
  const time = (day: string) =>
    screen.getByRole("button", { name: new RegExp(`^${day}`) });

  it("draws a short row for each time, its bar out of everyone here", () => {
    draw(card({ actions: answers({ b: { o1: "yes" }, c: { o1: "maybe" } }) }), {
      readerIds: HERE,
    });
    expect(screen.getByText("Find a time")).toBeTruthy();
    expect(screen.getByText("Exec dinner")).toBeTruthy();
    expect(time("Thursday, December 3").textContent).toContain(
      "7 PM · 1 yes, 1 if needed",
    );
    expect(time("Friday, December 4").textContent).toContain("No answers yet");
    expect(screen.getByText("2 of 4 answered · No end date")).toBeTruthy();
    const bar = time("Thursday, December 3").querySelector(".ui-progress-bar")!;
    expect(
      [...bar.children].map((fill) => (fill as HTMLElement).style.width),
    ).toEqual(["25%", "25%"]);
    // Who said what waits for a press.
    expect(screen.queryByText(/Person b/)).toBeNull();
  });

  it("opens a time to who said what, and who hasn't", async () => {
    draw(card({ actions: answers({ b: { o1: "yes" }, c: { o1: "no" } }) }), {
      readerIds: HERE,
    });
    const row = time("Thursday, December 3");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    const said = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect([...said.children].map((line) => line.textContent)).toEqual([
      "Yes: Person b",
      "No: Person c",
      "No answer yet: You and Person d",
    ]);
    await userEvent.click(row);
    expect(screen.queryByText(/Person b/)).toBeNull();
  });

  it("answers a time with a press, and holds the viewer's own", async () => {
    const { act } = draw(
      card({ actions: answers({ [VIEWER]: { o1: "maybe" } }) }),
    );
    const held = screen
      .getAllByRole("button", { pressed: true })
      .map((button) => button.getAttribute("aria-label"));
    expect(held).toEqual([
      "If needed for Thursday, December 3 · 7:00 – 8:00 PM",
    ]);
    await userEvent.click(
      screen.getAllByRole("button", { name: /^Yes for / })[1]!,
    );
    expect(act).toHaveBeenCalledWith(expect.anything(), "availability", {
      answers: { o1: "maybe", o2: "yes" },
    });
  });

  it("takes no answer once it has closed, and still opens a time", async () => {
    draw(
      card({ payload: { ...FIND_TIME, closed_at: "2026-11-30T00:00:00Z" } }),
    );
    for (const button of screen.getAllByRole("button", { name: / for / })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByText("No one answered · Closed")).toBeTruthy();
    await userEvent.click(time("Friday, December 4"));
    expect(time("Friday, December 4").getAttribute("aria-expanded")).toBe(
      "true",
    );
  });

  it("folds to its event once one is made", () => {
    draw(
      card({
        actions: answers({ b: { o2: "yes" }, c: { o2: "yes" } }),
        payload: {
          ...FIND_TIME,
          closed_at: "2026-11-30T00:00:00Z",
          scheduled_option_id: "o2",
          event_id: "e9",
        },
      }),
    );
    expect(screen.getByText("Find a time · Scheduled")).toBeTruthy();
    expect(
      screen.getByText("Friday, December 4 · 7:00 – 8:00 PM"),
    ).toBeTruthy();
    expect(screen.getByText("2 yes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: / for / })).toBeNull();
    expect(
      screen.getByRole("link", { name: "View event" }).getAttribute("href"),
    ).toBe("/events?event=e9");
  });

  describe("making the event by hand (#7590, #9181)", () => {
    const CLOSED = { ...FIND_TIME, closed_at: "2026-11-30T00:00:00Z" };
    const make = () =>
      screen.queryByRole("button", { name: FIND_TIME_CARD_WORDS.make });

    it("offers its poster an opened time, which hands that time over", async () => {
      data.permissions = MAKES_EVENTS;
      const scheduleFindTime = vi.fn();
      const entry = card({ sender_id: VIEWER });
      draw(entry, { scheduleFindTime });
      const now = { name: FIND_TIME_CARD_WORDS.makeNow };
      expect(screen.queryByRole("button", now)).toBeNull();
      await userEvent.click(time("Friday, December 4"));
      await userEvent.click(screen.getByRole("button", now));
      expect(scheduleFindTime).toHaveBeenCalledWith(entry, "o2");
    });

    it("asks its poster once answers are in, at the time that won", async () => {
      data.permissions = MAKES_EVENTS;
      const scheduleFindTime = vi.fn();
      const entry = card({
        sender_id: VIEWER,
        payload: { ...CLOSED, on_end: "ask" },
        actions: answers({ b: { o1: "yes", o2: "yes" }, c: { o2: "yes" } }),
      });
      draw(entry, { scheduleFindTime });
      await userEvent.click(make()!);
      expect(scheduleFindTime).toHaveBeenCalledWith(entry, "o2");
    });

    it("has them pick between times that tied", async () => {
      data.permissions = MAKES_EVENTS;
      const scheduleFindTime = vi.fn();
      const entry = card({
        sender_id: VIEWER,
        payload: { ...CLOSED, on_end: "make", ended_at: CLOSED.closed_at },
        actions: answers({ b: { o1: "yes" }, c: { o2: "yes" } }),
      });
      draw(entry, { scheduleFindTime });
      expect(make()).toBeNull();
      expect(screen.getByText(/2 times tied$/)).toBeTruthy();
      await userEvent.click(screen.getByText("7 PM on Thursday, December 3"));
      expect(scheduleFindTime).toHaveBeenCalledWith(entry, "o1");
    });

    it("asks nobody else, and nobody who can't make events", () => {
      const scheduleFindTime = vi.fn();
      const closed = {
        payload: CLOSED,
        actions: answers({ b: { o1: "yes" } }),
      };
      data.permissions = MAKES_EVENTS;
      draw(card(closed), { scheduleFindTime });
      expect(make()).toBeNull();
      cleanup();

      data.permissions = ["events:create"];
      draw(card({ ...closed, sender_id: VIEWER }), { scheduleFindTime });
      expect(make()).toBeNull();
      cleanup();

      // Where nothing may be answered, and where nothing opens New event.
      data.permissions = MAKES_EVENTS;
      draw(card({ ...closed, sender_id: VIEWER }), {
        scheduleFindTime,
        act: null,
      });
      expect(make()).toBeNull();
      cleanup();
      draw(card({ ...closed, sender_id: VIEWER }));
      expect(make()).toBeNull();
    });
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
    expect(screen.getByText("Form · Closed")).toBeTruthy();
    expect(screen.getByText("2 questions")).toBeTruthy();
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
    expect(screen.getByText("−3 points").className).toContain("--ink-bad");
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
    const type = screen.getByText("Approved").parentElement;
    expect(type?.textContent).toBe("Service hours · Approved");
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
    await vi.waitFor(() =>
      expect(data.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: expect.any(String) }),
      ),
    );
  });

  it("waits for the viewer's own roles before offering a button", () => {
    data.pickable.heldKnown = false;
    draw(message({ kind: "role_picker", payload: PICKER }));
    expect(screen.getByRole("status", { name: "Loading roles…" })).toBeTruthy();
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
    data.permissions = ["members:view", "rush:view", "rush:vote", "rush:bid"];
    data.candidate = {
      id: "c1",
      display_name: "Jordan Ellis",
      bid_state: "none",
    };
  });

  it("draws the candidate, who added them and where the bid stands, and opens the prospect", () => {
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.getByText("Rush · Open")).toBeTruthy();
    expect(screen.getByText("Jordan Ellis")).toBeTruthy();
    expect(screen.getByText("Added by Sam Abernathy")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /vote|bid/i })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Open prospect" }).getAttribute("href"),
    ).toBe("/rush?prospect=c1");
  });

  it.each([
    ["extended", "Rush · Bid given"],
    ["accepted", "Rush · Joined"],
    ["declined", "Rush · Said no"],
  ])("says where they stand when the bid is %s", (bid_state, line) => {
    data.candidate = { id: "c1", display_name: "Jordan Ellis", bid_state };
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.getByText(line)).toBeTruthy();
  });

  it("draws nothing live for a viewer who can't open Recruitment", () => {
    data.permissions = ["members:view"];
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.getByText("Rush")).toBeTruthy();
    expect(screen.getByText("Jordan Ellis")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open prospect" })).toBeNull();
  });

  it("offers no link while Recruitment is off", () => {
    data.rushOn = false;
    draw(message({ kind: "rush", payload: RUSH }));
    expect(screen.queryByRole("link", { name: "Open prospect" })).toBeNull();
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
