import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesReadersDto,
  MinutesReadersPicker,
} from "@repo/hooks/minutes-readers";
import {
  EMPTY_MEETING_CONTENT,
  MINUTES_READERS_COPY,
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  type MeetingContent,
} from "@repo/validation";
import { EventsPlace } from "../events/events-place";
import { accessPath } from "../resources/resource-paths";

/**
 * Minutes on a page of their own, to write (3B6, #7288), at
 * `/events?minutes=<id>`, over the real `useMinutesEditor` with the API's reads and writes stood in:
 * a draft saves itself once typing rests and says when, Post saves and
 * posts and goes to the meeting, a refused save keeps the typing and offers
 * their version, and posted minutes keep Cancel and Save. The hook's own
 * rules are `minutes-editor.hook.spec.tsx` in `@repo/hooks`.
 */

const state = vi.hoisted(() => ({
  meeting: undefined as Record<string, unknown> | undefined,
  error: null as unknown,
  refetch: vi.fn(),
  routerReplace: vi.fn(),
  update: vi.fn(),
  post: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  closeTo: vi.fn(),
  routerPush: vi.fn(),
  goBack: vi.fn(),
  toast: vi.fn(),
  params: new URLSearchParams("minutes=m1"),
  /** Where the minutes were opened from (`useOpenedFrom`). */
  from: null as null | Record<string, unknown>,
}));
/** Whether the open chapter is chat only (#8877). */
const plan = vi.hoisted(() => ({ chatOnly: false }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => plan.chatOnly,
  useReadOnlyNotice: () =>
    plan.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("../shell/place-address", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../shell/place-address")>()),
  useOpenedFrom: () => state.from,
}));

// The head's in-place editing is `event-page.spec.tsx`'s; it reads nothing
// here, so the page draws the head as a member reads it.
vi.mock("@repo/hooks/event-head-edit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-head-edit")>()),
  useEventHeadEdit: () => ({
    ready: false,
    draft: null,
    problem: null,
    pending: null,
    asking: null,
    save: async () => false,
    answer: () => undefined,
    cancel: () => undefined,
    clearProblem: () => undefined,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.routerPush, replace: state.routerReplace }),
  useSearchParams: () => state.params,
}));
vi.mock("@/lib/address/address", () => ({
  closeToAddress: state.closeTo,
  closeAddress: vi.fn(),
  pushAddress: vi.fn(),
  replaceAddress: vi.fn(),
  pushAddressHref: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../calendar/calendar-page", () => ({
  CalendarPage: () => <p>Calendar page</p>,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",
}));
vi.mock("@repo/hooks/use-meetings", () => ({
  useMeeting: () => ({
    data: state.meeting,
    error: state.error,
    isError: state.error !== null,
    isFetching: false,
    refetch: state.refetch,
  }),
  useUpdateMeeting: () => ({ mutateAsync: state.update }),
  usePostMeeting: () => ({ mutateAsync: state.post }),
  useDeleteMeeting: () => ({ mutateAsync: state.remove, isPending: false }),
  useRestoreMeeting: () => ({ mutateAsync: state.restore }),
  useLinkMeetingEvent: () => ({ mutateAsync: vi.fn() }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: vi.fn() }),
}));
// Its popover is `link-meeting.spec.tsx`'s.
vi.mock("./link-meeting", () => ({ LinkMeeting: () => <p>Link button</p> }));
// The color its meeting's ticket takes: `minutes-ticket.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-ticket", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-ticket")>();
  return {
    ...real,
    useMinutesTicket: (meeting: Parameters<typeof real.minutesTicketOf>[0]) =>
      real.minutesTicketOf(
        meeting,
        { event_timing: "timed", event_start_date: null, event_end_date: null },
        "sky",
        new Date(2026, 10, 30),
      ),
  };
});
// Who can read them (#7891): the server's answer stood in, read through the
// real view; a tick goes through the editor's own `saveReaders`, so a draft's
// change is the minutes' PATCH with `readers_added`. The hook's own rules
// are `minutes-readers.spec.ts` in `@repo/hooks`.
const readers = vi.hoisted(() => ({
  dto: null as unknown,
  canEditFolder: false,
  read: vi.fn(),
  /** A tick's answer in place of the editor's save, when set. */
  toggle: null as null | ((entry: string) => Promise<string | null>),
}));
vi.mock("@repo/hooks/minutes-readers", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/minutes-readers")>();
  return {
    ...actual,
    useMinutesReadersPicker: (
      meeting: { id: string; status: string },
      saveReaders?: (list: string[] | null) => Promise<boolean>,
    ): MinutesReadersPicker => {
      readers.read(meeting.status, !!saveReaders);
      const view = actual.minutesReadersView(readers.dto as MinutesReadersDto);
      return {
        status: "ready",
        view,
        error: null,
        retry: () => {},
        canChange: !!saveReaders,
        canEditFolder: readers.canEditFolder,
        row: null,
        resources: null,
        canMove: false,
        saving: false,
        toggle: async (entry) => {
          if (readers.toggle) return readers.toggle(entry);
          // A refusal the save throws reads as the hook's fallback here;
          // the API's own words are the hook's spec's.
          try {
            return saveReaders &&
              (await saveReaders(actual.toggledReaders(view.added, entry)))
              ? null
              : MINUTES_READERS_COPY.cantSave;
          } catch {
            return MINUTES_READERS_COPY.cantSave;
          }
        },
      };
    },
  };
});

function readersDto(): MinutesReadersDto {
  return {
    folder: { id: "f-minutes", name: "Minutes / Chapter Meeting" },
    folder_open_to_everyone: false,
    readers_added: null,
    total: 35,
    leaves_out: false,
    groups: [
      {
        entry: "role:actives",
        label: "Actives",
        count: 34,
        state: "on_folder",
      },
      { entry: "tier:top", label: "President", count: 1, state: "always" },
      {
        entry: "role:new",
        label: "New members",
        count: 9,
        state: "invited_off",
      },
      { entry: "role:alumni", label: "Alumni", count: 0, state: "not_invited" },
    ],
  };
}

const TESS = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
// The people finder's lines (3A9's `useWhoChoices`), as the who chip opens it.
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u2", display_name: "Devin Okafor", role_ids: [] },
      {
        user_id: "11111111-1111-4111-8111-111111111111",
        display_name: "Tess Vaughn",
        role_ids: [],
      },
      {
        user_id: "22222222-2222-4222-8222-222222222222",
        display_name: "Sam Whitlock",
        role_ids: [],
      },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [
      { kind: "person", id: "u2", name: "Devin Okafor" },
      { kind: "person", id: TESS, name: "Tess Vaughn" },
      { kind: "person", id: SAM, name: "Sam Whitlock" },
    ],
    memberCount: 3,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
}));
const roster = vi.hoisted(() => ({
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Devin Okafor" },
    nameFor: (id: string) =>
      ({
        u2: "Devin Okafor",
        "11111111-1111-4111-8111-111111111111": "Tess Vaughn",
        "22222222-2222-4222-8222-222222222222": "Sam Whitlock",
      })[id] ?? "Elias Brandt",
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // `/events` reads who may open its forms (#7008); none opens here.
  useMyPermissions: () => ({ data: { permissions: [] } }),
  useViewerUserId: () => "u1",
  ...roster,
}));
// The same names, as the shared writing model reads them.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  ...roster,
}));

function minutes(overrides: Record<string, unknown> = {}) {
  return {
    id: "m1",
    event_id: "e1",
    event_name: "Chapter",
    event_start_time: "2026-11-29T23:48:00.000Z",
    event_end_time: "2026-11-30T00:48:00.000Z",
    status: "draft",
    can_edit: true,
    meeting_type: "chapter",
    other_label: null,
    created_by: "u1",
    posted_by: null,
    posted_at: null,
    updated_at: "2026-11-29T22:00:00.000Z",
    content: {
      ...EMPTY_MEETING_CONTENT,
      tldr: "Formal moves to Saturday, February 20.",
      decisions: [
        {
          text: "Three people on each kitchen crew",
          vote: { for: 31, against: 5, abstain: 0 },
        },
      ],
    } satisfies MeetingContent,
    ...overrides,
  };
}

beforeEach(() => {
  plan.chatOnly = false;
});

beforeEach(() => {
  readers.dto = readersDto();
  readers.canEditFolder = false;
  readers.read.mockReset();
  readers.toggle = null;
  state.meeting = minutes();
  state.error = null;
  state.params = new URLSearchParams("minutes=m1");
  state.refetch = vi.fn();
  state.update = vi.fn(async ({ body }: { body: { content: unknown } }) =>
    minutes({ updated_at: "2026-11-29T22:05:00.000Z", content: body.content }),
  );
  state.post = vi.fn(async () =>
    minutes({ status: "posted", updated_at: "2026-11-29T22:06:00.000Z" }),
  );
  state.closeTo.mockReset();
  state.remove = vi.fn(async () => {});
  state.routerPush.mockReset();
  state.goBack.mockReset();
  state.from = null;
  state.toast.mockReset();
});
afterEach(cleanup);

const decisionField = () =>
  screen.getByRole("textbox", { name: MINUTES_EDITOR_COPY.decision.label(1) });

describe("writing minutes by hand", () => {
  it("keeps the minutes' ⋯ in the header: details, the link, the event, then Delete minutes asked first (#7897)", async () => {
    state.meeting = minutes({ can_delete: true });
    const user = userEvent.setup();
    render(<EventsPlace />);
    await user.click(screen.getByRole("button", { name: /^More for/ }));
    const rows = screen
      .getAllByRole("menuitem")
      .map((row) => row.textContent?.trim());
    expect(rows).toEqual([
      "Edit details",
      "Copy link",
      "Open event",
      "Delete minutes",
    ]);
    await user.click(screen.getByRole("menuitem", { name: /Delete minutes/ }));
    // Pressed on the way past, Delete does nothing: its box comes first.
    const commit = screen.getByRole("button", { name: /^Delete minutes/ });
    await user.click(commit);
    expect(state.remove).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("checkbox", { name: "Delete them for everyone" }),
    );
    await user.click(commit);
    expect(state.remove).toHaveBeenCalledWith("m1");
    await waitFor(() =>
      expect(state.closeTo).toHaveBeenCalledWith("/events?event=e1"),
    );
  });

  it("asks for the box again each time Delete minutes is asked", async () => {
    state.meeting = minutes({ can_delete: true });
    const user = userEvent.setup();
    render(<EventsPlace />);
    const ask = async () => {
      await user.click(screen.getByRole("button", { name: /^More for/ }));
      await user.click(
        screen.getByRole("menuitem", { name: /Delete minutes/ }),
      );
      return screen.getByRole("checkbox", { name: "Delete them for everyone" });
    };
    await user.click(await ask());
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await ask()).not.toBeChecked();
  });

  it("offers no Delete minutes to a writer the API wouldn't let delete them", async () => {
    const user = userEvent.setup();
    render(<EventsPlace />);
    await user.click(screen.getByRole("button", { name: /^More for/ }));
    expect(
      screen.queryByRole("menuitem", { name: /Delete minutes/ }),
    ).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Edit details/ })).toBeTruthy();
  });

  it("draws the draft top to bottom in the order members read it", () => {
    render(<EventsPlace />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter" }),
    ).toBeTruthy();
    expect(screen.getByText(/^Sunday at /)).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(
      (
        screen.getAllByRole("textbox", {
          name: "In short",
        })[0] as HTMLTextAreaElement
      ).value,
    ).toBe("Formal moves to Saturday, February 20.");
    expect((decisionField() as HTMLInputElement).value).toBe(
      "Three people on each kitchen crew",
    );
    expect(screen.getByText("Passed 31 to 5")).toBeTruthy();
    // Parts with nothing in them are a row with Add until they are wanted.
    expect(screen.getByRole("button", { name: "Add to Tabled" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add to Announcements" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add to Discussion" }),
    ).toBeTruthy();
  });

  it("saves itself once typing rests, and says when", async () => {
    render(<EventsPlace />);
    await userEvent.type(decisionField(), "!");
    expect(state.update).not.toHaveBeenCalled();
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    const body = state.update.mock.calls[0]?.[0].body;
    expect(body.expected_updated_at).toBe("2026-11-29T22:00:00.000Z");
    expect(body.content.decisions[0].text).toBe(
      "Three people on each kitchen crew!",
    );
    await waitFor(() =>
      expect(screen.getByText(/^Draft · Saved at /)).toBeTruthy(),
    );
  });

  it("writes In short, Announcements and Discussion where they stand, each open for typing off its Add", async () => {
    const { addTo, announcements, discussion, inShort } =
      MINUTES_PAGE_EDITOR_COPY;
    render(<EventsPlace />);
    await userEvent.type(screen.getByRole("textbox", { name: inShort }), "!");
    for (const [part, words] of [
      [announcements, "Dues are Friday."],
      [discussion, "Parking came up."],
    ] as const) {
      await userEvent.click(screen.getByRole("button", { name: addTo(part) }));
      const box = screen.getByRole("textbox", { name: part });
      expect(document.activeElement).toBe(box);
      await userEvent.type(box, words);
    }
    await waitFor(
      () =>
        expect(state.update.mock.lastCall?.[0].body.content).toMatchObject({
          tldr: "Formal moves to Saturday, February 20.!",
          announcements: "Dues are Friday.",
          discussion_log: "Parking came up.",
        }),
      { timeout: 3000 },
    );
  });

  it("keeps a section to type in again after its words are cleared", async () => {
    const { addTo, announcements } = MINUTES_PAGE_EDITOR_COPY;
    state.meeting = minutes({
      content: { ...EMPTY_MEETING_CONTENT, announcements: "Dues" },
    });
    render(<EventsPlace />);
    const box = () => screen.getByRole("textbox", { name: announcements });
    await userEvent.clear(box());
    expect((box() as HTMLTextAreaElement).value).toBe("");
    expect(
      screen.queryByRole("button", { name: addTo(announcements) }),
    ).toBeNull();
  });

  it("counts a decision's vote beside it", async () => {
    const { decision } = MINUTES_EDITOR_COPY;
    render(<EventsPlace />);
    await userEvent.click(
      screen.getByRole("button", {
        name: `${MINUTES_PAGE_EDITOR_COPY.vote}, Passed 31 to 5`,
      }),
    );
    const against = screen.getByLabelText(decision.against);
    await userEvent.clear(against);
    await userEvent.type(against, "40");
    expect(screen.getByText("Didn't pass, 31 to 40")).toBeTruthy();
  });

  it("adds a task with who and when, and removes a decision", async () => {
    render(<EventsPlace />);
    await userEvent.click(screen.getByRole("button", { name: "Add a task" }));
    const task = screen.getByRole("textbox", {
      name: MINUTES_EDITOR_COPY.actionItem.label(1),
    });
    expect(document.activeElement).toBe(task);
    await userEvent.type(task, "Order chairs");
    await userEvent.click(
      screen.getByRole("button", {
        name: "Who Order chairs is for, Add someone",
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Devin Okafor" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByRole("button", {
        name: "Who Order chairs is for, Devin Okafor",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "When Order chairs is due, Add a date",
      }),
    ).toBeTruthy();

    await userEvent.click(
      screen.getByRole("button", {
        name: MINUTES_PAGE_EDITOR_COPY.removeDecision(1),
      }),
    );
    expect(
      screen.queryByRole("textbox", {
        name: MINUTES_EDITOR_COPY.decision.label(1),
      }),
    ).toBeNull();
  });

  it("keeps an item's several people and everyone invited through a pick (3B7)", async () => {
    state.meeting = minutes({
      content: {
        ...EMPTY_MEETING_CONTENT,
        action_items: [
          {
            text: "Bring tables",
            owner_user_id: null,
            due_date: null,
            assignee_ids: [TESS, SAM],
          },
          {
            text: "Submit your form",
            owner_user_id: null,
            due_date: null,
            audience: "invited",
          },
        ],
      },
    });
    render(<EventsPlace />);
    // Read true: neither shows as Nobody.
    expect(
      screen.getByRole("button", {
        name: "Who Bring tables is for, Tess Vaughn and Sam Whitlock",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Who Submit your form is for, Everyone invited",
      }),
    ).toBeTruthy();
    // Adding one more keeps the two already there.
    await userEvent.click(
      screen.getByRole("button", {
        name: "Who Bring tables is for, Tess Vaughn and Sam Whitlock",
      }),
    );
    expect(
      screen
        .getByRole("checkbox", { name: "Tess Vaughn" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Devin Okafor" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByRole("button", {
        name: "Who Bring tables is for, Tess Vaughn, Sam Whitlock and Devin Okafor",
      }),
    ).toBeTruthy();
  });

  it("posts, says so, and goes to the meeting", async () => {
    render(<EventsPlace />);
    await userEvent.click(screen.getByRole("button", { name: "Post minutes" }));
    await waitFor(() => expect(state.post).toHaveBeenCalled());
    expect(state.post).toHaveBeenCalledWith({
      id: "m1",
      expectedUpdatedAt: "2026-11-29T22:00:00.000Z",
      createTasks: true,
      sendMessages: true,
    });
    expect(state.toast).toHaveBeenCalledWith({ line: "Minutes posted" });
    expect(state.closeTo).toHaveBeenCalledWith("/events?event=e1");
  });

  it("holds Post for minutes with no meeting, and goes back to Calendar", async () => {
    state.meeting = minutes({ event_id: null });
    render(<EventsPlace />);
    const post = screen.getByRole("button", { name: "Post minutes" });
    expect(post.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(post);
    expect(state.post).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(MINUTES_PAGE_EDITOR_COPY.linkFirst).length,
    ).toBeGreaterThan(0);
    // Linking one is on the ticket; who can read them waits for it.
    expect(screen.getByText("Link button")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Permissions/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /^Back to Calendar/ }),
    );
    expect(state.closeTo).toHaveBeenCalledWith("/events");
  });

  it.each([
    ["a chat, straight here", "draft", "e1", null, "Chat"],
    ["a chat, by their file", "draft", "e1", "document", "Chat"],
    ["a chat, by a draft's link", "draft", null, "meeting", "Chat"],
    [
      "posted minutes' own page",
      "posted",
      null,
      "meeting",
      "/events?meeting=m1",
    ],
    ["an event's own page", "posted", "e1", "part", "/events?event=e1"],
  ])(
    "goes back to where it was opened from: %s (#8644)",
    async (_name, status, event_id, through, to) => {
      state.meeting = minutes({ status, event_id });
      state.from = {
        title: "Chat",
        path: "/chat",
        address: "/chat?channel=c1",
        through,
        goBack: state.goBack,
      };
      render(<EventsPlace />);
      await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
      if (to === "Chat") {
        expect(state.goBack).toHaveBeenCalled();
        expect(state.closeTo).not.toHaveBeenCalled();
      } else {
        expect(state.closeTo).toHaveBeenCalledWith(to);
        expect(state.goBack).not.toHaveBeenCalled();
      }
    },
  );

  it("keeps every word when someone else saved first, until Load their version", async () => {
    state.update = vi.fn(async () => {
      throw { code: "meeting.stale", status: 409 };
    });
    state.refetch = vi.fn(async () => ({
      data: minutes({
        updated_at: "2026-11-29T22:10:00.000Z",
        content: {
          ...EMPTY_MEETING_CONTENT,
          decisions: [{ text: "Their decision", vote: null }],
        },
      }),
    }));
    render(<EventsPlace />);
    await userEvent.type(decisionField(), " mine");
    const banner = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(banner.textContent).toContain(MEETING_COPY.stale);
    expect((decisionField() as HTMLInputElement).value).toBe(
      "Three people on each kitchen crew mine",
    );
    expect(screen.getByText("Draft · Not saved")).toBeTruthy();
    // A draft refused as stale is the one draft whose words a leave would
    // lose: Back asks first.
    await userEvent.click(
      screen.getByRole("button", { name: /^Back to Chapter/ }),
    );
    expect(state.closeTo).not.toHaveBeenCalled();
    await userEvent.click(
      within(
        screen.getByRole("dialog", { name: "Discard your changes?" }),
      ).getByRole("button", { name: "Keep editing" }),
    );
    await userEvent.click(
      within(banner).getByRole("button", { name: MEETING_COPY.loadTheirs }),
    );
    await waitFor(() =>
      expect((decisionField() as HTMLInputElement).value).toBe(
        "Their decision",
      ),
    );
    expect(screen.queryByText(MEETING_COPY.stale)).toBeNull();
  });

  it("says a failed save in a toast, and keeps the words", async () => {
    state.update = vi.fn(async () => {
      throw { status: 500 };
    });
    render(<EventsPlace />);
    await userEvent.type(decisionField(), "?");
    await waitFor(
      () =>
        expect(state.toast).toHaveBeenCalledWith({
          line: `${MINUTES_EDITOR_COPY.saveFailedTitle}.`,
          track: "minutes-editor: toast line",
          tone: "error",
        }),
      { timeout: 3000 },
    );
    expect((decisionField() as HTMLInputElement).value).toBe(
      "Three people on each kitchen crew?",
    );
  });
});

describe("editing a posted set", () => {
  beforeEach(() => {
    state.meeting = minutes({
      status: "posted",
      posted_by: "u1",
      posted_at: "2026-11-30T03:05:00.000Z",
    });
  });

  it("keeps Cancel and Save, and never saves by itself", async () => {
    render(<EventsPlace />);
    expect(screen.queryByText(/^Draft/)).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    await userEvent.type(decisionField(), "!");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.toast).toHaveBeenCalledWith({ line: "Minutes saved" });
    expect(state.closeTo).toHaveBeenCalledWith("/events?event=e1");
  });

  it("asks before Cancel throws an edit away", async () => {
    render(<EventsPlace />);
    await userEvent.type(decisionField(), "!");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(state.closeTo).not.toHaveBeenCalled();
    const ask = screen.getByRole("dialog", { name: "Discard your changes?" });
    await userEvent.click(
      within(ask).getByRole("button", { name: "Keep editing" }),
    );
    expect((decisionField() as HTMLInputElement).value).toBe(
      "Three people on each kitchen crew!",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /^Back to Chapter/ }),
    );
    await userEvent.click(
      within(
        screen.getByRole("dialog", { name: "Discard your changes?" }),
      ).getByRole("button", { name: "Discard" }),
    );
    expect(state.closeTo).toHaveBeenCalledWith("/events?event=e1");
  });

  it("leaves at once with nothing changed", async () => {
    render(<EventsPlace />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(state.closeTo).toHaveBeenCalledWith("/events?event=e1");
  });
});

describe("who can read them (#7891)", () => {
  const readersPill = () =>
    screen.getByRole("button", { name: "Permissions, Actives" });
  const list = () =>
    screen.getByRole("list", { name: MINUTES_READERS_COPY.permissions });

  it("names the readers in the pill, and lists who the meeting invites", async () => {
    render(<EventsPlace />);
    expect(readers.read).toHaveBeenCalledWith("draft", true);
    await userEvent.click(readersPill());
    expect(screen.getByText(MINUTES_READERS_COPY.permissions)).toBeTruthy();
    expect(screen.getByText(MINUTES_READERS_COPY.headingLine)).toBeTruthy();
    const rows = within(list()).getAllByRole("listitem");
    expect(rows.map((row) => row.getAttribute("data-reader"))).toEqual([
      "folder",
      "always",
      "invitedOff",
      "notInvited",
    ]);
    expect(
      screen.getByText("Minutes / Chapter Meeting: Actives, President"),
    ).toBeTruthy();
  });

  it("adds a group the folder leaves out through the minutes' own save", async () => {
    state.update = vi.fn(async () => minutes());
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    await userEvent.click(
      within(list()).getByRole("checkbox", { name: /New members/ }),
    );
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "m1",
          body: expect.objectContaining({ readers_added: ["role:new"] }),
        }),
      ),
    );
  });

  it("keeps the folder's and the rank's groups fixed, and greys the uninvited", async () => {
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    // Only the group that can be added is a control.
    expect(within(list()).getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.click(within(list()).getByText("Actives"));
    await userEvent.click(within(list()).getByText("Alumni"));
    expect(
      within(list()).getByText(MINUTES_READERS_COPY.notInvited),
    ).toBeTruthy();
    expect(state.update).not.toHaveBeenCalled();
  });

  it("says when a group couldn't be added", async () => {
    state.update = vi.fn(async () => {
      throw { status: 500 };
    });
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    await userEvent.click(
      within(list()).getByRole("checkbox", { name: /New members/ }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: MINUTES_READERS_COPY.cantSave,
        }),
      ),
    );
  });

  it("says the API's words when it refuses a tick, and nothing once it lands", async () => {
    readers.toggle = vi.fn(
      async () => "Only someone who manages Minutes can change this.",
    );
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    await userEvent.click(
      within(list()).getByRole("checkbox", { name: /New members/ }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Only someone who manages Minutes can change this.",
        }),
      ),
    );
    cleanup();
    state.toast.mockClear();
    readers.toggle = vi.fn(async () => null);
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    await userEvent.click(
      within(list()).getByRole("checkbox", { name: /New members/ }),
    );
    expect(readers.toggle).toHaveBeenCalledWith("role:new");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("offers Edit folder only to whoever manages the folder", async () => {
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    expect(
      screen.queryByRole("button", { name: MINUTES_READERS_COPY.editFolder }),
    ).toBeNull();
    cleanup();
    readers.canEditFolder = true;
    render(<EventsPlace />);
    await userEvent.click(readersPill());
    await userEvent.click(
      screen.getByRole("button", { name: MINUTES_READERS_COPY.editFolder }),
    );
    expect(state.routerPush).toHaveBeenCalledWith(
      accessPath("f-minutes", "Minutes / Chapter Meeting"),
    );
  });

  it("leaves where a draft is filed to its posting", () => {
    render(<EventsPlace />);
    expect(screen.queryByText(MINUTES_READERS_COPY.filedIn)).toBeNull();
    expect(screen.queryByText("Minutes / Chapter Meeting")).toBeNull();
  });

  it("marks a folder open to the whole chapter with the globe, not the lock", () => {
    readers.dto = { ...readersDto(), folder_open_to_everyone: true };
    render(<EventsPlace />);
    const pill = screen.getByRole("button", {
      name: "Permissions, Everyone in the chapter",
    });
    expect(pill.querySelector("[data-symbol=everyone]")).not.toBeNull();
  });
});

describe("minutes that can't be shown", () => {
  it("offers no form for minutes the member may read but not change", () => {
    state.meeting = minutes({ status: "posted", can_edit: false });
    render(<EventsPlace />);
    expect(screen.getByText("You can't edit these minutes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("sends a chat only chapter's own draft to where it reads (#8877)", async () => {
    plan.chatOnly = true;
    state.meeting = minutes({
      status: "draft",
      can_edit: false,
      created_by: "u1",
    });
    render(<EventsPlace />);
    await waitFor(() =>
      expect(state.routerReplace).toHaveBeenCalledWith("/events?event=e1"),
    );
  });

  it("says they aren't here", () => {
    state.meeting = undefined;
    state.error = { status: 404 };
    render(<EventsPlace />);
    expect(screen.getByText(MINUTES_PAGE_EDITOR_COPY.gone)).toBeTruthy();
  });

  it("offers a retry when they couldn't load", () => {
    state.meeting = undefined;
    state.error = { status: 500 };
    render(<EventsPlace />);
    expect(screen.getByText(MINUTES_PAGE_EDITOR_COPY.cantLoad)).toBeTruthy();
  });
});
