import { describe, expect, it, vi } from "vitest";
import { eventCardOutcomeCopy } from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  type EventFormBody,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { seriesRuleOf } from "@repo/validation";
import { editableEventOf } from "./event-edit-target";
import {
  createEventFromForm,
  eventFormGrants,
  saveEventEdit,
} from "./event-form";
import { EVENT_CREATE_UNCONFIRMED } from "./use-events";

const body: EventFormBody = {
  name: "Exec retreat",
  start_time: "2030-12-15T03:00:00.000Z",
  end_time: "2030-12-15T04:30:00.000Z",
  is_mandatory: false,
} as EventFormBody;

function schedule() {
  const track = { clientMessageId: "client-e", failed: vi.fn(), lost: vi.fn() };
  const template: EventFormTemplateOpening = {
    key: "find-time:m1:o1",
    channelId: "brothers",
    draft: {} as EventFormTemplateOpening["draft"],
    track: vi.fn(() => track),
  };
  return { track, template };
}

describe("createEventFromForm (#7590)", () => {
  it("posts a Schedule's card with the create, keyed to its placeholder", async () => {
    const { track, template } = schedule();
    const create = vi.fn(async () => ({ id: "e7", card_posted: true }));
    const toast = vi.fn();
    const outcome = await createEventFromForm(body, {
      cardIn: "brothers",
      template,
      create,
      toast,
    });
    expect(template.track).toHaveBeenCalledWith("brothers", "Exec retreat");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        channel_id: "brothers",
        client_message_id: "client-e",
      }),
    );
    expect(outcome).toEqual({ problem: null, eventId: "e7" });
    expect(track.lost).not.toHaveBeenCalled();
    expect(track.failed).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: EVENT_FORM_LABELS.created("Exec retreat"),
      }),
    );
  });

  it("keeps the durable row and says so when the event's card didn't post", async () => {
    const { track, template } = schedule();
    const toast = vi.fn();
    const outcome = await createEventFromForm(body, {
      cardIn: "brothers",
      template,
      create: async () => ({ id: "e7", card_posted: false }),
      toast,
    });
    expect(track.lost).toHaveBeenCalledTimes(1);
    expect(track.failed).not.toHaveBeenCalled();
    expect(outcome).toEqual({ problem: null, eventId: "e7" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: eventCardOutcomeCopy("Exec retreat", { cardLost: true }),
      }),
    );
  });

  it("takes the placeholder back when the answer was lost, and says to check the calendar", async () => {
    const { track, template } = schedule();
    const toast = vi.fn();
    const outcome = await createEventFromForm(body, {
      cardIn: "brothers",
      template,
      create: async () => {
        throw new Error(EVENT_CREATE_UNCONFIRMED);
      },
      toast,
    });
    // The outcome is unknown, so no "created" row is written.
    expect(track.lost).not.toHaveBeenCalled();
    expect(track.failed).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ problem: null, eventId: null });
    expect(toast).toHaveBeenCalledWith({
      line: EVENT_CREATE_UNCONFIRMED,
      lasting: true,
    });
  });

  it("takes the placeholder back and keeps the form open when the create is refused", async () => {
    const { track, template } = schedule();
    const toast = vi.fn();
    const outcome = await createEventFromForm(body, {
      cardIn: "brothers",
      template,
      create: async () => {
        throw new Error("refused");
      },
      toast,
    });
    expect(track.failed).toHaveBeenCalledTimes(1);
    expect(outcome.eventId).toBeNull();
    expect(outcome.problem?.line).toEqual(expect.any(String));
    expect(outcome.problem?.line).not.toBe("");
    expect(toast).not.toHaveBeenCalled();
  });

  it("sends the form's body alone, with no card, outside a Schedule", async () => {
    const create = vi.fn(async () => ({ id: "e8" }));
    const toast = vi.fn();
    await createEventFromForm(body, {
      cardIn: null,
      create,
      toast,
    });
    expect(create).toHaveBeenCalledWith(body);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: EVENT_FORM_LABELS.created("Exec retreat"),
      }),
    );
  });
});

describe("eventFormGrants", () => {
  it("uses events:update for setsRequirements and paid hold/loading without plus", () => {
    expect(
      eventFormGrants(["events:create"], {
        hold: "Subscription paused",
        loading: false,
      }),
    ).toEqual({
      setsRequirements: false,
      hold: "Subscription paused",
      loading: false,
    });

    expect(
      eventFormGrants(["events:update"], {
        hold: null,
        loading: true,
      }),
    ).toEqual({
      setsRequirements: true,
      hold: null,
      loading: true,
    });
  });

  it("lets plus refusal win over paid hold and treats either loading as loading", () => {
    expect(
      eventFormGrants(
        ["events:update"],
        { hold: "Subscription paused", loading: false },
        { refused: "Channel is read-only", loading: false },
      ),
    ).toEqual({
      setsRequirements: true,
      hold: "Channel is read-only",
      loading: false,
    });

    expect(
      eventFormGrants(
        undefined,
        { hold: "Subscription paused", loading: false },
        { refused: null, loading: true },
      ),
    ).toEqual({
      setsRequirements: false,
      hold: "Subscription paused",
      loading: true,
    });
  });
});

describe("saveEventEdit (#8141)", () => {
  function targetOf(row: Record<string, unknown>) {
    const event = editableEventOf(row)!;
    return {
      event,
      seriesRule: seriesRuleOf(event, null),
      parent: null,
      seriesStarts: [],
    };
  }

  it("returns leave from leavesAfterSave for instance and series edits", async () => {
    const single = targetOf({
      id: "e1",
      name: "Chapter",
      start_time: "2030-12-13T02:45:00.000Z",
      end_time: "2030-12-13T04:00:00.000Z",
      parent_event_id: null,
      recurrence_rule: null,
      location: "Alumni Hall",
      description: null,
      point_value: 10,
      is_mandatory: false,
      others_invited: true,
    });
    const mutateAsync = vi.fn(async () => ({ id: "e1" }));
    const saved = await saveEventEdit({
      target: single,
      patch: { name: "Chapter meeting" },
      scope: "instance",
      update: { mutateAsync },
    });
    expect(mutateAsync).toHaveBeenCalledWith({
      id: "e1",
      body: { name: "Chapter meeting", scope: "instance" },
    });
    expect(saved).toEqual({ leave: false, eventId: "e1" });

    // Editing a recurring occurrence's whole series targets the parent event;
    // when the server returns a different id, leavesAfterSave reports true.
    const occurrence = editableEventOf({
      id: "e-child",
      name: "Weekly",
      start_time: "2030-12-20T02:45:00.000Z",
      end_time: "2030-12-20T04:00:00.000Z",
      parent_event_id: "e-head",
      recurrence_rule: null,
      location: "Hall",
      description: null,
      point_value: 5,
      is_mandatory: false,
      others_invited: true,
    })!;
    const parent = editableEventOf({
      id: "e-head",
      name: "Weekly",
      start_time: "2030-12-13T02:45:00.000Z",
      end_time: "2030-12-13T04:00:00.000Z",
      parent_event_id: null,
      recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=5;TZID=UTC",
      location: "Hall",
      description: null,
      point_value: 5,
      is_mandatory: false,
      others_invited: true,
    })!;
    const seriesMutate = vi.fn(async () => ({ id: "e-head" }));
    const savedSeries = await saveEventEdit({
      target: {
        event: occurrence,
        seriesRule: seriesRuleOf(occurrence, parent),
        parent,
        seriesStarts: [],
      },
      patch: {
        recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=FR;COUNT=5;TZID=UTC",
      },
      scope: "series",
      update: { mutateAsync: seriesMutate },
    });
    expect(seriesMutate).toHaveBeenCalledWith({
      id: "e-head",
      body: {
        recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=FR;COUNT=5;TZID=UTC",
        scope: "series",
      },
    });
    // The occurrence is gone: what was saved is on the one that came back.
    expect(savedSeries).toEqual({ leave: true, eventId: "e-head" });
  });

  it("rethrows failures from update.mutateAsync", async () => {
    const single = targetOf({
      id: "e1",
      name: "Chapter",
      start_time: "2030-12-13T02:45:00.000Z",
      end_time: "2030-12-13T04:00:00.000Z",
      parent_event_id: null,
      recurrence_rule: null,
      location: null,
      description: null,
      point_value: 0,
      is_mandatory: false,
      others_invited: true,
    });
    const boom = new Error("server down");
    await expect(
      saveEventEdit({
        target: single,
        patch: { name: "Renamed" },
        scope: "instance",
        update: { mutateAsync: vi.fn(async () => Promise.reject(boom)) },
      }),
    ).rejects.toThrow("server down");
  });
});
