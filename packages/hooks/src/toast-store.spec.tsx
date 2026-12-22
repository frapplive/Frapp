import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_RETRY_WORD } from "@repo/validation";
import {
  createToastStore,
  useFailureToast,
  useLastFailure,
} from "./toast-store";

const sent = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: sent,
}));

beforeEach(() => sent.mockClear());

describe("the toast store", () => {
  it("records an error toast shown, and its Try again or its X pressed (#8544)", () => {
    const store = createToastStore();
    const failed = {
      tone: "error" as const,
      line: "Couldn't save Maya's edit",
      track: "composer: not sent",
      action: { label: "Try again", onAction: () => undefined },
    };
    store.press(store.show(failed), "action");
    store.press(store.show(failed), "dismiss");
    const name = { toast: "composer: not sent", tone: "error" };
    expect(sent.mock.calls).toEqual([
      ["toast-shown", name],
      ["toast-pressed", { ...name, press: "action" }],
      ["toast-shown", name],
      ["toast-pressed", { ...name, press: "dismiss" }],
    ]);
    expect(store.current()).toBeNull();
  });

  it("keeps an error under an ordinary toast, and lets a newer error replace it", () => {
    const store = createToastStore();
    store.show({ tone: "error", line: "first" });
    const over = store.show({ line: "Link copied" });
    expect(store.current()?.line).toBe("Link copied");
    store.dismiss(over);
    expect(store.current()?.line).toBe("first");
    store.show({ line: "Link copied" });
    store.show({ tone: "error", line: "second" });
    expect(store.current()?.line).toBe("second");
    store.dismiss();
    expect(store.current()).toBeNull();
  });
});

describe("a failure said while it lasts", () => {
  type Failure = NonNullable<Parameters<typeof useFailureToast>[1]>;
  const failureOf = (over: Partial<Failure> = {}): Failure => ({
    key: "a",
    line: "Couldn't save your edit",
    track: "edit",
    ...over,
  });
  const draw = (first: Failure | null) => {
    const store = createToastStore();
    const view = renderHook(
      ({ failure }: { failure: Failure | null }) =>
        useFailureToast(store, failure),
      { initialProps: { failure: first } },
    );
    return { store, view };
  };

  it("is said once, revised in place, and gone when it clears", () => {
    const { store, view } = draw(failureOf());
    expect(store.current()?.action).toBeUndefined();
    // Trying again became possible: Try again comes to the same toast.
    view.rerender({ failure: failureOf({ line: "Why", retry: vi.fn() }) });
    expect(store.current()?.line).toBe("Why");
    expect(store.current()?.action?.label).toBe(TOAST_RETRY_WORD);
    view.rerender({ failure: failureOf({ line: "Why", retry: null }) });
    expect(store.current()?.action).toBeUndefined();
    expect(sent).toHaveBeenCalledOnce();
    view.rerender({ failure: null });
    expect(store.current()).toBeNull();
  });

  it("isn't said again once closed, until it is a new failure", () => {
    const { store, view } = draw(failureOf());
    store.press(store.current()!.id, "dismiss");
    view.rerender({ failure: failureOf({ line: "Why" }) });
    expect(store.current()).toBeNull();
    view.rerender({ failure: failureOf({ key: "b" }) });
    expect(store.current()).not.toBeNull();
  });

  it("tries again with what is on screen now, and goes with its screen", () => {
    const old = vi.fn();
    const now = vi.fn();
    const { store, view } = draw(failureOf({ retry: old }));
    view.rerender({ failure: failureOf({ retry: now }) });
    store.current()!.action!.onAction();
    expect(now).toHaveBeenCalledOnce();
    expect(old).not.toHaveBeenCalled();
    view.unmount();
    expect(store.current()).toBeNull();
  });

  it("the last send's failure goes once one goes through, and outlives its screen", () => {
    const store = createToastStore();
    const view = renderHook(() => useLastFailure(store, "reply"));
    view.result.current("Your reply didn't send");
    expect(store.current()?.tone).toBe("error");
    view.result.current(null);
    expect(store.current()).toBeNull();
    view.result.current("Your reply didn't send");
    view.unmount();
    expect(store.current()).not.toBeNull();
  });
});
