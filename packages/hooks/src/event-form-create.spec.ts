import { describe, expect, it, vi } from "vitest";
import { eventCardOutcomeCopy } from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  type EventFormBody,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { createEventFromForm } from "./event-form-create";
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
    expect(outcome.problem).toEqual(expect.any(String));
    expect(outcome.problem).not.toBe("");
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
