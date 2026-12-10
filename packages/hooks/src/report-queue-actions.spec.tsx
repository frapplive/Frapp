import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  resolve: vi.fn(),
  remove: vi.fn(),
  channels: undefined as unknown,
}));

vi.mock("./use-chat-reports", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useResolveChatReport: () => ({ mutateAsync: state.resolve }),
  useRemoveReportedMessage: () => ({ mutateAsync: state.remove }),
}));
vi.mock("./use-chat", () => ({
  useChannels: () => ({ data: state.channels }),
}));

const { useReportQueueActions } = await import("./report-queue-actions");
const { chatReportCopy } = await import("./chat-report-copy");

const REPORT = { id: "r1", message_id: "m1" } as never;

function draw() {
  const tell = vi.fn();
  const view = renderHook(() =>
    useReportQueueActions({ timeline: {} as never, tell }),
  );
  return { tell, view };
}

/** The report queue's actions, shared by web, the phone and Chat admin. */
describe("useReportQueueActions", () => {
  beforeEach(() => {
    state.resolve.mockReset();
    state.remove.mockReset();
    state.channels = undefined;
  });

  it("holds a report while its resolution is in flight, then says it", async () => {
    let finish: (value: unknown) => void = () => {};
    state.resolve.mockReturnValue(
      new Promise((done) => {
        finish = done;
      }),
    );
    const { tell, view } = draw();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = view.result.current.resolve(REPORT, "reviewed");
    });
    expect(view.result.current.busy).toEqual({ r1: "reviewed" });
    expect(state.resolve).toHaveBeenCalledWith({
      id: "r1",
      status: "reviewed",
    });
    await act(async () => {
      finish({});
      await pending;
    });
    expect(view.result.current.busy).toEqual({});
    expect(tell).toHaveBeenCalledWith(chatReportCopy.toast.reviewed, "done");
  });

  it("says an unknown resolution as one, as a failure", async () => {
    state.resolve.mockRejectedValue(new TypeError("Failed to fetch"));
    const { tell, view } = draw();
    await act(() => view.result.current.resolve(REPORT, "dismissed"));
    expect(tell).toHaveBeenCalledWith(expect.any(String), "failed");
    expect(view.result.current.busy).toEqual({});
  });

  it("tells a removal apart from a message already gone", async () => {
    state.remove.mockResolvedValueOnce({ message_already_deleted: false });
    state.remove.mockResolvedValueOnce({ message_already_deleted: true });
    const { tell, view } = draw();
    await act(() => view.result.current.remove(REPORT));
    await act(() => view.result.current.remove(REPORT));
    expect(tell.mock.calls).toEqual([
      [chatReportCopy.toast.removed, "done"],
      [chatReportCopy.toast.alreadyRemoved, "done"],
    ]);
  });

  it("says a failed removal in the removal's words", async () => {
    state.remove.mockRejectedValue(new TypeError("Failed to fetch"));
    const { tell, view } = draw();
    await act(() => view.result.current.remove(REPORT));
    expect(tell).toHaveBeenCalledWith(
      expect.stringMatching(/^Couldn't confirm the removal/),
      "failed",
    );
  });

  it("finds the audit log channel, or none", () => {
    expect(draw().view.result.current.auditLogId).toBeNull();
    state.channels = [
      { id: "c1", is_audit_log: false },
      { id: "c3", is_audit_log: true },
    ];
    expect(draw().view.result.current.auditLogId).toBe("c3");
  });
});
