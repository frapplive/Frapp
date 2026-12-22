import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  actionFailure,
  tellWith,
  useFailureLine,
  useFieldFailure,
} from "./use-failure-line";

const toasts = {
  errorToast:
    vi.fn<(message: { line: string; retry?: () => void }) => number>(),
  dismissToast: vi.fn<(id?: number) => boolean>(() => true),
};

const OFFLINE = new TypeError("Failed to fetch");

function fails(
  line: string | null,
  retry?: () => void,
  error: unknown = OFFLINE,
) {
  type Props = { line: string | null; retry?: () => void; error?: unknown };
  return renderHook(
    (props: Props) =>
      useFailureLine(
        toasts,
        props.line && actionFailure(props.error, props.line),
        {
          track: "a form: failed",
          retry: props.retry,
        },
      ),
    { initialProps: { line, retry, error } as Props },
  );
}

beforeEach(() => {
  let id = 0;
  toasts.errorToast.mockReset().mockImplementation(() => ++id);
  toasts.dismissToast.mockClear();
});

describe("useFailureLine (#8544)", () => {
  it("says nothing until something fails, then says it once", () => {
    const { rerender } = fails(null);
    expect(toasts.errorToast).not.toHaveBeenCalled();
    rerender({ line: "Couldn't save" });
    rerender({ line: "Couldn't save" });
    expect(toasts.errorToast).toHaveBeenCalledOnce();
    expect(toasts.errorToast.mock.calls[0]![0].retry).toBeUndefined();
  });

  it("comes down as the screen tries again, and says a second failure", () => {
    const { rerender } = fails("Couldn't save");
    rerender({ line: null });
    expect(toasts.dismissToast).toHaveBeenCalledWith(1);
    rerender({ line: "Couldn't save" });
    expect(toasts.errorToast).toHaveBeenCalledTimes(2);
  });

  it("comes down with the screen", () => {
    fails("Couldn't save").unmount();
    expect(toasts.dismissToast).toHaveBeenCalledWith(1);
  });

  it("offers no Try again for what would be refused again", () => {
    fails("Couldn't save", vi.fn(), { statusCode: 403, message: "No" });
    expect(toasts.errorToast.mock.calls[0]![0].retry).toBeUndefined();
  });

  it("tries again with what the screen holds when it is pressed", () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = fails("Couldn't save", first);
    rerender({ line: "Couldn't save", retry: latest, error: OFFLINE });
    expect(toasts.errorToast).toHaveBeenCalledOnce();
    toasts.errorToast.mock.calls[0]![0].retry!();
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
  });
});

describe("useFieldFailure (#8544)", () => {
  it("says what the server refused beside the field, and the rest in the toast", () => {
    const { result } = renderHook(() => useFieldFailure());
    act(() =>
      result.current.say(
        { statusCode: 409 },
        "That name is taken",
        "Couldn't save",
      ),
    );
    expect(result.current.error).toBe("That name is taken");
    expect(result.current.failure).toBeNull();
    act(() => result.current.clear());
    act(() => result.current.say(OFFLINE, "No connection.", "Couldn't save"));
    expect(result.current.error).toBeNull();
    expect(result.current.failure).toEqual({
      line: "Couldn't save. No connection.",
      retry: true,
    });
  });
});

describe("tellWith (#8544)", () => {
  const kit = { toast: vi.fn(), errorToast: vi.fn() };
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("says what is done in a quiet toast and what failed in the error toast", () => {
    const tell = tellWith(kit).tellAs("a menu: move");
    tell("Moved");
    expect(kit.toast).toHaveBeenCalledWith({
      line: "Moved",
      track: "a menu: move",
    });
    tell("Couldn't move it", "failed");
    expect(kit.errorToast).toHaveBeenCalledWith({
      line: "Couldn't move it",
      track: "a menu: move",
    });
    expect(kit.toast).toHaveBeenCalledOnce();
  });

  it("keeps a notice's Undo, and records it by name, never by its words", () => {
    const action = { label: "Undo", onAction: vi.fn() };
    const tell = tellWith(kit).tellNoticeAs("a menu: done");
    tell({ line: "Jordan's task is done", action });
    expect(kit.toast).toHaveBeenCalledWith({
      line: "Jordan's task is done",
      track: "a menu: done",
      action,
    });
    tell({ line: "Couldn't finish it", failed: true });
    expect(kit.errorToast).toHaveBeenCalledWith({
      line: "Couldn't finish it",
      track: "a menu: done",
    });
  });
});
