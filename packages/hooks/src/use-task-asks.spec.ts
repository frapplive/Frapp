import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toTaskRow } from "./task-page";
import { useAskMoreTime, useReasonForm } from "./use-task-asks";

const request = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock("./use-task-extensions", () => ({
  useRequestTaskExtension: () => ({ ...request }),
  useDeclineTaskExtension: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

beforeEach(() => {
  request.mutateAsync.mockReset();
  request.isPending = false;
});

describe("one reason before it sends", () => {
  function open(onSend: (reason: string) => Promise<void>) {
    const onClose = vi.fn();
    const hook = renderHook(() =>
      useReasonForm({ unmet: "Say why", pending: false, onSend, onClose }),
    );
    return { hook, onClose };
  }

  it("sends nothing until there is a reason, then the trimmed one", async () => {
    const onSend = vi.fn(async () => {});
    const { hook, onClose } = open(onSend);
    act(() => hook.result.current.setReason("   "));
    expect(hook.result.current.unmet).toBe("Say why");
    await act(() => hook.result.current.submit());
    expect(onSend).not.toHaveBeenCalled();

    act(() => hook.result.current.setReason("  The link is broken "));
    expect(hook.result.current.unmet).toBeNull();
    await act(() => hook.result.current.submit());
    expect(onSend).toHaveBeenCalledWith("The link is broken");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays open on what was typed when the send is refused", async () => {
    const { hook, onClose } = open(() => Promise.reject(new Error("no")));
    act(() => hook.result.current.setReason("Too short"));
    await act(() => hook.result.current.submit());
    expect(onClose).not.toHaveBeenCalled();
    expect(hook.result.current.reason).toBe("Too short");
    expect(hook.result.current.failure).not.toBeNull();
  });
});

describe("asking for more time", () => {
  const NOW = new Date(2026, 11, 3, 12);
  const task = toTaskRow({
    id: "t-1",
    title: "Wash the rags",
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-12-06",
    assignee_id: "me",
  })!;
  const open = () => {
    const onClose = vi.fn();
    const hook = renderHook(() =>
      useAskMoreTime({ task, now: NOW, say: vi.fn(), onClose }),
    );
    return { hook, onClose };
  };

  it("opens unchanged, a day past the due", () => {
    const { hook } = open();
    expect(hook.result.current.draft?.date).toBe("2026-12-07");
    expect(hook.result.current.changed).toBe(false);
  });

  it("says a refused day by its field, and typing clears it", async () => {
    const { hook } = open();
    act(() => {
      hook.result.current.typeReason("Two exams");
      hook.result.current.setDraft({ date: "2026-12-05", time: null });
    });
    await act(() => hook.result.current.submit());
    expect(request.mutateAsync).not.toHaveBeenCalled();
    expect(hook.result.current.problem).not.toBeNull();
    act(() => hook.result.current.typeReason("Two exams this week"));
    expect(hook.result.current.problem).toBeNull();
  });

  it("stays open when the ask fails", async () => {
    request.mutateAsync.mockRejectedValue(new Error("offline"));
    const { hook, onClose } = open();
    act(() => hook.result.current.typeReason("Two exams"));
    await act(() => hook.result.current.submit());
    expect(request.mutateAsync).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(hook.result.current.failure).not.toBeNull();
  });

  it("sends once, and stays open, while the ask is on its way", async () => {
    request.isPending = true;
    const { hook, onClose } = open();
    act(() => hook.result.current.typeReason("Two exams"));
    await act(() => hook.result.current.submit());
    expect(request.mutateAsync).not.toHaveBeenCalled();
    act(() => hook.result.current.close());
    expect(onClose).not.toHaveBeenCalled();
  });
});
