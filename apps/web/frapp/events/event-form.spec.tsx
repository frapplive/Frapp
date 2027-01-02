import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_FORM_LABELS,
  EVENT_FORM_WORDS,
  eventFormDraftFrom,
} from "@repo/chat-core/event-form";
import { REPEAT_PANEL_WORDS } from "@repo/chat-core/repeat-panel";
import { TASK_FORM_LABELS, TASK_FORM_WORDS } from "@repo/chat-core/task-form";
import { eventCardOutcomeCopy } from "@repo/chat-core/dispatch";
import { forgetCreateDrafts } from "@repo/hooks/create-drafts";
import { EVENT_CREATE_UNCONFIRMED } from "@repo/hooks/use-events";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { EditEventPane, NewEventPane } from "./event-form";
import { NewTaskPane } from "../tasks/task-form";

/**
 * New event, Edit and New task in Calendar (R15Calendar, cutover 3A9,
 * #7008): Create stays grey until there is a name and a time, the repeats
 * panel writes its days out, Who adds roles and people from one finder, an
 * edit of a repeating event asks "Change which events?", and a task for
 * several people can't repeat.
 */
const toast = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  roles: undefined as unknown,
  members: undefined as unknown,
  createEvent: vi.fn<(body: unknown) => Promise<{ id: string }>>(async () => ({
    id: "e-new",
  })),
  updateEvent: vi.fn<(args: unknown) => Promise<{ id: string }>>(async () => ({
    id: "e1",
  })),
  createTask: vi.fn<(body: unknown) => Promise<{ id: string }>>(async () => ({
    id: "t-new",
  })),
  target: null as unknown,
  /** The event was deleted since it was read. */
  gone: false,
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useShowsInOptions: () => [
    { value: "auto", label: "The channel for who's invited" },
    { value: "c-studio", label: "# studio" },
  ],
}));
// The task form's From reads the who directory (#7897).
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [], sets: "ready" }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",

  useMyPermissions: () => ({
    data: {
      permissions: [
        "events:create",
        "events:update",
        "members:view",
        "tasks:manage",
      ],
    },
  }),
}));
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-frapp-client")
    >()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypes: () => ({
    data: [
      {
        id: "type-social",
        name: "Social",
        point_value: 5,
        is_mandatory: false,
        color_key: "pink",
      },
    ],
  }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useCreateEvent: () => ({ mutateAsync: state.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: state.updateEvent }),
}));
vi.mock("@repo/hooks/use-now", () => ({
  useNow: () => Date.now(),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
}));
// A .tsx file, which the package path can't name.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useActiveChapterId: () => "ch1",
  }),
);
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useCreateTask: () => ({ mutateAsync: state.createTask }),
  useUpdateTask: () => ({ mutateAsync: vi.fn() }),
}));
// The chapter's roles and roster (#8816): Alumni are left out of events for
// everyone, and one member has no base role yet.
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: state.roles }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: state.members, isError: false }),
  useMemberDisplayNames: () => ({
    byId: {},
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u1", display_name: "Devin Okafor", role_ids: [] },
      { user_id: "u2", display_name: "Maya Kim", role_ids: [] },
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
      { kind: "role", id: "r-exec", name: "Executive Board" },
      { kind: "person", id: "u1", name: "Devin Okafor" },
      { kind: "person", id: "u2", name: "Maya Kim" },
    ],
    nameOf: (_kind: string, id: string) =>
      ({
        "r-exec": "Executive Board",
        alum: "Alumni",
        leave: "On leave",
        "no-base-role": "No base role",
        u1: "Devin Okafor",
        u2: "Maya Kim",
      })[id] ?? id,
    loading: false,
    failed: false,
  }),
}));
vi.mock("@repo/hooks/event-edit-target", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-edit-target")>()),
  useEventEditTarget: () => ({
    target: state.target,
    ready: true,
    gone: state.gone,
    failed: false,
    retry: vi.fn(),
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

const ROLES = [
  { id: "act", name: "Actives", system_key: "MEMBER" },
  {
    id: "alum",
    name: "Alumni",
    system_key: "ALUMNI",
    included_in_events: false,
  },
  { id: "leave", name: "On leave", included_in_events: false },
];
const MEMBERS = [
  { user_id: "m1", role_ids: ["act"] },
  { user_id: "m2", role_ids: ["act"] },
  { user_id: "m3", role_ids: ["alum"] },
  { user_id: "m4", role_ids: ["alum"] },
  { user_id: "m5", role_ids: ["alum"] },
  { user_id: "m6", role_ids: [] },
];

function main(name: string) {
  return screen.getByRole("button", { name });
}

beforeEach(() => {
  state.gone = false;
  // The clock stands still away from the hour: a new event starts at the next
  // one, so a test that crossed it had its start pass before Create.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date().setMinutes(10, 0, 0) });
  forgetCreateDrafts();
  state.roles = ROLES;
  state.members = MEMBERS;
  state.createEvent.mockClear();
  state.updateEvent.mockClear();
  state.createTask.mockClear();
  pointWords.current = { point: "point", points: "points" };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("New event", () => {
  it("stays grey until it has a name, then creates what the rows say", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const { container } = render(
      <NewEventPane onClose={vi.fn()} onCreated={onCreated} />,
    );
    const create = main(EVENT_FORM_LABELS.create);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Alumni dinner",
    );
    expect(
      main(EVENT_FORM_LABELS.create).getAttribute("aria-disabled"),
    ).toBeNull();
    // The type chip fills its points and stays pressed.
    await user.click(screen.getByRole("button", { name: /Social/ }));
    expect(
      screen
        .getByRole("button", { name: /Social/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // And gives the ticket its color and picture.
    const drawn = (part: string) =>
      container.querySelector(`.ui-event-ticket-${part}`);
    expect(drawn("end--color-pink")).not.toBeNull();
    expect(drawn("picture")).not.toBeNull();
    // Who: Executive Board from the finder narrows it from Everyone.
    expect(chip("Everyone 2")).toBeTruthy();
    await user.click(main(EVENT_FORM_LABELS.addWho));
    await user.click(screen.getByRole("checkbox", { name: /Executive Board/ }));
    await user.click(main("Done"));
    expect(chip("Everyone 2")).toBeNull();
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith("e-new", "Alumni dinner"),
    );
    expect(state.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Alumni dinner",
        event_type_id: "type-social",
        point_value: 5,
        optional_role_ids: ["r-exec"],
        others_invited: false,
      }),
    );
  });

  it("opens filled in from a Find a time's Make the event, and posts the event's card in its conversation (#7590)", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    const trackCard = vi.fn(() => track);
    render(
      <NewEventPane
        template={{
          key: "find-time:m1:o1",
          channelId: "brothers",
          draft: eventFormDraftFrom({
            name: "Exec retreat",
            date: "2030-12-14",
            startTime: "19:00",
            endTime: "20:30",
          }),
          track: trackCard,
        }}
        onClose={vi.fn()}
        onCreated={onCreated}
      />,
    );
    expect(
      (
        screen.getByRole("textbox", {
          name: EVENT_FORM_LABELS.name,
        }) as HTMLInputElement
      ).value,
    ).toBe("Exec retreat");
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith("e-new", "Exec retreat"),
    );
    expect(trackCard).toHaveBeenCalledWith("brothers", "Exec retreat");
    expect(state.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Exec retreat",
        channel_id: "brothers",
        client_message_id: "client-e",
      }),
    );
  });

  it("keeps a Schedule's card as the lasting row, and says so, when the event's card didn't post (#7590)", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    state.createEvent.mockResolvedValueOnce({
      id: "e-new",
      card_posted: false,
    } as { id: string });
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    render(
      <NewEventPane
        template={{
          key: "find-time:m1:o1",
          channelId: "brothers",
          draft: eventFormDraftFrom({
            name: "Exec retreat",
            date: "2030-12-14",
            startTime: "19:00",
            endTime: "20:30",
          }),
          track: () => track,
        }}
        onClose={vi.fn()}
        onCreated={onCreated}
      />,
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith("e-new", "Exec retreat"),
    );
    expect(track.lost).toHaveBeenCalledTimes(1);
    expect(track.failed).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: eventCardOutcomeCopy("Exec retreat", { cardLost: true }),
      }),
    );
  });

  it("takes back a Schedule's waiting card when the create's answer is lost (#7590)", async () => {
    const user = userEvent.setup();
    state.createEvent.mockRejectedValueOnce(
      new Error(EVENT_CREATE_UNCONFIRMED),
    );
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    render(
      <NewEventPane
        template={{
          key: "find-time:m1:o1",
          channelId: "brothers",
          draft: eventFormDraftFrom({
            name: "Exec retreat",
            date: "2030-12-14",
            startTime: "19:00",
            endTime: "20:30",
          }),
          track: () => track,
        }}
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />,
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(track.failed).toHaveBeenCalled());
    expect(track.lost).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      line: EVENT_CREATE_UNCONFIRMED,
      lasting: true,
    });
  });

  it("takes back a Schedule's waiting card when the create is refused (#7590)", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    state.createEvent.mockRejectedValueOnce(new Error("refused"));
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    render(
      <NewEventPane
        template={{
          key: "find-time:m1:o1",
          channelId: "brothers",
          draft: eventFormDraftFrom({
            name: "Exec retreat",
            date: "2030-12-14",
            startTime: "19:00",
            endTime: "20:30",
          }),
          track: () => track,
        }}
        onClose={vi.fn()}
        onCreated={onCreated}
      />,
    );
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(track.failed).toHaveBeenCalled());
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("repeats weekly from the panel, its days written out", async () => {
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} onCreated={vi.fn()} />);
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Chapter",
    );
    await user.click(
      screen.getByRole("button", { name: /Repeats, Does not repeat/ }),
    );
    // A short menu first (#7976); Custom opens the whole panel on a weekly
    // repeat.
    await user.click(screen.getByRole("menuitemradio", { name: "Custom" }));
    const days = screen.getByRole("group", { name: REPEAT_PANEL_WORDS.on });
    expect(within(days).getAllByRole("button")).toHaveLength(7);
    expect(
      within(days).getByRole("button", { name: "Wednesday" }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(state.createEvent).toHaveBeenCalled());
    const body = state.createEvent.mock.calls[0]![0] as {
      recurrence_rule?: string;
    };
    expect(body.recurrence_rule).toBeTruthy();
  });
});

describe("Edit", () => {
  // Next Sunday at 6:45 PM on this device's clock, so it reads the same in
  // any zone and is still to come.
  const next = new Date();
  next.setDate(next.getDate() + ((7 - next.getDay()) % 7 || 7));
  next.setHours(18, 45, 0, 0);
  const end = new Date(next.getTime() + 75 * 60_000);

  function repeating() {
    return {
      event: {
        id: "e1",
        name: "Chapter",
        start_time: next.toISOString(),
        end_time: end.toISOString(),
        parent_event_id: null,
        recurrence_rule: "WEEKLY",
        location: "Alumni Hall",
        description: null,
        point_value: 10,
        event_type_id: null,
        attendance: {
          is_mandatory: false,
          others_invited: true,
          required_role_ids: [],
          optional_role_ids: [],
          excluded_role_ids: [],
        },
      },
      seriesRule: "WEEKLY",
      parent: null,
      seriesStarts: [],
    };
  }

  it("draws no form for an event that is gone", () => {
    state.gone = true;
    render(<EditEventPane eventId="e1" onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText(EVENT_PAGE_WORDS.gone)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: EVENT_FORM_LABELS.save }),
    ).toBeNull();
  });

  it("asks Change which events? on a repeating event, and sends the pick", async () => {
    const user = userEvent.setup();
    state.target = repeating();
    const onSaved = vi.fn();
    render(<EditEventPane eventId="e1" onClose={vi.fn()} onSaved={onSaved} />);
    const where = screen.getByRole("textbox", {
      name: EVENT_FORM_LABELS.where,
    });
    await user.clear(where);
    await user.type(where, "Room 204");
    await user.click(main(EVENT_FORM_LABELS.save));
    const dialog = await screen.findByRole("dialog", {
      name: EVENT_FORM_WORDS.seriesTitle,
    });
    expect(
      within(dialog).getByText("Chapter repeats every week."),
    ).toBeTruthy();
    await user.click(
      within(dialog).getByRole("radio", {
        name: EVENT_FORM_WORDS.seriesUpcoming,
      }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(state.updateEvent).toHaveBeenCalledWith({
      id: "e1",
      body: { location: "Room 204", scope: "series" },
    });
  });

  it("closes without a write when nothing changed", async () => {
    const user = userEvent.setup();
    state.target = repeating();
    const onClose = vi.fn();
    render(<EditEventPane eventId="e1" onClose={onClose} onSaved={vi.fn()} />);
    await user.click(main(EVENT_FORM_LABELS.save));
    expect(onClose).toHaveBeenCalled();
    expect(state.updateEvent).not.toHaveBeenCalled();
  });
});

describe("Edit keeps what today's editor set (#7897)", () => {
  const next = new Date();
  next.setDate(next.getDate() + 7);
  next.setHours(18, 45, 0, 0);
  const end = new Date(next.getTime() + 60 * 60_000);
  const mixed = () => ({
    event: {
      id: "e2",
      name: "Formal",
      start_time: next.toISOString(),
      end_time: end.toISOString(),
      parent_event_id: null,
      recurrence_rule: null,
      location: null,
      description: null,
      point_value: 10,
      event_type_id: null,
      attendance: {
        is_mandatory: false,
        others_invited: false,
        required_role_ids: ["r-exec"],
        optional_role_ids: [],
        excluded_role_ids: [],
        required_user_ids: [],
        optional_user_ids: ["u1"],
        excluded_user_ids: [],
      },
    },
    seriesRule: null,
    parent: null,
    seriesStarts: [],
  });

  it("says who must come on a mixed event, draws no switch to flatten it, and a name change sends only the name", async () => {
    const user = userEvent.setup();
    state.target = mixed();
    const onSaved = vi.fn();
    render(<EditEventPane eventId="e2" onClose={vi.fn()} onSaved={onSaved} />);
    expect(screen.getByText("Required for Executive Board")).toBeTruthy();
    expect(
      screen.queryByRole("switch", { name: EVENT_FORM_LABELS.required }),
    ).toBeNull();
    const name = screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name });
    await user.clear(name);
    await user.type(name, "Spring formal");
    await user.click(main(EVENT_FORM_LABELS.save));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(state.updateEvent).toHaveBeenCalledWith({
      id: "e2",
      body: { name: "Spring formal", scope: "instance" },
    });
  });

  it("makes one person required from the chooser, and leaves the role as it was", async () => {
    const user = userEvent.setup();
    state.target = mixed();
    render(<EditEventPane eventId="e2" onClose={vi.fn()} onSaved={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: EVENT_FORM_LABELS.chooseRequired }),
    );
    await user.click(
      screen.getByRole("menuitemcheckbox", { name: "Devin Okafor" }),
    );
    expect(
      screen.getByRole("switch", { name: EVENT_FORM_LABELS.required }),
    ).toBeTruthy();
  });
});

/** Who's pill by its words and count, "Everyone 49". */
const chip = (words: string) =>
  screen.queryByText(
    (_, node) =>
      node?.textContent === words && node.classList.contains("ui-chip-frame"),
  );

describe("whom Everyone leaves out (#8816)", () => {
  /** The Not invited row's pills, in its order. */
  const pills = () => {
    const label = screen.queryByText(EVENT_FORM_LABELS.notInvited);
    return label
      ? Array.from(label.nextElementSibling!.children, (pill) =>
          pill.textContent?.replace(EVENT_FORM_LABELS.invite, "").trim(),
        )
      : null;
  };
  const invite = (name: string) =>
    screen.getByRole("button", {
      name: new RegExp(`^${name} \\d+ ${EVENT_FORM_LABELS.invite}$`),
    });

  it("lists each with its count, once the roles are in, but no role nobody holds", () => {
    state.roles = undefined;
    const { rerender } = render(<NewEventPane onClose={vi.fn()} />);
    expect(screen.getByText("Everyone")).toBeTruthy();
    expect(pills()).toBeNull();
    state.roles = ROLES;
    rerender(<NewEventPane onClose={vi.fn()} />);
    expect(chip("Everyone 2")).toBeTruthy();
    expect(pills()).toEqual(["Alumni 3", "No base role 1"]);
  });

  it("Invite brings Alumni in, optional on a required event, and × puts them back", async () => {
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} />);
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Highway cleanup",
    );
    await user.click(
      screen.getByRole("switch", { name: EVENT_FORM_LABELS.required }),
    );
    await user.click(invite("Alumni"));
    expect(chip("Everyone 2")).toBeTruthy();
    expect(chip("Alumni 3")).toBeTruthy();
    expect(pills()).toEqual(["No base role 1"]);
    // Required is Everyone's, and the chooser says who else must come; the
    // switch pressed stays, to undo it.
    expect(
      screen.getByText(EVENT_FORM_LABELS.requiredSome("Everyone")),
    ).toBeTruthy();
    expect(main(EVENT_FORM_LABELS.chooseRequired)).toBeTruthy();
    expect(
      screen.getByRole("switch", {
        name: EVENT_FORM_LABELS.required,
        checked: true,
      }),
    ).toBeTruthy();

    await user.click(main(EVENT_FORM_LABELS.removeWho("Alumni")));
    expect(pills()).toEqual(["Alumni 3", "No base role 1"]);
    expect(
      screen
        .getByRole("switch", { name: EVENT_FORM_LABELS.required })
        .getAttribute("aria-checked"),
    ).toBe("true");

    await user.click(invite("Alumni"));
    await user.click(invite("No base role"));
    expect(pills()).toBeNull();
    await user.click(main(EVENT_FORM_LABELS.create));
    await waitFor(() => expect(state.createEvent).toHaveBeenCalled());
    expect(state.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        is_mandatory: true,
        optional_role_ids: ["alum"],
        excluded_role_ids: ["leave"],
        no_base_role: "optional",
      }),
    );
  });

  it("moves the keyboard to the next control when a pill leaves its row", async () => {
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} />);
    invite("Alumni").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(invite("No base role")).toHaveFocus());
  });

  it("keeps the keyboard's place when Add everyone goes", async () => {
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} />);
    await user.click(main(EVENT_FORM_LABELS.removeWho("Everyone")));
    main(EVENT_FORM_LABELS.addEveryone).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(main(EVENT_FORM_LABELS.addWho)).toHaveFocus());
  });

  it("records the press without the role's name", () => {
    render(<NewEventPane onClose={vi.fn()} />);
    expect(invite("Alumni").outerHTML).toContain("event-form: invite");
  });

  it("isn't drawn once the event is only for who is named, or on the calendar only", async () => {
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} />);
    await user.click(main(EVENT_FORM_LABELS.moreOptions));
    const calendarOnly = screen.getByRole("switch", {
      name: EVENT_FORM_LABELS.calendarOnly,
    });
    await user.click(calendarOnly);
    expect(pills()).toBeNull();
    await user.click(calendarOnly);
    expect(pills()).toEqual(["Alumni 3", "No base role 1"]);
    await user.click(main(EVENT_FORM_LABELS.removeWho("Everyone")));
    expect(pills()).toBeNull();
  });

  it("isn't drawn in a chapter that leaves nobody out", () => {
    state.roles = [{ id: "exec", name: "Executive Board" }];
    render(<NewEventPane onClose={vi.fn()} />);
    expect(chip("Everyone 6")).toBeTruthy();
    expect(pills()).toBeNull();
  });

  it("an event from before the switches is still for everyone, and saves nothing untouched", async () => {
    const user = userEvent.setup();
    const at = new Date();
    at.setDate(at.getDate() + 7);
    state.target = {
      event: {
        id: "e3",
        name: "Chapter",
        start_time: at.toISOString(),
        end_time: new Date(at.getTime() + 60 * 60_000).toISOString(),
        parent_event_id: null,
        recurrence_rule: null,
        location: null,
        description: null,
        point_value: 10,
        event_type_id: null,
        attendance: { is_mandatory: true, others_invited: true },
      },
      seriesRule: null,
      parent: null,
      seriesStarts: [],
    };
    const onClose = vi.fn();
    render(<EditEventPane eventId="e3" onClose={onClose} onSaved={vi.fn()} />);
    expect(chip("Everyone 6")).toBeTruthy();
    expect(pills()).toBeNull();
    await user.click(main(EVENT_FORM_LABELS.save));
    expect(onClose).toHaveBeenCalled();
    expect(state.updateEvent).not.toHaveBeenCalled();
  });
});

describe("New task", () => {
  it("is grey until it has a name and someone, and won't repeat for several", async () => {
    const user = userEvent.setup();
    render(<NewTaskPane onClose={vi.fn()} />);
    expect(main(TASK_FORM_LABELS.give).getAttribute("aria-disabled")).toBe(
      "true",
    );
    await user.type(
      screen.getByRole("textbox", { name: TASK_FORM_LABELS.name }),
      "Take out the recycling",
    );
    await user.click(main(TASK_FORM_LABELS.addPeople));
    await user.click(screen.getByRole("checkbox", { name: /Devin Okafor/ }));
    await user.click(screen.getByRole("checkbox", { name: /Maya Kim/ }));
    await user.click(main("Done"));
    await user.click(
      screen.getByRole("button", { name: /Repeats, Does not repeat/ }),
    );
    // The menu's third line is the weekly repeat ("Every Monday").
    await user.click(screen.getAllByRole("menuitemradio")[2]!);
    await user.click(main(TASK_FORM_LABELS.give));
    expect(
      await screen.findByText(TASK_FORM_WORDS.noRepeatForMany),
    ).toBeTruthy();
    expect(state.createTask).not.toHaveBeenCalled();
  });
});

describe("Edit's This event", () => {
  it("sends the change to this meeting only", async () => {
    const user = userEvent.setup();
    const next = new Date();
    next.setDate(next.getDate() + 7);
    next.setHours(18, 45, 0, 0);
    state.target = {
      event: {
        id: "e1",
        name: "Chapter",
        start_time: next.toISOString(),
        end_time: new Date(next.getTime() + 3_600_000).toISOString(),
        parent_event_id: null,
        recurrence_rule: "WEEKLY",
        location: "Alumni Hall",
        description: null,
        point_value: 10,
        event_type_id: null,
        attendance: { is_mandatory: false, others_invited: true },
      },
      seriesRule: "WEEKLY",
      parent: null,
      seriesStarts: [],
    };
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<EditEventPane eventId="e1" onClose={onClose} onSaved={onSaved} />);
    const where = screen.getByRole("textbox", {
      name: EVENT_FORM_LABELS.where,
    });
    await user.clear(where);
    await user.type(where, "Room 204");
    await user.click(main(EVENT_FORM_LABELS.save));
    const dialog = await screen.findByRole("dialog", {
      name: EVENT_FORM_WORDS.seriesTitle,
    });
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(false));
    expect(state.updateEvent).toHaveBeenCalledWith({
      id: "e1",
      body: { location: "Room 204", scope: "instance" },
    });
    // One way out: the save's, never the X's as well.
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Find a time instead", () => {
  it("is offered only from a conversation", () => {
    render(<NewEventPane onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: EVENT_FORM_LABELS.findTime }),
    ).toBeNull();
  });
});

describe("the chapter's word for points (#7551)", () => {
  it("names Points for coming in the chapter's word, and refuses in it", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    const user = userEvent.setup();
    render(<NewEventPane onClose={vi.fn()} onCreated={vi.fn()} />);
    const field = screen.getByRole("textbox", { name: "Merits for coming" });
    expect(screen.queryByText("Points for coming")).toBeNull();
    await user.type(
      screen.getByRole("textbox", { name: EVENT_FORM_LABELS.name }),
      "Alumni dinner",
    );
    await user.clear(field);
    // The box takes digits only, so what is refused is a number past the cap.
    await user.type(field, "lots999999");
    expect(field).toHaveProperty("value", "999999");
    await user.click(main(EVENT_FORM_LABELS.create));
    expect(
      await screen.findByText(/^Merits must be a whole number/),
    ).toBeDefined();
    expect(state.createEvent).not.toHaveBeenCalled();
  });
});
