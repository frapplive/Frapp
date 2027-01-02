import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  calendarFormKey,
  EVENT_FORM_LABELS,
  eventFormDraftDuplicate,
  eventFormDraftFrom,
  eventFormDraftOfProposal,
  eventFormNotInvited,
  withEventFormCalendarOnly,
  withEventFormInvited,
  withEventFormType,
  withEventFormWhoRemoved,
  type EventFormDraft,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import {
  COMPOSER_CARD_WORDS,
  CREATE_CARD_WORDS,
  NO_BASE_ROLE_ENTRY,
  seriesRuleOf,
} from "@repo/validation";
import { forgetCreateDrafts, keptCreateDraft } from "./create-drafts";
import { editableEventOf } from "./event-edit-target";

const server = vi.hoisted(() => ({
  chapterId: "ch-1",
  viewerId: "u-1",
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  eventTypes: [{ id: "et-social", name: "Social", color_key: "pink" }] as {
    id: string;
    name: string;
    color_key: string | null;
  }[],
  /** `GET /v1/roles`; undefined while it is out. */
  roles: undefined as unknown,
}));

vi.mock("./use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-roles")>()),
  useRoles: () => ({ data: server.roles }),
}));

vi.mock("./use-frapp-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-frapp-client")>()),
  useActiveChapterId: () => server.chapterId,
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useViewerUserId: () => server.viewerId,
}));
vi.mock("./use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-events")>()),
  useCreateEvent: () => ({ mutateAsync: server.createEvent }),
  useUpdateEvent: () => ({ mutateAsync: server.updateEvent }),
}));
vi.mock("./use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-types")>()),
  useEventTypes: () => ({ data: server.eventTypes }),
}));
vi.mock("./use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
}));
vi.mock("./use-now", () => ({
  useNow: () => Date.parse("2030-12-01T12:00:00.000Z"),
}));

import {
  useEditEventForm,
  useNewEventForm,
  type EventFormGrants,
} from "./event-form";

const ALLOW_ALL: EventFormGrants = {
  setsRequirements: true,
  hold: null,
  loading: false,
};

function validDraft(overrides: Partial<EventFormDraft> = {}): EventFormDraft {
  return {
    ...eventFormDraftFrom({ date: "2030-12-20", name: "Chapter dinner" }),
    startTime: "18:00",
    endTime: "19:30",
    ...overrides,
  };
}

const CHAPTER_ROLES = [
  { id: "act", name: "Actives", system_key: "MEMBER" },
  {
    id: "alum",
    name: "Alumni",
    system_key: "ALUMNI",
    included_in_events: false,
  },
  { id: "abroad", name: "Studying abroad", included_in_events: true },
];
const withRoleOff = (id: string) =>
  CHAPTER_ROLES.map((role) =>
    role.id === id ? { ...role, included_in_events: false } : role,
  );

afterEach(() => {
  server.roles = undefined;
});

describe("useNewEventForm", () => {
  beforeEach(() => {
    forgetCreateDrafts();
    server.createEvent.mockReset();
    server.createEvent.mockResolvedValue({ id: "ev-new" });
    server.updateEvent.mockReset();
    server.updateEvent.mockResolvedValue({ id: "e1" });
  });

  afterEach(() => {
    forgetCreateDrafts();
  });

  it("waits while the card it came from says so (#9181)", () => {
    const opened = (hold: string | null) =>
      renderHook(() =>
        useNewEventForm({
          template: {
            key: "find-time:m1:o1",
            channelId: "ch-chat",
            draft: validDraft(),
            track: vi.fn(),
            hold,
          },
          fromCard: false,
          viewerId: "u-1",
          grants: ALLOW_ALL,
          onClose: vi.fn(),
          toast: vi.fn(),
          report: vi.fn(),
          lineTrack: "event-form: line",
        }),
      ).result.current.hold;
    expect(opened(null)).toBeNull();
    expect(opened("This event is already made")).toBe(
      "This event is already made",
    );
  });

  it("keeps drafts under seed > template > chat > calendar keys", () => {
    const template: EventFormTemplateOpening = {
      key: "template-key",
      channelId: "ch-chat",
      draft: validDraft({ name: "From template" }),
      track: vi.fn(),
    };
    const chat = {
      channelId: "ch-chat",
      post: vi.fn(async () => ({ ok: true as const })),
    };

    // 1. seed wins over template and chat
    const seeded = renderHook(() =>
      useNewEventForm({
        seed: { key: "seed-key", draft: validDraft({ name: "Seeded" }) },
        template,
        chat,
        fromCard: true,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      seeded.result.current.update({
        ...seeded.result.current.draft,
        name: "Seeded edit",
      }),
    );
    expect(
      keptCreateDraft<EventFormDraft>("u-1", "seed-key", "event")?.name,
    ).toBe("Seeded edit");

    // 2. template wins over chat
    const templated = renderHook(() =>
      useNewEventForm({
        template,
        chat,
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      templated.result.current.update({
        ...templated.result.current.draft,
        name: "Template edit",
      }),
    );
    expect(
      keptCreateDraft<EventFormDraft>("u-1", "template-key", "event")?.name,
    ).toBe("Template edit");

    // 3. chat wins over calendar
    const fromChat = renderHook(() =>
      useNewEventForm({
        chat,
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      fromChat.result.current.update({
        ...fromChat.result.current.draft,
        name: "Chat edit",
      }),
    );
    expect(
      keptCreateDraft<EventFormDraft>("u-1", "ch-chat", "event")?.name,
    ).toBe("Chat edit");

    // 4. calendar fallback uses calendarFormKey
    const fromCalendar = renderHook(() =>
      useNewEventForm({
        prefill: { date: "2030-12-20", name: "Prefilled" },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      fromCalendar.result.current.update({
        ...fromCalendar.result.current.draft,
        name: "Calendar edit",
      }),
    );
    expect(
      keptCreateDraft<EventFormDraft>(
        "u-1",
        calendarFormKey("ch-1", "2030-12-20", true),
        "event",
      )?.name,
    ).toBe("Calendar edit");
  });

  it("keeps what was typed for one day out of another's form", () => {
    const openOn = (date: string) =>
      renderHook(() =>
        useNewEventForm({
          prefill: { date },
          fromCard: false,
          viewerId: "u-1",
          grants: ALLOW_ALL,
          onClose: vi.fn(),
          toast: vi.fn(),
          report: vi.fn(),
          lineTrack: "event-form: line",
        }),
      ).result;
    const first = openOn("2030-12-20");
    act(() => first.current.update({ ...first.current.draft, name: "Dinner" }));
    expect(openOn("2030-12-21").current.draft).toMatchObject({
      name: "",
      date: "2030-12-21",
    });
    expect(openOn("2030-12-20").current.draft.name).toBe("Dinner");
  });

  it("sets problem when checkEventForm refuses and clears it on update", () => {
    const { result } = renderHook(() =>
      useNewEventForm({
        prefill: { date: "2030-12-20" },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() => result.current.submit());
    expect(result.current.problem?.field).toBe("name");
    expect(server.createEvent).not.toHaveBeenCalled();

    act(() =>
      result.current.update({
        ...result.current.draft,
        name: "Chapter dinner",
      }),
    );
    expect(result.current.problem).toBeNull();
  });

  it("stages a waiting composer card when chat.stage is provided", () => {
    const stage = vi.fn();
    const onClose = vi.fn();
    const { result } = renderHook(() =>
      useNewEventForm({
        chat: {
          channelId: "ch-general",
          post: vi.fn(async () => ({ ok: true as const })),
          stage,
        },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    expect(result.current.actionLabel).toBe(COMPOSER_CARD_WORDS.addToMessage);
    act(() => result.current.update(validDraft({ eventTypeId: "et-social" })));
    act(() => result.current.submit());
    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "event",
        draft: expect.objectContaining({ name: "Chapter dinner" }),
      }),
    );
    expect(server.createEvent).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("posts through chat.post with report and lineTrack when chat has no stage", async () => {
    const post = vi
      .fn()
      .mockResolvedValueOnce({ ok: true as const, unconfirmed: true as const })
      .mockRejectedValueOnce(new Error("boom"));
    const toast = vi.fn();
    const report = vi.fn();
    const onClose = vi.fn();

    const { result } = renderHook(() =>
      useNewEventForm({
        chat: { channelId: "ch-general", post },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose,
        toast,
        report,
        lineTrack: "event-form-screen: line",
      }),
    );
    act(() => result.current.update(validDraft()));
    act(() => result.current.submit());

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: CREATE_CARD_WORDS.eventUnconfirmed,
        track: "event-form-screen: line",
        lasting: true,
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);

    // Second render to verify report receives unexpected throws.
    forgetCreateDrafts();
    const second = renderHook(() =>
      useNewEventForm({
        chat: { channelId: "ch-general", post },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report,
        lineTrack: "event-form: line",
      }),
    );
    act(() => second.result.current.update(validDraft()));
    act(() => second.result.current.submit());
    await waitFor(() => expect(report).toHaveBeenCalledWith(expect.any(Error)));
  });

  it("makes the event, opens it, and settles what it was opened from", async () => {
    const onCreated = vi.fn();
    const settle = vi.fn();
    const toast = vi.fn();
    const { result } = renderHook(() =>
      useNewEventForm({
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        onCreated,
        settle,
        toast,
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() => result.current.update(validDraft({ name: "Formal" })));
    act(() => result.current.submit());

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("ev-new"));
    expect(settle).toHaveBeenCalledExactlyOnceWith("ev-new", "Formal");
    expect(server.createEvent).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: EVENT_FORM_LABELS.created("Formal"),
      }),
    );
  });

  it("holds Edit-in-composer until touched and re-stages with update copy", () => {
    const stage = vi.fn();
    const onClose = vi.fn();
    const initial = validDraft({ name: "Chapter dinner" });
    const { result } = renderHook(() =>
      useNewEventForm({
        chat: {
          channelId: "ch-general",
          post: vi.fn(async () => ({ ok: true as const })),
          stage,
          editing: initial,
        },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    expect(result.current.editing).toBe(true);
    expect(result.current.heading).toBe(COMPOSER_CARD_WORDS.editTitle.event);
    expect(result.current.actionLabel).toBe(COMPOSER_CARD_WORDS.update);
    expect(result.current.hold).toBe(COMPOSER_CARD_WORDS.unchanged);

    act(() =>
      result.current.update({
        ...result.current.draft,
        name: "Chapter dinner (updated)",
      }),
    );
    expect(result.current.hold).toBeNull();

    act(() => result.current.submit());
    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "event",
        draft: expect.objectContaining({ name: "Chapter dinner (updated)" }),
      }),
    );
    expect(server.createEvent).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("settles what it was opened from once it has gone, and moves nothing", async () => {
    let answer: (made: unknown) => void = () => undefined;
    server.createEvent.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    const moves = { onClose: vi.fn(), onCreated: vi.fn() };
    const settle = vi.fn();
    const { result, unmount } = renderHook(() =>
      useNewEventForm({
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        ...moves,
        settle,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() => result.current.update(validDraft({ name: "Formal" })));
    act(() => result.current.submit());
    unmount();
    await act(async () => answer({ id: "ev-new" }));
    expect(settle).toHaveBeenCalledExactlyOnceWith("ev-new", "Formal");
    expect(moves.onCreated).not.toHaveBeenCalled();
    expect(moves.onClose).not.toHaveBeenCalled();
  });

  it("clears the staged card with stage(null) on at-once create from Edit-in-composer", async () => {
    const stage = vi.fn();
    const onCreated = vi.fn();
    const initial = validDraft({ name: "Chapter dinner" });
    const { result } = renderHook(() =>
      useNewEventForm({
        chat: {
          channelId: "ch-general",
          post: vi.fn(async () => ({ ok: true as const })),
          stage,
          editing: initial,
        },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        onCreated,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      result.current.update(
        withEventFormCalendarOnly(result.current.draft, true),
      ),
    );
    expect(result.current.actionLabel).toBe(EVENT_FORM_LABELS.create);

    act(() => result.current.submit());
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("ev-new"));
    expect(server.createEvent).toHaveBeenCalledTimes(1);
    expect(stage).toHaveBeenCalledTimes(1);
    expect(stage).toHaveBeenCalledWith(null);
  });

  it("asks before it closes on what was typed over a suggestion's event, then drops it", () => {
    const open = () =>
      renderHook(() =>
        useNewEventForm({
          seed: {
            key: "suggestion:s1",
            draft: validDraft({ name: "Book the DJ" }),
          },
          fromCard: false,
          viewerId: "u-1",
          grants: ALLOW_ALL,
          onClose: vi.fn(),
          toast: vi.fn(),
          report: vi.fn(),
          lineTrack: "event-form: line",
        }),
      );
    const { result, unmount } = open();
    expect(result.current.changed).toBe(false);
    act(() =>
      result.current.update({ ...result.current.draft, name: "Formal" }),
    );
    expect(result.current.changed).toBe(true);
    act(() => result.current.close());
    unmount();
    expect(open().result.current.draft.name).toBe("Book the DJ");
  });

  it("drops an unseeded edit draft on close but keeps a card's draft", () => {
    const onCloseEdit = vi.fn();
    const editing = validDraft({ name: "Waiting card" });
    const editingHook = renderHook(() =>
      useNewEventForm({
        chat: {
          channelId: "ch-general",
          post: vi.fn(async () => ({ ok: true as const })),
          stage: vi.fn(),
          editing,
        },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: onCloseEdit,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      editingHook.result.current.update({
        ...editingHook.result.current.draft,
        name: "Unsaved tweak",
      }),
    );
    expect(editingHook.result.current.draft.name).toBe("Unsaved tweak");
    act(() => editingHook.result.current.close());
    expect(onCloseEdit).toHaveBeenCalledTimes(1);
    editingHook.unmount();

    // Re-opening Edit event starts from the waiting card's draft, not the dropped tweak.
    const reopened = renderHook(() =>
      useNewEventForm({
        chat: {
          channelId: "ch-general",
          post: vi.fn(async () => ({ ok: true as const })),
          stage: vi.fn(),
          editing,
        },
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    expect(reopened.result.current.draft.name).toBe("Waiting card");
    expect(reopened.result.current.hold).toBe(COMPOSER_CARD_WORDS.unchanged);

    const onCloseSeed = vi.fn();
    const seededHook = renderHook(() =>
      useNewEventForm({
        seed: { key: "seed-key", draft: validDraft({ name: "Seeded card" }) },
        fromCard: true,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: onCloseSeed,
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
      }),
    );
    act(() =>
      seededHook.result.current.update({
        ...seededHook.result.current.draft,
        name: "Kept across close",
      }),
    );
    expect(seededHook.result.current.changed).toBe(false);
    act(() => seededHook.result.current.close());
    expect(onCloseSeed).toHaveBeenCalledTimes(1);
    expect(
      keptCreateDraft<EventFormDraft>("u-1", "seed-key", "event")?.name,
    ).toBe("Kept across close");
  });
});

describe("whom Everyone leaves out of a new event (#8816)", () => {
  beforeEach(() => {
    forgetCreateDrafts();
    server.createEvent.mockReset();
    server.createEvent.mockResolvedValue({ id: "ev-new" });
  });
  afterEach(() => forgetCreateDrafts());

  const open = (over: Partial<Parameters<typeof useNewEventForm>[0]> = {}) =>
    renderHook(() =>
      useNewEventForm({
        fromCard: false,
        viewerId: "u-1",
        grants: ALLOW_ALL,
        onClose: vi.fn(),
        toast: vi.fn(),
        report: vi.fn(),
        lineTrack: "event-form: line",
        ...over,
      }),
    );
  const sent = () => server.createEvent.mock.calls[0]?.[0];

  it("lays them on a form opened before the roles loaded, and doesn't count that as a change", () => {
    const { result, rerender } = open();
    expect(eventFormNotInvited(result.current.draft)).toEqual([]);
    server.roles = CHAPTER_ROLES;
    rerender();
    expect(eventFormNotInvited(result.current.draft)).toEqual([
      "alum",
      NO_BASE_ROLE_ENTRY,
    ]);
    expect(result.current.changed).toBe(false);
  });

  it("follows a switch flipped after a draft was kept, and keeps who was invited", () => {
    server.roles = CHAPTER_ROLES;
    const first = open();
    act(() =>
      first.result.current.update(
        withEventFormInvited(
          { ...first.result.current.draft, name: "Formal" },
          "alum",
        ),
      ),
    );
    first.unmount();
    server.roles = withRoleOff("abroad");
    const { result, rerender } = open();
    expect(result.current.restored).toBe(true);
    expect(result.current.draft.attendance.roles.alum).toBe("optional");
    expect(eventFormNotInvited(result.current.draft).sort()).toEqual([
      "abroad",
      NO_BASE_ROLE_ENTRY,
    ]);
    // Turned back on: they follow Everyone again.
    server.roles = CHAPTER_ROLES;
    rerender();
    expect(eventFormNotInvited(result.current.draft)).toEqual([
      NO_BASE_ROLE_ENTRY,
    ]);
  });

  it("sends whom the form showed left out, and members with no base role only when invited", async () => {
    server.roles = CHAPTER_ROLES;
    const { result } = open();
    act(() => result.current.update(validDraft()));
    act(() => result.current.submit());
    await waitFor(() => expect(sent()).toBeDefined());
    expect(sent()).toMatchObject({ excluded_role_ids: ["alum"] });
    expect("no_base_role" in sent()).toBe(false);

    server.createEvent.mockClear();
    const second = open();
    act(() => second.result.current.update(validDraft()));
    act(() =>
      second.result.current.update(
        withEventFormInvited(
          withEventFormInvited(second.result.current.draft, "alum"),
          NO_BASE_ROLE_ENTRY,
        ),
      ),
    );
    act(() => second.result.current.submit());
    await waitFor(() => expect(sent()).toBeDefined());
    expect(sent()).toMatchObject({
      optional_role_ids: ["alum"],
      no_base_role: "optional",
    });
    expect("excluded_role_ids" in sent()).toBe(false);
  });

  it("leaves today's roles out of a Duplicate, a proposed event and a picked type", () => {
    server.roles = CHAPTER_ROLES;
    const before = editableEventOf({
      id: "e-old",
      name: "Chapter",
      start_time: "2030-12-13T02:45:00.000Z",
      end_time: "2030-12-13T04:00:00.000Z",
      point_value: 10,
      is_mandatory: true,
      others_invited: true,
    })!;
    const copy = open({
      seed: {
        key: "dup",
        draft: eventFormDraftDuplicate(before, new Date(2030, 11, 14)),
      },
    });
    expect(eventFormNotInvited(copy.result.current.draft)).toEqual([
      "alum",
      NO_BASE_ROLE_ENTRY,
    ]);
    expect(copy.result.current.draft.required).toBe(true);

    const proposed = open({
      seed: {
        key: "ask:1",
        draft: eventFormDraftOfProposal(
          {
            name: "Mixer",
            start_time: "2030-12-13T02:45:00.000Z",
            end_time: "2030-12-13T04:00:00.000Z",
            point_value: 5,
            is_mandatory: false,
            attendance: {
              everyone: "optional",
              off: ["alum"],
              roles: { alum: "optional" },
            },
          },
          "",
        ),
      },
      fromCard: true,
    });
    expect(proposed.result.current.draft.attendance.roles.alum).toBe(
      "optional",
    );
    expect(eventFormNotInvited(proposed.result.current.draft)).toEqual([
      NO_BASE_ROLE_ENTRY,
    ]);

    const typed = open();
    act(() =>
      typed.result.current.update(
        withEventFormType(typed.result.current.draft, {
          id: "et-1",
          name: "Chapter",
          point_value: 10,
          is_mandatory: true,
        }),
      ),
    );
    expect(typed.result.current.draft.attendance.everyone).toBe("required");
    expect(eventFormNotInvited(typed.result.current.draft)).toEqual([
      "alum",
      NO_BASE_ROLE_ENTRY,
    ]);
  });

  it("puts them on the draft a waiting card carries", () => {
    server.roles = CHAPTER_ROLES;
    const stage = vi.fn();
    const { result } = open({
      chat: { channelId: "ch-general", post: vi.fn(), stage },
    });
    act(() => result.current.update(validDraft()));
    act(() => result.current.submit());
    const [card] = stage.mock.calls[0]!;
    expect(card.send.input.excluded_role_ids).toEqual(["alum"]);
    expect(card.draft.attendance.off).toEqual(["alum", NO_BASE_ROLE_ENTRY]);
  });
});

describe("useEditEventForm", () => {
  beforeEach(() => {
    forgetCreateDrafts();
    server.updateEvent.mockReset();
    server.updateEvent.mockResolvedValue({ id: "e1" });
  });

  afterEach(() => {
    forgetCreateDrafts();
  });

  function targetOf(overrides: Record<string, unknown> = {}) {
    const event = editableEventOf({
      id: "e1",
      name: "Chapter",
      start_time: "2030-12-13T02:45:00.000Z",
      end_time: "2030-12-13T04:00:00.000Z",
      parent_event_id: null,
      recurrence_rule: null,
      location: "Alumni Hall",
      description: "Bring dues.",
      point_value: 10,
      is_mandatory: true,
      others_invited: true,
      ...overrides,
    })!;
    return {
      event,
      seriesRule: seriesRuleOf(event, null),
      parent: null,
      seriesStarts: [],
    };
  }

  it("closes without a request when nothing changed", () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const { result } = renderHook(() =>
      useEditEventForm({
        target: targetOf(),
        onClose,
        onSaved,
        grants: ALLOW_ALL,
        toast: vi.fn(),
      }),
    );
    act(() => result.current.submit());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(server.updateEvent).not.toHaveBeenCalled();
  });

  it("moves nobody on an event from before the switches (#8816)", async () => {
    const onClose = vi.fn();
    server.roles = CHAPTER_ROLES;
    const target = targetOf();
    const { result } = renderHook(() =>
      useEditEventForm({
        target,
        onClose,
        onSaved: vi.fn(),
        grants: ALLOW_ALL,
        toast: vi.fn(),
      }),
    );
    expect(eventFormNotInvited(result.current.draft)).toEqual([]);
    act(() => result.current.submit());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(server.updateEvent).not.toHaveBeenCalled();
  });

  it("shows who the event leaves out, whether the roles load before or after", async () => {
    const stored = {
      is_mandatory: false,
      excluded_role_ids: ["alum"],
      no_base_role: "not_invited",
      base_role_ids: ["act", "alum"],
    };
    const target = targetOf(stored);
    const { result, rerender } = renderHook(() =>
      useEditEventForm({
        target,
        onClose: vi.fn(),
        onSaved: vi.fn(),
        grants: ALLOW_ALL,
        toast: vi.fn(),
      }),
    );
    server.roles = withRoleOff("abroad");
    rerender();
    // Studying abroad's switch went off after the event was made.
    expect(eventFormNotInvited(result.current.draft)).toEqual([
      "alum",
      NO_BASE_ROLE_ENTRY,
    ]);
    act(() =>
      result.current.update(withEventFormInvited(result.current.draft, "alum")),
    );
    act(() => result.current.submit());
    await waitFor(() => expect(server.updateEvent).toHaveBeenCalled());
    expect(server.updateEvent.mock.calls[0]?.[0].body).toEqual({
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: ["alum"],
      excluded_role_ids: [],
      no_base_role: "not_invited",
      scope: "instance",
    });
  });

  it("puts an invited role back under Not invited, and saves nothing then", () => {
    server.roles = CHAPTER_ROLES;
    const target = targetOf({
      is_mandatory: false,
      excluded_role_ids: ["alum"],
    });
    const onClose = vi.fn();
    const { result } = renderHook(() =>
      useEditEventForm({
        target,
        onClose,
        onSaved: vi.fn(),
        grants: ALLOW_ALL,
        toast: vi.fn(),
      }),
    );
    act(() =>
      result.current.update(withEventFormInvited(result.current.draft, "alum")),
    );
    expect(eventFormNotInvited(result.current.draft)).toEqual([]);
    act(() =>
      result.current.update(
        withEventFormWhoRemoved(result.current.draft, "role", "alum"),
      ),
    );
    expect(eventFormNotInvited(result.current.draft)).toEqual(["alum"]);
    act(() => result.current.submit());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(server.updateEvent).not.toHaveBeenCalled();
  });

  it("asks scope on a repeating event and pickScope sends the picked scope", async () => {
    const onSaved = vi.fn();
    const toast = vi.fn();
    const repeating = targetOf({
      recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=10;TZID=UTC",
    });
    const { result } = renderHook(() =>
      useEditEventForm({
        target: repeating,
        onClose: vi.fn(),
        onSaved,
        grants: ALLOW_ALL,
        toast,
      }),
    );
    act(() =>
      result.current.update({
        ...result.current.draft,
        name: "Weekly chapter",
      }),
    );
    act(() => result.current.submit());
    expect(result.current.asking).toBe(true);
    expect(server.updateEvent).not.toHaveBeenCalled();

    act(() => result.current.pickScope("series"));
    expect(result.current.asking).toBe(false);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(false));
    expect(server.updateEvent).toHaveBeenCalledWith({
      id: "e1",
      body: { name: "Weekly chapter", scope: "series" },
    });
    expect(toast).toHaveBeenCalledWith({ line: EVENT_FORM_LABELS.saved });
  });

  it("settles with the event the save is on, whoever is still looking", async () => {
    const opened = (
      overrides: Record<string, unknown>,
      change: Partial<EventFormDraft>,
    ) => {
      const calls = { onSaved: vi.fn(), settle: vi.fn() };
      const target = targetOf(overrides);
      const hook = renderHook(() =>
        useEditEventForm({
          target,
          onClose: vi.fn(),
          ...calls,
          grants: ALLOW_ALL,
          toast: vi.fn(),
        }),
      );
      act(() =>
        hook.result.current.update({
          ...hook.result.current.draft,
          ...change,
        }),
      );
      act(() => hook.result.current.submit());
      return { ...hook, ...calls };
    };
    const one = opened({}, { name: "Chapter meeting" });
    one.unmount();
    await waitFor(() =>
      expect(one.settle).toHaveBeenCalledExactlyOnceWith("e1"),
    );
    expect(one.onSaved).not.toHaveBeenCalled();

    // New times make the series again, and "e1" isn't in it.
    const repeats = {
      recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=10;TZID=UTC",
    };
    for (const [answered, on] of [
      [{ id: "e-head" }, "e-head"],
      [undefined, null],
    ] as const) {
      server.updateEvent.mockResolvedValue(answered);
      const series = opened(repeats, {
        endDate: "2030-12-14",
        endTime: "23:00",
      });
      act(() => series.result.current.pickScope("series"));
      await waitFor(() =>
        expect(series.settle).toHaveBeenCalledExactlyOnceWith(on),
      );
      series.unmount();
    }
  });

  it("shows seriesRefused when a series save fails after asking", async () => {
    server.updateEvent.mockRejectedValueOnce(new Error("boom"));
    const repeating = targetOf({
      recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=10;TZID=UTC",
    });
    const { result } = renderHook(() =>
      useEditEventForm({
        target: repeating,
        onClose: vi.fn(),
        onSaved: vi.fn(),
        grants: ALLOW_ALL,
        toast: vi.fn(),
      }),
    );
    act(() =>
      result.current.update({
        ...result.current.draft,
        name: "Weekly chapter",
      }),
    );
    act(() => result.current.submit());
    expect(result.current.asking).toBe(true);
    act(() => result.current.pickScope("series"));

    await waitFor(() =>
      expect(result.current.failure?.line).toBe(
        EVENT_FORM_LABELS.seriesRefused,
      ),
    );
  });
});
