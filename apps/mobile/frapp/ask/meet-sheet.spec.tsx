import { NavigationContainerRefContext } from "expo-router/react-navigation";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useFrappAiChoice: () => ({
    consent: { answer: "unset" },
    readConsent: async () => ({ answer: "unset" }),
    providers: ["Anthropic"],
    turnOn: vi.fn(),
    notNow: vi.fn(),
  }),
  failureLine: () => "Something went wrong.",
}));

import { useMeetGate } from "@/frapp/ask/meet-sheet";
import { FrappUi } from "@/frapp/ui/provider";
import { fakePages } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";

/** Its words and answers are `ask-screen.spec.tsx`'s. */
describe("useMeetGate, held above every page", () => {
  let tree: ReactTestRenderer | undefined;
  let ensure: () => Promise<boolean> = async () => false;
  function Bridge() {
    const { ensureConsent, consentSheet } = useMeetGate();
    ensure = ensureConsent;
    return consentSheet;
  }
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const seen = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "layer" &&
        flatStyle(node.props.style).opacity !== 0,
    ).length;

  it("asks on another page while the last ask waits, and answers that one No (#9064)", async () => {
    const pages = fakePages("channel-1");
    act(() => {
      tree = create(
        <NavigationContainerRefContext.Provider
          value={pages.container as never}
        >
          <FrappUi>
            <Bridge />
          </FrappUi>
        </NavigationContainerRefContext.Provider>,
      );
    });
    let first: Promise<boolean> | undefined;
    await act(async () => {
      first = ensure();
    });
    expect(seen()).toBe(1);
    act(() => pages.push("channel-2"));
    expect(seen()).toBe(0);
    await act(async () => {
      void ensure();
    });
    expect(seen()).toBe(1);
    await expect(first).resolves.toBe(false);
  });
});
