import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  allowed: false,
  updates: {
    isEnabled: true,
    channel: "staging",
    updateId: "abc",
    runtimeVersion: "0.9.1-0123456789ab",
    isEmbeddedLaunch: false,
    createdAt: null as Date | null,
    setUpdateRequestHeadersOverride: vi.fn(),
    fetchUpdateAsync: vi.fn(async () => ({ isNew: true })),
    reloadAsync: vi.fn(async () => {}),
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("expo-updates", () => state.updates);
vi.mock("./ring-proof", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ring-proof")>()),
  useRingProofAllowed: () => state.allowed,
}));
vi.mock("../ui/screen", () => ({
  Screen: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../ui/header", () => ({ Header: () => null }));
vi.mock("../ui/copy-button", () => ({ CopyButton: () => null }));
vi.mock("../ui/row", () => ({
  Group: ({ children }: { children: ReactNode }) => children,
  Row: () => null,
}));
vi.mock("../ui/states", () => ({ EmptyLine: () => "EmptyLine" }));
vi.mock("../ui/button", () => ({ Button: "Button" }));

const { RingProofScreen } = await import("./ring-proof-screen");

function render() {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<RingProofScreen />);
  });
  return tree;
}

describe("RingProofScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("draws no switch for an account the gate refuses, even opened by link", () => {
    state.allowed = false;
    const tree = render();
    expect(tree.root.findAll((n) => (n.type as unknown) === "Button")).toHaveLength(0);
  });

  it("switches for the tester, and shows expo-updates' error word for word", async () => {
    state.allowed = true;
    state.updates.fetchUpdateAsync.mockRejectedValueOnce(
      Object.assign(new Error("Failed to download"), { name: "ERR_UPDATES_FETCH" }),
    );
    const tree = render();
    const buttons = tree.root.findAll((n) => (n.type as unknown) === "Button");
    expect(buttons.map((b) => b.props.label)).toEqual([
      "Switch to staging-beta",
      "Back to staging",
    ]);
    await act(async () => {
      buttons[0]!.props.onPress();
    });
    expect(state.updates.setUpdateRequestHeadersOverride).toHaveBeenCalledWith({
      "expo-channel-name": "staging-beta",
    });
    expect(JSON.stringify(tree.toJSON())).toContain(
      "ERR_UPDATES_FETCH: Failed to download",
    );
  });
});
