import { Alert } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({
  dismissTo: vi.fn(),
  replace: vi.fn(),
  navigate: vi.fn(),
  push: vi.fn(),
}));
const write = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock("expo-router", () => ({ useRouter: () => router }));
vi.mock("@repo/hooks", () => ({
  useSetNewFrappPreview: () => ({
    mutate: write.mutate,
    isPending: write.isPending,
  }),
}));
vi.mock("@/frapp/shell/empty-messages", () => ({
  EmptyMessages: "EmptyMessages",
}));

import NewFrappMessages from "@/app/(app)/(frapp)/x/messages";

type WriteHandlers = {
  onSuccess: () => void;
  onError: (error: unknown) => void;
};

/**
 * "Current Frapp" at the top of the new Messages (#6443): the phone's way
 * back to today's app, which turns the preview switch off first.
 */
describe("the new Messages' way back on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    write.isPending = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const screen = () => {
    act(() => {
      tree = create(<NewFrappMessages />);
    });
    return tree!.root.findByType("EmptyMessages" as never);
  };
  const pressBack = () => {
    const drawn = screen();
    act(() => drawn.props.onBack());
  };
  const handlers = () => write.mutate.mock.calls.at(-1)![1] as WriteHandlers;
  const expectStillHere = () => {
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  };

  it("turns the switch off, then goes down to today's Chat home", () => {
    pressBack();
    expect(write.mutate).toHaveBeenCalledTimes(1);
    expect(write.mutate.mock.calls[0]![0]).toBe(false);
    // Still in the new Frapp until the write is in.
    expectStillHere();

    act(() => handlers().onSuccess());
    // `dismissTo`, which pops to the tabs under this screen: `replace` would
    // stack a second set of tabs over them.
    expect(router.dismissTo.mock.calls).toEqual([["/"]]);
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("holds the control while the write is out", () => {
    expect(screen().props.leaving).toBe(false);
    act(() => tree?.unmount());
    write.isPending = true;
    expect(screen().props.leaving).toBe(true);
  });

  it("says a failed switch back failed, stays, and offers the same write again", () => {
    pressBack();
    act(() => handlers().onError(new TypeError("Network request failed")));

    expectStillHere();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const [title, body, buttons] = vi.mocked(Alert.alert).mock.calls[0]!;
    expect(title).toBe("Couldn't switch back");
    expect(body).toBe("Check your connection and try again.");
    expect(buttons?.map((button) => button.text)).toEqual([
      "Not now",
      "Try again",
    ]);

    act(() => buttons!.find((b) => b.text === "Try again")!.onPress!());
    expect(write.mutate).toHaveBeenCalledTimes(2);
    expect(write.mutate.mock.calls[1]![0]).toBe(false);
    act(() => handlers().onSuccess());
    expect(router.dismissTo.mock.calls).toEqual([["/"]]);
  });

  it("offers no second try for a write the server failed to decide", () => {
    pressBack();
    act(() => handlers().onError({ statusCode: 400 }));
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't switch back",
      "Check your connection and try again.",
    );
    expectStillHere();
  });

  it("still leads back for an account taken off the allowlist", () => {
    // The write is refused because the account may no longer preview; the
    // new Frapp isn't theirs to be left in, and nothing failed for them.
    pressBack();
    act(() =>
      handlers().onError({ statusCode: 403, code: "new_frapp.not_allowed" }),
    );
    expect(router.dismissTo.mock.calls).toEqual([["/"]]);
    expect(Alert.alert).not.toHaveBeenCalled();
  });
});
