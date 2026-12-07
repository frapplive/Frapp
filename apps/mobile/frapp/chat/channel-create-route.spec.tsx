import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The plus's form route (#7037, #7090): `/x/channel-create?channel=<id>&kind=`
 * opens Poll, Event or Task over its conversation, and anything else says the
 * conversation is gone.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/chat/create-screen", () => ({
  CreateScreen: (props: { kind: string; channelId: string }) => (
    <create-screen {...props} />
  ),
}));

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "create-screen": { kind: string; channelId: string };
    }
  }
}

import { useLocalSearchParams } from "expo-router";
import NewFrappChannelCreate from "@/app/(app)/(frapp)/x/channel-create";
import { isCreateKind } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";

describe("the plus's form route", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const open = async (params: Record<string, string>) => {
    vi.mocked(useLocalSearchParams).mockReturnValue(params);
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewFrappChannelCreate />
        </FrappUi>,
      );
    });
    return tree!.root.findAll(
      (node) => (node.type as unknown) === "create-screen",
    );
  };

  it.each(["poll", "event", "task"])("opens the %s form", async (kind) => {
    const screens = await open({ channel: "c1", kind });
    expect(screens).toHaveLength(1);
    expect(screens[0]!.props).toEqual({ kind, channelId: "c1" });
  });

  it("opens no form for another kind, or with no conversation", async () => {
    expect(await open({ channel: "c1", kind: "hours" })).toHaveLength(0);
    act(() => tree?.unmount());
    expect(await open({ kind: "event" })).toHaveLength(0);
  });

  it("names the plus's three forms, and nothing else", () => {
    expect(["poll", "event", "task"].every(isCreateKind)).toBe(true);
    expect(isCreateKind("hours")).toBe(false);
    expect(isCreateKind(null)).toBe(false);
    expect(isCreateKind(undefined)).toBe(false);
  });
});
