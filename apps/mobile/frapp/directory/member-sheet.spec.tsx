import { NavigationContainerRefContext } from "expo-router/react-navigation";
import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sheet } from "@/frapp/ui/sheet";
import { LayerHost } from "@/frapp/ui/layer";
import { fakePages } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";

// What the card holds is `member-card.spec.tsx`'s.
vi.mock("@/frapp/directory/member-card", () => ({
  MemberCard: ({
    userId,
    onClose,
  }: {
    userId: string;
    onClose: () => void;
  }) => (
    <Sheet open onClose={onClose} label="A member's card">
      <Text testID="card">{userId}</Text>
    </Sheet>
  ),
}));

import {
  MemberSheetProvider,
  useOpenMember,
} from "@/frapp/directory/member-sheet";

/** One card for the whole app, over whichever page it was opened on. */
describe("MemberSheetProvider", () => {
  let tree: ReactTestRenderer | undefined;
  let open: ReturnType<typeof useOpenMember> = () => {};
  function Names() {
    open = useOpenMember("me");
    return null;
  }
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  /** Whose card can be seen. */
  const seen = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "layer" &&
          flatStyle(node.props.style).opacity !== 0,
      )
      .flatMap((layer) =>
        layer
          .findAll(
            (node) =>
              typeof node.type === "string" && node.props.testID === "card",
          )
          .map((node) => node.props.children as string),
      );

  it("opens the same member on another page while their card waits on the last (#9064)", () => {
    const pages = fakePages("channel-1");
    act(() => {
      tree = create(
        <NavigationContainerRefContext.Provider
          value={pages.container as never}
        >
          <LayerHost>
            <MemberSheetProvider>
              <Names />
            </MemberSheetProvider>
          </LayerHost>
        </NavigationContainerRefContext.Provider>,
      );
    });
    act(() => open("u2"));
    expect(seen()).toEqual(["u2"]);
    act(() => pages.push("channel-2"));
    expect(seen()).toEqual([]);
    act(() => open("u2"));
    expect(seen()).toEqual(["u2"]);
    // It is that page's now, so it goes with it.
    act(() => pages.back());
    expect(seen()).toEqual([]);
  });
});
