import { eventCardOutcomeCopy } from "@repo/chat-core/dispatch";
import { calendarFormKey } from "@repo/chat-core/event-form";
import { EVENT_CREATE_UNCONFIRMED } from "@repo/hooks/use-events";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditableEvent } from "@repo/hooks/event-edit-target";
import type { EventEditTarget } from "@repo/validation";
import { REPEAT_DAY_NAMES } from "@repo/validation";

/**
 * New event and Edit on the phone (R15Calendar's bottom row, 3A9, #7008),
 * web's `events/event-form.tsx` as a pushed screen: Cancel and Create on
 * top, then the rows, each opening its own picker or sheet. What the draft
 * does is `@repo/chat-core/event-form`'s, specified where it lives; these
 * pin what the screen draws from it and what it sends.
 */
const state = vi.hoisted(() => ({
  types: [] as unknown[],
  roles: undefined as unknown,
  members: undefined as unknown,
  permissions: ["events:create", "events:update", "members:view"] as string[],
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  toasts: [] as { line: string; lasting?: boolean }[],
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
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@sentry/react-native", () => ({ captureException: vi.fn() }));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  useChapterModules: () => ({ status: "ready", isEnabled: () => true }),
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u1",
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
vi.mock("@repo/hooks/use-now", () => ({
  useNow: () => Date.now(),
}));
vi.mock("@repo/hooks/use-event-types", () => ({
  useEventTypes: () => ({ data: state.types }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useCreateEvent: () => ({ mutateAsync: state.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: state.updateEvent }),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useViewerUserId: () => "u1",
  useActiveChapterId: () => "ch1",
  useNow: () => Date.now(),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useChatOnly: () => false,
  useConversationPeople: () => null,
  useEventTypes: () => ({ data: state.types }),
  useCreateEvent: () => ({ mutateAsync: state.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: state.updateEvent }),
}));
// The chapter's finder: one role and two members.
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/event-who-choices")>();
  const names: Record<string, string> = {
    r1: "Officers",
    alum: "Alumni",
    leave: "On leave",
    "no-base-role": "No base role",
    u2: "Sam Ortiz",
    u1: "Alex Rivera",
  };
  return {
    ...real,
    useWhoChoices: () => ({
      choices: [
        { kind: "role", id: "r1", name: "Officers" },
        { kind: "person", id: "u1", name: "Alex Rivera" },
        { kind: "person", id: "u2", name: "Sam Ortiz" },
      ],
      nameOf: (_kind: string, id: string) => names[id] ?? id,
      loading: false,
      failed: false,
    }),
  };
});
// The chapter's roles and roster (#8816): Alumni are left out of events for
// everyone, and one member has no base role yet.
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: state.roles }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: state.members, isError: false }),
}));
vi.mock("@repo/hooks/event-edit-target", () => ({
  useEventEditTarget: () => ({
    target: state.target,
    ready: state.target !== null,
    gone: state.gone,
    failed: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string; lasting?: boolean }) =>
      state.toasts.push(message),
  ),
}));

import {
  EVENT_FORM_LABELS,
  EVENT_FORM_WORDS,
  eventFormDraftFrom,
} from "@repo/chat-core/event-form";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import { REPEAT_PANEL_WORDS } from "@repo/chat-core/repeat-panel";
import { forgetCreateDrafts, keepCreateDraft } from "@repo/hooks/create-drafts";
import {
  EditEventScreen,
  NewEventScreen,
} from "@/frapp/events/event-form-screen";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText, spokenTitle } from "@/test/screen-text";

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

/** A Saturday a few years on, from local parts, so it holds in any zone. */
const START = new Date(2030, 11, 14, 18, 30);
const END = new Date(2030, 11, 14, 21, 0);

function stored(extra: Partial<EditableEvent> = {}): EditableEvent {
  return {
    id: "e1",
    name: "Alumni dinner",
    start_time: START.toISOString(),
    end_time: END.toISOString(),
    parent_event_id: null,
    recurrence_rule: null,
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
    ...extra,
  } as EditableEvent;
}

function targetOf(event: EditableEvent): EventEditTarget<EditableEvent> {
  return { event, seriesRule: event.recurrence_rule, parent: null };
}

describe("New event and Edit on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const onSaved = vi.fn();
  beforeEach(() => {
    // The clock stands still away from the hour: a new event starts at the next
    // one, so a test that crossed it had its start pass before Create.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date().setMinutes(10, 0, 0),
    });
    vi.clearAllMocks();
    forgetCreateDrafts();
    state.permissions = ["events:create", "events:update", "members:view"];
    state.createEvent.mockImplementation(async () => ({ id: "e7" }));
    state.updateEvent.mockImplementation(async () => ({ id: "e1" }));
    state.toasts = [];
    state.target = null;
    state.gone = false;
    state.types = [];
    state.roles = ROLES;
    state.members = MEMBERS;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const drawNew = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewEventScreen onClose={onClose} onCreated={onCreated} />
        </FrappUi>,
      );
    });
  };
  const drawEdit = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <EditEventScreen eventId="e1" onClose={onClose} onSaved={onSaved} />
        </FrappUi>,
      );
    });
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (label: string) =>
    pressables().find((node) => node.props.accessibilityLabel === label);
  const press = async (label: string) => {
    const node = named(label);
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  /** A row, by the start of what a screen reader hears. */
  const row = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(
        `${start}, `,
      ),
    );
  const pressRow = async (start: string) => {
    const node = row(start);
    if (!node) throw new Error(`No row "${start}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (label: string, words: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "TextInput")
      .find((each) => each.props.accessibilityLabel === label);
    if (!node) throw new Error(`No field "${label}"`);
    await act(async () => node.props.onChangeText(words));
  };
  const create_ = () => named(EVENT_FORM_LABELS.create)!;

  it("draws the board's rows in its order, under Cancel, the title and Create", async () => {
    // A chapter that says "merits" (#7551) reads its word on the row.
    pointWords.current = { point: "merit", points: "merits" };
    await drawNew();
    const text = screenText(tree!);
    expect(spokenTitle(tree!)).toBe(EVENT_FORM_LABELS.newTitle);
    expect(named("Cancel")).toBeDefined();
    const order = [
      EVENT_FORM_LABELS.starts,
      EVENT_FORM_LABELS.ends,
      EVENT_FORM_LABELS.repeats,
      EVENT_FORM_LABELS.where,
      EVENT_FORM_LABELS.who,
      EVENT_FORM_LABELS.required,
      "Merits for coming",
      EVENT_FORM_LABELS.details,
      EVENT_FORM_LABELS.moreOptions,
    ].map((words) => text.indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).not.toContain("Points for coming");
    pointWords.current = { point: "point", points: "points" };
  });

  it("fills in the event's own ticket: a type gives it its color and picture", async () => {
    state.types = [
      { id: "t1", name: "Social", color_key: "pink", point_value: 5 },
      { id: "t2", name: "Chapter", color_key: "amber", point_value: 10 },
    ];
    await drawNew();
    const ticket = () => tree!.root.findByType(EventTicket).props;
    expect(ticket()).toMatchObject({ color: "plain", picture: null });
    await press("Chapter");
    expect(ticket()).toMatchObject({ color: "amber", picture: "gavel" });
    expect(named("Chapter")!.props.accessibilityState.selected).toBe(true);
    // Pressed again, it lets go.
    await press("Chapter");
    expect(ticket()).toMatchObject({ color: "plain", picture: null });
  });

  describe("Find a time inside New event (#7490)", () => {
    const findTime = vi.fn();
    const drawFromChat = async () => {
      await act(async () => {
        tree = create(
          <FrappUi>
            <NewEventScreen
              onClose={onClose}
              chat={{
                channelId: "c1",
                viewerId: "u1",
                post: vi.fn(),
                findTime,
              }}
            />
          </FrappUi>,
        );
      });
    };
    beforeEach(() => {
      findTime.mockImplementation(async () => ({ ok: true }));
    });

    it("is offered only from a conversation, never from Calendar", async () => {
      await drawNew();
      expect(named(EVENT_FORM_LABELS.findTime)).toBeUndefined();
      act(() => tree?.unmount());
      await drawFromChat();
      expect(named(EVENT_FORM_LABELS.findTime)).toBeDefined();
    });

    it("swaps to Find a time in place, and New event comes back as it was", async () => {
      await drawFromChat();
      await type(EVENT_FORM_LABELS.name, "Alumni dinner");
      await press(EVENT_FORM_LABELS.findTime);
      expect(screenText(tree!)).toContain(FIND_TIME_FORM_WORDS.title);
      expect(
        pressables().some((node) =>
          String(node.props.accessibilityLabel ?? "").startsWith(
            FIND_TIME_FORM_WORDS.time(3),
          ),
        ),
      ).toBe(true);
      await type(FIND_TIME_FORM_WORDS.name, "Rush planning");
      await press(FIND_TIME_FORM_WORDS.backToEvent);
      expect(spokenTitle(tree!)).toBe(EVENT_FORM_LABELS.newTitle);
      const name = tree!.root
        .findAll((each) => (each.type as unknown) === "TextInput")
        .find(
          (each) => each.props.accessibilityLabel === EVENT_FORM_LABELS.name,
        );
      expect(name?.props.value).toBe("Alumni dinner");
      await press(EVENT_FORM_LABELS.findTime);
      const title = tree!.root
        .findAll((each) => (each.type as unknown) === "TextInput")
        .find(
          (each) => each.props.accessibilityLabel === FIND_TIME_FORM_WORDS.name,
        );
      expect(title?.props.value).toBe("Rush planning");
    });

    it("keeps Post greyed until there is a title, and posts the card into the conversation", async () => {
      await drawFromChat();
      await press(EVENT_FORM_LABELS.findTime);
      const post = tree!.root.find(
        (node) =>
          node.props.accessibilityLabel === FIND_TIME_FORM_WORDS.send &&
          node.props.accessibilityHint !== undefined,
      );
      expect(post.props.accessibilityHint).toBe(
        FIND_TIME_FORM_WORDS.titleNeeded,
      );
      await type(FIND_TIME_FORM_WORDS.name, "Rush planning");
      await press(FIND_TIME_FORM_WORDS.send);
      expect(findTime).toHaveBeenCalledTimes(1);
      const card = findTime.mock.calls[0]![0] as {
        payload: { title: string; options: unknown[] };
      };
      expect(card.payload.title).toBe("Rush planning");
      expect(card.payload.options).toHaveLength(3);
      expect(onClose).toHaveBeenCalled();
    });

    it("keeps the draft and says so when the card couldn't post", async () => {
      findTime.mockImplementation(async () => ({
        ok: false,
        error: FIND_TIME_FORM_WORDS.failed,
      }));
      await drawFromChat();
      await press(EVENT_FORM_LABELS.findTime);
      await type(FIND_TIME_FORM_WORDS.name, "Rush planning");
      await press(FIND_TIME_FORM_WORDS.send);
      expect(state.toasts).toContainEqual(
        expect.objectContaining({
          tone: "error",
          line: FIND_TIME_FORM_WORDS.failed,
        }),
      );
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it("keeps Create greyed until there is a name and a time", async () => {
    keepCreateDraft("u1", calendarFormKey("ch1"), "event", {
      ...eventFormDraftFrom(),
      startTime: "",
      endTime: "",
    });
    await drawNew();
    expect(create_().props.accessibilityHint).toBe(EVENT_FORM_WORDS.nameNeeded);
    await type(EVENT_FORM_LABELS.name, "Alumni dinner");
    expect(create_().props.accessibilityHint).toBe(EVENT_FORM_WORDS.timeNeeded);
    await press(EVENT_FORM_LABELS.create);
    expect(state.createEvent).not.toHaveBeenCalled();
  });

  it("opens Repeats' menu, and Custom repeats weekly on a picked day (#7976)", async () => {
    await drawNew();
    expect(row(EVENT_FORM_LABELS.repeats)?.props.accessibilityLabel).toBe(
      `${EVENT_FORM_LABELS.repeats}, Does not repeat`,
    );
    await pressRow(EVENT_FORM_LABELS.repeats);
    // A short menu under the row; Custom grows it into the whole panel.
    const menu = tree!.root.find(
      (node) =>
        typeof node.props.onPick === "function" &&
        Array.isArray(node.props.options),
    );
    await act(async () => menu.props.onPick("CUSTOM"));
    const unit = tree!.root.find(
      (node) =>
        node.props.label === REPEAT_PANEL_WORDS.unit &&
        typeof node.props.onChange === "function",
    );
    expect(unit.props.value).toBe("WEEKLY");
    const days = Object.values(REPEAT_DAY_NAMES);
    // The start's own day is on already; another is picked beside it.
    const off = days.find(
      (day) => named(day)?.props.accessibilityState.selected === false,
    )!;
    await press(off);
    expect(named(off)?.props.accessibilityState.selected).toBe(true);
    expect(row(EVENT_FORM_LABELS.repeats)?.props.accessibilityLabel).toMatch(
      /^Repeats, Every /,
    );
    expect(row(EVENT_FORM_LABELS.repeats)?.props.accessibilityLabel).toContain(
      off,
    );
  });

  it("adds a role from Who's finder, and makes the event for it", async () => {
    await drawNew();
    await type(EVENT_FORM_LABELS.name, "Officers dinner");
    expect(row(EVENT_FORM_LABELS.who)?.props.accessibilityLabel).toBe(
      `${EVENT_FORM_LABELS.who}, ${EVENT_FORM_LABELS.everyone(2)}`,
    );
    await pressRow(EVENT_FORM_LABELS.who);
    await press("Officers");
    // Naming a role narrows the event to it, as a guest list does, and says
    // how many that is.
    expect(row(EVENT_FORM_LABELS.who)?.props.accessibilityLabel).toBe(
      `${EVENT_FORM_LABELS.who}, ${EVENT_FORM_LABELS.whoCount("Officers", 0)}`,
    );
    await press(EVENT_FORM_LABELS.create);
    expect(state.createEvent).toHaveBeenCalledTimes(1);
    expect(state.createEvent.mock.calls[0]![0]).toMatchObject({
      name: "Officers dinner",
      optional_role_ids: ["r1"],
    });
    expect(state.toasts).toEqual([
      expect.objectContaining({
        line: EVENT_FORM_LABELS.created("Officers dinner"),
      }),
    ]);
    expect(onCreated).toHaveBeenCalledWith("e7", "Officers dinner");
  });

  describe("whom Everyone leaves out (#8816)", () => {
    const heard = (start: string) =>
      row(start)?.props.accessibilityLabel as string | undefined;

    it("names them on a row under Who, once the roles are in, but no role nobody holds", async () => {
      state.roles = undefined;
      await drawNew();
      expect(heard(EVENT_FORM_LABELS.who)).toBe("Who, Everyone");
      expect(row(EVENT_FORM_LABELS.notInvited)).toBeUndefined();
      state.roles = ROLES;
      await act(async () =>
        tree!.update(
          <FrappUi>
            <NewEventScreen onClose={onClose} onCreated={onCreated} />
          </FrappUi>,
        ),
      );
      expect(heard(EVENT_FORM_LABELS.who)).toBe("Who, Everyone 2");
      expect(heard(EVENT_FORM_LABELS.notInvited)).toBe(
        "Not invited, Alumni, No base role",
      );
    });

    it("its bubble's Invite brings them in, optional on a required event", async () => {
      await drawNew();
      await type(EVENT_FORM_LABELS.name, "Highway cleanup");
      await act(async () =>
        tree!.root
          .find(
            (node) =>
              node.props.label === EVENT_FORM_LABELS.required &&
              typeof node.props.onCheckedChange === "function",
          )
          .props.onCheckedChange(true),
      );
      await pressRow(EVENT_FORM_LABELS.notInvited);
      expect(screenText(tree!)).toMatch(/Alumni\s+3/);
      expect(screenText(tree!)).toMatch(/No base role\s+1/);
      await press(EVENT_FORM_LABELS.inviteWho("Alumni"));
      expect(heard(EVENT_FORM_LABELS.who)).toBe("Who, Everyone 2, Alumni 3");
      expect(heard(EVENT_FORM_LABELS.notInvited)).toBe(
        "Not invited, No base role",
      );
      expect(screenText(tree!)).toContain(EVENT_FORM_LABELS.invited);
      // Required stays a switch, to undo it, and the chooser says who.
      const required = () =>
        tree!.root.find(
          (node) =>
            node.props.label === EVENT_FORM_LABELS.required &&
            typeof node.props.onCheckedChange === "function",
        );
      expect(required().props.checked).toBe(true);
      expect(heard(EVENT_FORM_LABELS.chooseRequired)).toBe(
        `${EVENT_FORM_LABELS.chooseRequired}, Everyone`,
      );

      // The × in the same bubble leaves one out again, No base role too,
      // which Who's finder has no line for.
      await press(EVENT_FORM_LABELS.inviteWho("No base role"));
      expect(heard(EVENT_FORM_LABELS.notInvited)).toBe("Not invited, None");
      await press(EVENT_FORM_LABELS.removeWho("No base role"));
      expect(heard(EVENT_FORM_LABELS.notInvited)).toBe(
        "Not invited, No base role",
      );
      await press(EVENT_FORM_LABELS.inviteWho("No base role"));
      await press(EVENT_FORM_LABELS.create);
      expect(state.createEvent.mock.calls[0]![0]).toMatchObject({
        is_mandatory: true,
        optional_role_ids: ["alum"],
        excluded_role_ids: ["leave"],
        no_base_role: "optional",
      });
    });

    it("isn't drawn once the event is only for who is named", async () => {
      await drawNew();
      await pressRow(EVENT_FORM_LABELS.who);
      await press("Officers");
      expect(row(EVENT_FORM_LABELS.notInvited)).toBeUndefined();
    });

    it("an event from before the switches is still for everyone, and saves nothing untouched", async () => {
      state.target = targetOf(stored());
      await drawEdit();
      expect(heard(EVENT_FORM_LABELS.who)).toBe("Who, Everyone 6");
      expect(row(EVENT_FORM_LABELS.notInvited)).toBeUndefined();
      await press(EVENT_FORM_LABELS.save);
      expect(state.updateEvent).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("opens filled in from a Find a time's Make the event, and posts the event's card in its conversation (#7590)", async () => {
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    const trackCard = vi.fn(() => track);
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewEventScreen
            template={{
              key: "find-time:m1:o1",
              channelId: "brothers",
              draft: {
                ...eventFormDraftFrom({
                  name: "Exec retreat",
                  date: "2030-12-14",
                  startTime: "19:00",
                  endTime: "20:30",
                }),
              },
              track: trackCard,
            }}
            onClose={onClose}
            onCreated={onCreated}
          />
        </FrappUi>,
      );
    });
    await press(EVENT_FORM_LABELS.create);
    expect(trackCard).toHaveBeenCalledWith("brothers", "Exec retreat");
    expect(state.createEvent.mock.calls[0]![0]).toMatchObject({
      name: "Exec retreat",
      channel_id: "brothers",
      client_message_id: "client-e",
    });
    expect(onCreated).toHaveBeenCalledWith("e7", "Exec retreat");
  });

  const drawSchedule = async (track: {
    clientMessageId: string;
    failed: () => void;
    lost: () => void;
  }) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewEventScreen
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
            onClose={onClose}
            onCreated={onCreated}
          />
        </FrappUi>,
      );
    });
  };

  it("keeps a Schedule's card as the lasting row, and says so, when the event's card didn't post (#7590)", async () => {
    state.createEvent.mockImplementation(async () => ({
      id: "e7",
      card_posted: false,
    }));
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    await drawSchedule(track);
    await press(EVENT_FORM_LABELS.create);
    expect(track.lost).toHaveBeenCalledTimes(1);
    expect(track.failed).not.toHaveBeenCalled();
    expect(state.toasts).toEqual([
      expect.objectContaining({
        line: eventCardOutcomeCopy("Exec retreat", { cardLost: true }),
      }),
    ]);
    expect(onCreated).toHaveBeenCalledWith("e7", "Exec retreat");
  });

  it("takes back a Schedule's waiting card when the create's answer is lost (#7590)", async () => {
    state.createEvent.mockImplementation(async () => {
      throw new Error(EVENT_CREATE_UNCONFIRMED);
    });
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    await drawSchedule(track);
    await press(EVENT_FORM_LABELS.create);
    expect(track.failed).toHaveBeenCalledTimes(1);
    expect(track.lost).not.toHaveBeenCalled();
    expect(state.toasts).toEqual([
      { line: EVENT_CREATE_UNCONFIRMED, lasting: true },
    ]);
  });

  it("takes back a Schedule's waiting card when the create is refused (#7590)", async () => {
    state.createEvent.mockImplementation(async () => {
      throw new Error("refused");
    });
    const track = {
      clientMessageId: "client-e",
      failed: vi.fn(),
      lost: vi.fn(),
    };
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewEventScreen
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
            onClose={onClose}
            onCreated={onCreated}
          />
        </FrappUi>,
      );
    });
    await press(EVENT_FORM_LABELS.create);
    expect(track.failed).toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("draws no form for an event that is gone", async () => {
    state.gone = true;
    await drawEdit();
    expect(screenText(tree!)).toContain(EVENT_PAGE_WORDS.gone);
    expect(named(EVENT_FORM_LABELS.save)).toBeUndefined();
  });

  it("says who must come on a mixed event and draws no switch to flatten it (#7897)", async () => {
    state.target = targetOf(
      stored({
        attendance: {
          is_mandatory: false,
          others_invited: false,
          required_role_ids: ["r1"],
          optional_role_ids: ["r2"],
          excluded_role_ids: [],
        },
      }),
    );
    await drawEdit();
    expect(named(EVENT_FORM_LABELS.required)).toBeUndefined();
    expect(row(EVENT_FORM_LABELS.required)).toBeDefined();
    await type(EVENT_FORM_LABELS.name, "Alumni brunch");
    await press(EVENT_FORM_LABELS.save);
    expect(state.updateEvent.mock.calls[0]![0]).toMatchObject({
      id: "e1",
      body: { name: "Alumni brunch", scope: "instance" },
    });
    expect(state.updateEvent.mock.calls[0]![0].body).not.toHaveProperty(
      "required_role_ids",
    );
  });

  it("says in an error toast that a change didn't save, whose Try again saves it", async () => {
    state.updateEvent.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    state.target = targetOf(stored());
    await drawEdit();
    await type(EVENT_FORM_LABELS.name, "Alumni brunch");
    await press(EVENT_FORM_LABELS.save);
    const failed = state.toasts.at(-1) as unknown as {
      tone?: string;
      retry?: () => void;
    };
    expect(failed.tone).toBe("error");
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => failed.retry!());
    expect(onSaved).toHaveBeenCalledWith(false);
  });

  it("saves a one-time event's change to it alone, asking nothing", async () => {
    state.target = targetOf(stored());
    await drawEdit();
    expect(spokenTitle(tree!)).toBe(EVENT_FORM_LABELS.editTitle);
    await type(EVENT_FORM_LABELS.name, "Alumni brunch");
    await press(EVENT_FORM_LABELS.save);
    expect(screenText(tree!)).not.toContain(EVENT_FORM_WORDS.seriesTitle);
    expect(state.updateEvent).toHaveBeenCalledTimes(1);
    expect(state.updateEvent.mock.calls[0]![0]).toMatchObject({
      id: "e1",
      body: { name: "Alumni brunch", scope: "instance" },
    });
    expect(onSaved).toHaveBeenCalledWith(false);
  });

  it.each([
    ["This event", "instance"],
    ["All upcoming events", "series"],
  ] as const)(
    "asks Change which events? on a repeating one, and sends %s as %s",
    async (choice, scope) => {
      state.target = targetOf(stored({ recurrence_rule: "WEEKLY" }));
      await drawEdit();
      await type(EVENT_FORM_LABELS.name, "Alumni brunch");
      await press(EVENT_FORM_LABELS.save);
      expect(screenText(tree!)).toContain(EVENT_FORM_WORDS.seriesTitle);
      expect(state.updateEvent).not.toHaveBeenCalled();
      const radio = pressables().find(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          (node.props.accessibilityLabel as string).startsWith(choice),
      )!;
      await act(async () => radio.props.onPress());
      // The dialog's Save is the last Save drawn, over the header's.
      const saves = pressables().filter(
        (node) => node.props.accessibilityLabel === EVENT_FORM_LABELS.save,
      );
      await act(async () => saves.at(-1)!.props.onPress());
      expect(state.updateEvent).toHaveBeenCalledTimes(1);
      expect(state.updateEvent.mock.calls[0]![0].body).toMatchObject({
        name: "Alumni brunch",
        scope,
      });
    },
  );
});
