/**
 * `useMinutesDetails` (#7897 row 11): Edit details sends the event's
 * change to the event, the kind to the minutes on the version read, or
 * through the open editor's own save.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMinutesDetails } from "./minutes-details";
import { localMoment, minutesDetailsDraftOf } from "./minutes-menu";
import type { MeetingMinutes } from "./use-meetings";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  event: undefined as Record<string, unknown> | undefined,
  eventFailed: false,
  updateEvent: vi.fn(),
  updateMeeting: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock("./use-user", () => ({
  usePermissionList: () => state.permissions,
}));
vi.mock("./use-events", () => ({
  useEvent: () => ({ data: state.event, isError: state.eventFailed }),
  useUpdateEvent: () => ({ mutateAsync: state.updateEvent }),
}));
vi.mock("./use-meetings", () => ({
  useUpdateMeeting: () => ({ mutateAsync: state.updateMeeting }),
}));

const START = localMoment("2026-12-06", "18:00")!.toISOString();
const END = localMoment("2026-12-06", "19:00")!.toISOString();

function minutes(): MeetingMinutes {
  return {
    id: "m1",
    event_id: "e1",
    event_name: "Chapter",
    event_start_time: START,
    event_end_time: END,
    meeting_type: "chapter",
    other_label: null,
    updated_at: "2026-12-06T23:30:00.000Z",
  } as unknown as MeetingMinutes;
}

beforeEach(() => {
  state.permissions = ["*"];
  state.event = { id: "e1", start_time: START, end_time: END };
  state.eventFailed = false;
  state.updateEvent = vi.fn(async () => ({}));
  state.updateMeeting = vi.fn(async () => ({}));
  state.invalidate = vi.fn();
});

describe("useMinutesDetails", () => {
  it("sends a rename to the event, and the kind to the minutes on the version read", async () => {
    const { result } = renderHook(() => useMinutesDetails(minutes()));
    const draft = {
      ...minutesDetailsDraftOf(minutes()),
      name: "Chapter 12",
      type: { meeting_type: "other" as const, other_label: " Retreat " },
    };
    let answer: unknown;
    await act(async () => {
      answer = await result.current.save(draft);
    });
    expect(answer).toEqual({ ok: true });
    expect(state.updateEvent).toHaveBeenCalledWith({
      id: "e1",
      body: { name: "Chapter 12" },
    });
    expect(state.updateMeeting).toHaveBeenCalledWith({
      id: "m1",
      body: {
        expected_updated_at: "2026-12-06T23:30:00.000Z",
        meeting_type: "other",
        other_label: "Retreat",
      },
    });
  });

  it("saves the kind through an open editor, and says so when it didn't land", async () => {
    const saveType = vi.fn(async () => false);
    const { result } = renderHook(() => useMinutesDetails(minutes(), saveType));
    let answer: { ok: boolean } | undefined;
    await act(async () => {
      answer = await result.current.save({
        ...minutesDetailsDraftOf(minutes()),
        type: { meeting_type: "exec", other_label: "" },
      });
    });
    expect(saveType).toHaveBeenCalledWith({
      meeting_type: "exec",
      other_label: "",
    });
    expect(state.updateMeeting).not.toHaveBeenCalled();
    expect(answer?.ok).toBe(false);
  });

  it("shows no times until the event reads, nor when its read failed", () => {
    state.event = undefined;
    state.eventFailed = true;
    const { result } = renderHook(() => useMinutesDetails(minutes()));
    expect(result.current.canEditEvent).toBe(true);
    expect(result.current.timesShown).toBe(false);
  });

  it("edits only the kind for a viewer who can't edit events", async () => {
    state.permissions = ["members:view"];
    const { result } = renderHook(() => useMinutesDetails(minutes()));
    expect(result.current.canEditEvent).toBe(false);
    await act(async () => {
      await result.current.save({
        ...minutesDetailsDraftOf(minutes()),
        name: "Renamed",
      });
    });
    expect(state.updateEvent).not.toHaveBeenCalled();
  });
});
