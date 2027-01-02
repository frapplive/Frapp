import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  actionFailure,
  sayLateFailuresWith,
  tellWith,
  useFailureLine,
  useFieldFailure,
  useSaveFailure,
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

describe("useSaveFailure", () => {
  const late = { errorToast: vi.fn(() => 1), dismissToast: vi.fn(() => true) };
  const CANT_SAVE = actionFailure(OFFLINE, "Couldn't save");

  beforeEach(() => {
    late.errorToast.mockClear();
    late.dismissToast.mockClear();
    sayLateFailuresWith(late);
  });
  afterEach(() => sayLateFailuresWith(null));

  it("is the form's own to say while the form is there", () => {
    const { result } = renderHook(() => useSaveFailure("a form: not saved"));
    act(() => result.current.say(CANT_SAVE, vi.fn()));
    expect(result.current.failure).toBe(CANT_SAVE);
    act(() => result.current.clear());
    expect(result.current.failure).toBeNull();
    expect(late.errorToast).not.toHaveBeenCalled();
  });

  it("is said wherever the member is once the form has gone, with Try again", () => {
    const again = vi.fn();
    const { result, unmount } = renderHook(() =>
      useSaveFailure("a form: not saved"),
    );
    unmount();
    result.current.say(CANT_SAVE, again);
    expect(late.errorToast).toHaveBeenCalledExactlyOnceWith({
      line: "Couldn't save",
      track: "a form: not saved",
      retry: again,
    });
  });

  it("offers no Try again late for what would be refused again", () => {
    const { result, unmount } = renderHook(() =>
      useSaveFailure("a form: not saved"),
    );
    unmount();
    result.current.say({ line: "Someone changed it", retry: false }, vi.fn());
    expect(late.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ retry: undefined }),
    );
  });

  const failsLate = (holds: unknown) => {
    const { result, unmount } = renderHook(() =>
      useSaveFailure("a form: not saved", holds),
    );
    unmount();
    result.current.say(CANT_SAVE, vi.fn());
    return result.current.say;
  };

  it("is taken down only by the form opened on what wasn't saved", () => {
    const words = { title: "Paint the deck" };
    failsLate(words);
    renderHook(() => useSaveFailure("a form: not saved", { ...words }));
    renderHook(() => useSaveFailure("another form: not saved", words));
    renderHook(() => useSaveFailure("a form: not saved"));
    expect(late.dismissToast).not.toHaveBeenCalled();
    renderHook(() => useSaveFailure("a form: not saved", words));
    expect(late.dismissToast).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("goes with a sign-out or a change of chapter, and none is said after", () => {
    const say = failsLate("a draft");
    act(() => dropAllKeptDrafts());
    expect(late.dismissToast).toHaveBeenCalledExactlyOnceWith(1);
    late.errorToast.mockClear();
    say(CANT_SAVE, vi.fn());
    expect(late.errorToast).not.toHaveBeenCalled();
    failsLate("a draft typed since");
    expect(late.errorToast).toHaveBeenCalledOnce();
  });
});
