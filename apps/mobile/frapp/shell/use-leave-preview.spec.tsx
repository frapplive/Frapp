import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pressable } from "react-native";
import { useRouter } from "expo-router";

const write = vi.hoisted(() => ({
  mutate: vi.fn(),
  isPending: false,
  /** Set, it is what the shared failure copy answers, whatever failed. */
  copy: null as { title: string; body: string } | null,
}));
const shown = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("@repo/hooks", async () => {
  const shared = await vi.importActual<
    typeof import("@repo/hooks/new-frapp-preview")
  >("@repo/hooks/new-frapp-preview");
  return {
    NEW_FRAPP_NOT_ALLOWED: shared.NEW_FRAPP_NOT_ALLOWED,
    newFrappFailureCopy: (kind: "open" | "leave", error: unknown) =>
      write.copy ?? shared.newFrappFailureCopy(kind, error),
    useSetNewFrappPreview: () => ({
      mutate: write.mutate,
      isPending: write.isPending,
    }),
  };
});
vi.mock("@/frapp/ui/toast", () => ({ toast: shown.toast }));

import { useLeavePreview } from "@/frapp/shell/use-leave-preview";

type WriteHandlers = {
  onSuccess: () => void;
  onError: (error: unknown) => void;
};
type Toast = { line: string; action?: { label: string; onAction: () => void } };

/** The menu row that calls it, as far as this spec needs one. */
function Probe() {
  const { leave, leaving } = useLeavePreview();
  return (
    <Pressable
      accessibilityLabel="leave"
      accessibilityState={{ busy: leaving }}
      onPress={leave}
    />
  );
}

/**
 * "Back to the current Frapp" in the Profile tab's menu (#6443, #6447): the
 * phone's way back to today's app, which turns the preview switch off first.
 */
describe("the new Frapp's way back on the phone", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    write.isPending = false;
    write.copy = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(<Probe />);
    });
  };
  const control = () => tree!.root.findByType("Pressable" as never);
  const leave = () => {
    draw();
    act(() => control().props.onPress());
  };
  const handlers = () => write.mutate.mock.calls.at(-1)![1] as WriteHandlers;
  const said = () => shown.toast.mock.calls.at(-1)![0] as Toast;
  const expectStillHere = () => {
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  };

  it("turns the switch off, then goes down to today's Chat home", () => {
    leave();
    expect(write.mutate).toHaveBeenCalledTimes(1);
    expect(write.mutate.mock.calls[0]![0]).toBe(false);
    // Still in the new Frapp until the write is in.
    expectStillHere();

    act(() => handlers().onSuccess());
    // `dismissTo`, which pops to the tabs under the new stack: `replace`
    // would stack a second set of tabs over them.
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/"]]);
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(shown.toast).not.toHaveBeenCalled();
  });

  it("says the write is out while it is", () => {
    draw();
    expect(control().props.accessibilityState).toEqual({ busy: false });
    act(() => tree?.unmount());
    write.isPending = true;
    draw();
    expect(control().props.accessibilityState).toEqual({ busy: true });
  });

  it("says a failed switch back failed, stays, and offers the same write again", () => {
    leave();
    act(() => handlers().onError(new TypeError("Network request failed")));

    expectStillHere();
    expect(shown.toast).toHaveBeenCalledTimes(1);
    expect(said().line).toBe(
      "Couldn't switch back. Check your connection and try again.",
    );
    expect(said().action?.label).toBe("Try again");

    act(() => said().action!.onAction());
    expect(write.mutate).toHaveBeenCalledTimes(2);
    expect(write.mutate.mock.calls[1]![0]).toBe(false);
    act(() => handlers().onSuccess());
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/"]]);
  });

  it("doesn't blame the connection for a write the API refused, and offers no second try", () => {
    leave();
    act(() => handlers().onError({ statusCode: 400 }));
    expect(said()).toEqual({
      line: "Couldn't switch back. Something went wrong. Try again in a moment.",
      action: undefined,
    });
    expectStillHere();
  });

  it("takes its words from the copy both apps share", () => {
    write.copy = { title: "Shared title", body: "Shared body." };
    leave();
    act(() => handlers().onError({ statusCode: 500 }));
    expect(said().line).toBe("Shared title. Shared body.");
  });

  it("still leads back when an older API refuses an account taken off the allowlist", () => {
    // Today's API answers that account `{ allowed: false, on: false }`, a
    // write that went through. One older than this build refused it with
    // this code, and a phone can run ahead of its API. The new Frapp isn't
    // theirs to be left in, and nothing failed for them.
    leave();
    act(() =>
      handlers().onError({ statusCode: 403, code: "new_frapp.not_allowed" }),
    );
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/"]]);
    expect(shown.toast).not.toHaveBeenCalled();
  });
});
