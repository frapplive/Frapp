/** @vitest-environment jsdom */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { BackHandler, Platform } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBackToClose } from "./back-to-close";

/** Android's back closing what a flow has open (the founding flow's steps). */

function BackHarness({ open, close }: { open: boolean; close: () => void }) {
  useBackToClose(open, close);
  return null;
}

function render(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
}

const addListener = () => vi.mocked(BackHandler.addEventListener);

/** The handler and subscription of the newest back listener. */
function latestListener() {
  const [, handler] = addListener().mock.calls.at(-1)!;
  const subscription = addListener().mock.results.at(-1)!.value as {
    remove: ReturnType<typeof vi.fn>;
  };
  return { handler: handler as () => boolean, subscription };
}

beforeEach(() => {
  // `clearMocks` is off suite-wide (vitest.config.ts), and the native is a
  // shared stand-in.
  addListener().mockClear();
});

describe("useBackToClose", () => {
  it("holds nothing while the overlay is closed", () => {
    render(<BackHarness open={false} close={vi.fn()} />);
    expect(addListener()).not.toHaveBeenCalled();
  });

  it("holds nothing on web, which has no back button to handle", () => {
    // react-native-web's BackHandler warns "not supported" on every call.
    const os = Platform.OS;
    (Platform as { OS: string }).OS = "web";
    try {
      render(<BackHarness open close={vi.fn()} />);
      expect(addListener()).not.toHaveBeenCalled();
    } finally {
      (Platform as { OS: string }).OS = os;
    }
  });

  it("closes the open overlay on Android's back button, and stops the press there", () => {
    const close = vi.fn();
    render(<BackHarness open close={close} />);
    expect(addListener()).toHaveBeenCalledWith(
      "hardwareBackPress",
      expect.any(Function),
    );

    const { handler } = latestListener();
    let handled: boolean | null | undefined;
    act(() => {
      handled = handler();
    });

    expect(close).toHaveBeenCalledTimes(1);
    // `true` is what keeps the navigator underneath from popping.
    expect(handled).toBe(true);
  });

  it("lets go once the overlay closes, and when it unmounts open", () => {
    const close = vi.fn();
    const tree = render(<BackHarness open close={close} />);
    const first = latestListener().subscription;

    act(() => tree.update(<BackHarness open={false} close={close} />));
    expect(first.remove).toHaveBeenCalledTimes(1);

    act(() => tree.update(<BackHarness open close={close} />));
    const second = latestListener().subscription;
    act(() => tree.unmount());
    expect(second.remove).toHaveBeenCalledTimes(1);
  });

  it("calls the close it was last given", () => {
    const stale = vi.fn();
    const current = vi.fn();
    const tree = render(<BackHarness open close={stale} />);
    act(() => tree.update(<BackHarness open close={current} />));

    act(() => {
      latestListener().handler();
    });

    expect(current).toHaveBeenCalledTimes(1);
    expect(stale).not.toHaveBeenCalled();
  });
});
