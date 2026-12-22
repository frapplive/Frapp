import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import {
  takeAttendanceKeys,
  takeAttendanceRefusal,
  useAttendanceRoster,
  useMarkAllHere,
  useSetAttendanceMark,
} from "./use-take-attendance";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/**
 * Take attendance's reads and writes (#6449, #7000), against the API's own
 * response shapes.
 */

const row: components["schemas"]["AttendanceRosterRowDto"] = {
  user_id: "member-1",
  display_name: "Member One",
  avatar_url: null,
  invited: true,
  required: true,
  status: "PRESENT",
  marked_by: "officer-1",
  marked_by_name: "Officer One",
  marked_at: "2026-11-15T19:05:00.000Z",
  check_in_time: null,
  study_minutes: null,
  excuse: null,
};

const roster: components["schemas"]["AttendanceRosterDto"] = {
  event_id: "event-1",
  closed: false,
  counts: { here: 1, late: 0, excused: 0, absent: 0, not_marked: 0 },
  study_minutes: null,
  rows: [row],
};

const ok = <T,>(data: T) => ({
  data,
  response: { ok: true, status: 200 },
});
const refused = (status: number, code: string, message?: string) => ({
  error: { statusCode: status, code, message },
  response: { ok: false, status },
});

describe("useAttendanceRoster", () => {
  it("reads the organizer's list under the event's attendance key", async () => {
    const client = { GET: vi.fn().mockResolvedValue(ok(roster)) };
    const wrapper = createHookWrapper({ client });

    const { result } = renderHook(() => useAttendanceRoster("event-1"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toEqual(roster));
    expect(client.GET).toHaveBeenCalledWith(
      "/v1/events/{eventId}/attendance/roster",
      {
        signal: expect.any(AbortSignal),
        params: { path: { eventId: "event-1" } },
      },
    );
    expect(takeAttendanceKeys.roster("event-1").slice(0, 2)).toEqual([
      "attendance",
      "event-1",
    ]);
  });

  it("reads nothing while the screen holds it back", () => {
    const client = { GET: vi.fn() };
    const wrapper = createHookWrapper({ client });
    renderHook(() => useAttendanceRoster("event-1", { enabled: false }), {
      wrapper,
    });
    expect(client.GET).not.toHaveBeenCalled();
  });
});

describe("useSetAttendanceMark", () => {
  it("sends the mark, null to clear, and refreshes the event's attendance", async () => {
    const client = { PUT: vi.fn().mockResolvedValue(ok(row)) };
    const queryClient = createTestQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createHookWrapper({ client, queryClient });

    const { result } = renderHook(() => useSetAttendanceMark(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        eventId: "event-1",
        userId: "member-1",
        status: null,
      }),
    );

    expect(client.PUT).toHaveBeenCalledWith(
      "/v1/events/{eventId}/attendance/marks/{userId}",
      {
        params: { path: { eventId: "event-1", userId: "member-1" } },
        body: { status: null },
      },
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["attendance", "event-1"],
    });
    // A mark moves points, so the totals and the board re-read too.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["points"] });
    // And study hours, at an event that counts them.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["study-hours"] });
  });

  it("sends how long they studied only when a host gave a time", async () => {
    const client = { PUT: vi.fn().mockResolvedValue(ok(row)) };
    const { result } = renderHook(() => useSetAttendanceMark(), {
      wrapper: createHookWrapper({ client }),
    });
    const mark = { eventId: "event-1", userId: "member-1" };
    await act(async () => {
      await result.current.mutateAsync({
        ...mark,
        status: "PRESENT",
        minutes: 90,
      });
      await result.current.mutateAsync({
        ...mark,
        status: "LATE",
        minutes: null,
      });
    });
    expect(client.PUT.mock.calls.map(([, { body }]) => body)).toEqual([
      { status: "PRESENT", study_minutes: 90 },
      // The API refuses `study_minutes` anywhere hours aren't counted.
      { status: "LATE" },
    ]);
  });

  it.each([
    [403, "attendance.mark.not_invited"],
    [409, "attendance.mark.absent_by_officer"],
  ])(
    "re-reads after a %i refusal that means the list was behind",
    async (status, code) => {
      const client = { PUT: vi.fn().mockResolvedValue(refused(status, code)) };
      const queryClient = createTestQueryClient();
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const wrapper = createHookWrapper({ client, queryClient });

      const { result } = renderHook(() => useSetAttendanceMark(), {
        wrapper,
      });
      await act(async () => {
        await expect(
          result.current.mutateAsync({
            eventId: "event-1",
            userId: "member-1",
            status: "LATE",
          }),
        ).rejects.toMatchObject({ statusCode: status });
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["attendance", "event-1"],
      });
    },
  );

  it("leaves the list alone on a failure that says nothing about it", async () => {
    const client = {
      PUT: vi.fn().mockResolvedValue(refused(500, "internal")),
    };
    const queryClient = createTestQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createHookWrapper({ client, queryClient });

    const { result } = renderHook(() => useSetAttendanceMark(), { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({
          eventId: "event-1",
          userId: "member-1",
          status: "PRESENT",
        }),
      ).rejects.toMatchObject({ statusCode: 500 });
    });
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("useMarkAllHere", () => {
  it("sends who to mark and answers what the server marked", async () => {
    const answer: components["schemas"]["MarkAttendanceHereResultDto"] = {
      marked: ["member-2"],
      already_marked: 1,
      not_invited: 0,
    };
    const client = { POST: vi.fn().mockResolvedValue(ok(answer)) };
    const wrapper = createHookWrapper({ client });

    const { result } = renderHook(() => useMarkAllHere(), { wrapper });
    let got: unknown;
    await act(async () => {
      got = await result.current.mutateAsync({
        eventId: "event-1",
        userIds: ["member-1", "member-2"],
      });
    });

    expect(got).toEqual(answer);
    expect(client.POST).toHaveBeenCalledWith(
      "/v1/events/{eventId}/attendance/marks/here",
      {
        params: { path: { eventId: "event-1" } },
        body: { user_ids: ["member-1", "member-2"] },
      },
    );
  });
});

describe("takeAttendanceRefusal", () => {
  it("prefers the server's words, which say which rule refused", () => {
    expect(
      takeAttendanceRefusal({
        code: "attendance.organizer_only",
        message:
          "This event carries points, so an officer who can edit events takes its attendance.",
      }),
    ).toMatch(/carries points/);
  });

  it("has its own words for each code when the message is missing", () => {
    for (const code of [
      "attendance.organizer_only",
      "attendance.mark.not_open",
      "attendance.mark.not_invited",
      "attendance.mark.own_excused",
      "attendance.mark.absent_by_officer",
      "attendance.mark.excused_not_yours",
    ]) {
      expect(takeAttendanceRefusal({ code })).toEqual(expect.any(String));
    }
  });

  it("leaves anything else to the screen's own failure line", () => {
    expect(takeAttendanceRefusal({ statusCode: 500 })).toBeNull();
    expect(
      takeAttendanceRefusal({ code: "chapter.module.disabled", message: "x" }),
    ).toBeNull();
  });
});
