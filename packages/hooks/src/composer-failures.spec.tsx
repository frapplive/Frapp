import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  createUploadsVoice,
  useSendFailureToasts,
  useWaitingFailure,
  type WaitingUploads,
} from "./composer-failures";
import { createToastStore } from "./toast-store";

const refused = { reason: "Too big.", retry: false };
const dropped = { reason: "", retry: true };

describe("the uploads that failed in one message box (#8544)", () => {
  const start = () => {
    const store = createToastStore();
    const voice = createUploadsVoice(store);
    const retry = vi.fn();
    const at = (
      failed: WaitingUploads["failed"],
      uploading = false,
    ): WaitingUploads => ({ failed, uploading, noun: "photo", retry });
    const line = () => store.current()?.line ?? null;
    const close = () => store.press(store.current()!.id, "dismiss");
    return { store, voice, retry, at, line, close };
  };

  it("are said once, when the last has settled", () => {
    const { voice, at, line, close } = start();
    voice.sync(at([dropped], true));
    expect(line()).toBeNull();
    voice.sync(at([dropped, dropped]));
    expect(line()).toBe("2 photos didn't upload");
    // One taken off is counted down in place; closed, it stays closed.
    voice.sync(at([dropped]));
    expect(line()).toBe("A photo didn't upload");
    close();
    voice.sync(at([dropped]));
    expect(line()).toBeNull();
  });

  it("are said again by Send, and a later failure still is after that", () => {
    const { voice, at, line, close } = start();
    voice.sync(at([dropped]));
    close();
    voice.again();
    expect(line()).toBe("A photo didn't upload");
    close();
    voice.sync(at([dropped], true));
    voice.sync(at([dropped, dropped]));
    expect(line()).toBe("2 photos didn't upload");
  });

  it("offer Try again once one of them can be, and keep it off when none can", () => {
    const { store, voice, at, retry } = start();
    voice.sync(at([refused]));
    expect(store.current()?.action).toBeUndefined();
    voice.sync(at([refused], true));
    voice.sync(at([refused, dropped]));
    store.current()!.action!.onAction();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("pressed for while another goes up, stay said as its ring fills", () => {
    const { voice, at, line } = start();
    voice.sync(at([dropped], true));
    voice.again();
    voice.sync(at([dropped], true));
    expect(line()).toBe("A photo didn't upload");
  });
});

describe("what a message box couldn't send (#8544)", () => {
  const failure = { line: "Couldn't save your edit", retry: true };

  it("offers Try again only while Send would go", () => {
    const store = createToastStore();
    const send = vi.fn();
    const failed = { ...failure };
    const { rerender } = renderHook(
      ({ ready }) =>
        useSendFailureToasts(store, { failed, send, ready, message: false }),
      { initialProps: { ready: false } },
    );
    // Offline: said, with nothing to press that would do nothing.
    expect(store.current()?.line).toBe(failure.line);
    expect(store.current()?.action).toBeUndefined();
    rerender({ ready: true });
    store.current()!.action!.onAction();
    expect(send).toHaveBeenCalledOnce();
  });

  it("never resends a queued message as an edit or a forward's note", () => {
    const store = createToastStore();
    const queued = { line: "Couldn't queue that message.", retry: true };
    const { rerender } = renderHook(
      ({ message }) =>
        useSendFailureToasts(store, {
          failed: null,
          queued,
          send: vi.fn(),
          ready: true,
          message,
        }),
      { initialProps: { message: true } },
    );
    expect(store.current()?.action).toBeDefined();
    rerender({ message: false });
    expect(store.current()?.line).toBe(queued.line);
    expect(store.current()?.action).toBeUndefined();
  });

  it("keeps a failure with what it is about, and says one left behind", () => {
    const store = createToastStore();
    const { result, rerender } = renderHook(
      ({ waiting }: { waiting: string | null }) =>
        useWaitingFailure(store, waiting),
      { initialProps: { waiting: "edit:m1" as string | null } },
    );
    act(() => result.current.report("edit:m1", failure));
    expect(result.current.failed?.line).toBe(failure.line);
    rerender({ waiting: "edit:m2" });
    expect(result.current.failed).toBeNull();
    act(() => result.current.report("edit:m1", failure));
    expect(result.current.failed).toBeNull();
    expect(store.current()?.line).toBe(failure.line);
    expect(store.current()?.action).toBeUndefined();
  });
});
