import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn();
const byHand = vi.fn();
const rollCall = vi.fn();
vi.mock("./use-attendance", () => ({
  useUpdateAttendanceStatus: () => ({ mutateAsync: update }),
  useMarkAttendanceByHand: () => ({ mutateAsync: byHand }),
  useRollCall: () => ({ mutateAsync: rollCall }),
}));

const { useMarkEventRosterRow, useTickEventRosterRow } =
  await import("./use-mark-event-roster");

const withRow = {
  userId: "u-1",
  displayName: "Ava Brooks",
  attendanceId: "att-1",
};
const noRow = { userId: "u-2", displayName: "Marcus Lee", attendanceId: null };

function markRow() {
  return renderHook(() => useMarkEventRosterRow("evt-1", "me")).result.current;
}

describe("useMarkEventRosterRow", () => {
  beforeEach(() => {
    update.mockReset().mockResolvedValue({});
    byHand.mockReset();
    rollCall.mockReset().mockResolvedValue(undefined);
  });

  it("changes a row that exists in place", async () => {
    await markRow()(withRow, "LATE");
    expect(update).toHaveBeenCalledWith({
      eventId: "evt-1",
      userId: "u-1",
      body: { status: "LATE" },
    });
    expect(byHand).not.toHaveBeenCalled();
  });

  // The PATCH 404s without a row: the "Not here" rows during check-in.
  it("records a member with no row by hand", async () => {
    byHand.mockResolvedValue({
      marked: ["u-2"],
      already_marked: 0,
      not_invited: 0,
    });
    await markRow()(noRow, "EXCUSED");
    expect(byHand).toHaveBeenCalledWith({
      eventId: "evt-1",
      userIds: ["u-2"],
      status: "EXCUSED",
    });
    expect(update).not.toHaveBeenCalled();
  });

  // #6288: Present on someone not here yet counts as their check-in.
  it("marks a member with no row Present through the roll call", async () => {
    await markRow()(noRow, "PRESENT");
    expect(rollCall).toHaveBeenCalledWith({
      eventId: "evt-1",
      userId: "u-2",
      ticked: true,
    });
    expect(byHand).not.toHaveBeenCalled();
  });

  it("marks the viewer's own row Present by hand, never as a roll-call tick", async () => {
    byHand.mockResolvedValue({
      marked: ["me"],
      already_marked: 0,
      not_invited: 0,
    });
    await markRow()({ ...noRow, userId: "me" }, "PRESENT");
    expect(rollCall).not.toHaveBeenCalled();
    expect(byHand).toHaveBeenCalledWith({
      eventId: "evt-1",
      userIds: ["me"],
      status: "PRESENT",
    });
  });

  it("changes the row when they checked in since the roster was read", async () => {
    byHand.mockResolvedValue({ marked: [], already_marked: 1, not_invited: 0 });
    await markRow()(noRow, "LATE");
    expect(update).toHaveBeenCalledWith({
      eventId: "evt-1",
      userId: "u-2",
      body: { status: "LATE" },
    });
  });

  it("says so when the server leaves the member out", async () => {
    byHand.mockResolvedValue({ marked: [], already_marked: 0, not_invited: 1 });
    await expect(markRow()(noRow, "LATE")).rejects.toThrow(
      "Marcus Lee isn't on this event's list.",
    );
  });
});

describe("useTickEventRosterRow", () => {
  const tickRow = () =>
    renderHook(() => useTickEventRosterRow("evt-1")).result.current;
  const refusal = (code: string) =>
    Object.assign(new Error("refused"), { statusCode: 409, code });

  beforeEach(() => {
    rollCall.mockReset();
    update.mockReset().mockResolvedValue({});
  });

  it("ticks and unticks", async () => {
    rollCall.mockResolvedValue(undefined);
    await tickRow()({ userId: "u-2" }, true);
    await tickRow()({ userId: "u-2" }, false);
    expect(rollCall.mock.calls).toEqual([
      [{ eventId: "evt-1", userId: "u-2", ticked: true }],
      [{ eventId: "evt-1", userId: "u-2", ticked: false }],
    ]);
  });

  it("takes a tick that finds them already in as done", async () => {
    rollCall.mockRejectedValue(refusal("attendance.already_checked_in"));
    await expect(tickRow()({ userId: "u-2" }, true)).resolves.toBeUndefined();
  });

  it("sets Present over a status someone set since the roster was read", async () => {
    rollCall.mockRejectedValue(refusal("attendance.roll_call.has_row"));
    await tickRow()({ userId: "u-2" }, true);
    expect(update).toHaveBeenCalledWith({
      eventId: "evt-1",
      userId: "u-2",
      body: { status: "PRESENT" },
    });
  });

  it("never takes a refused untick as done", async () => {
    rollCall.mockRejectedValue(refusal("attendance.already_checked_in"));
    await expect(tickRow()({ userId: "u-2" }, false)).rejects.toThrow(
      "refused",
    );
  });

  it("passes any other refusal on", async () => {
    rollCall.mockRejectedValue(refusal("attendance.roll_call.closed"));
    await expect(tickRow()({ userId: "u-2" }, false)).rejects.toThrow(
      "refused",
    );
  });
});
