import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

const notice = vi.hoisted(() => ({ due: false, close: vi.fn() }));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useNewFrappNotice: () => ({ due: notice.due, close: notice.close }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { NEW_FRAPP_NOTICE_WORDS } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { NewFrappNotice } from "./new-frapp-notice";

/**
 * The new Frapp's first-time notice on the phone (#6484): web's words, drawn
 * while it is due, and every way of closing it records it.
 */
describe("NewFrappNotice on the phone", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    notice.due = false;
    notice.close.mockReset();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const mount = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <NewFrappNotice />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const words = () =>
    tree!.root.findAllByType(Text).map((node) => String(node.props.children));

  it("draws nothing once seen, or while the switch is off", () => {
    mount();
    expect(words()).not.toContain(NEW_FRAPP_NOTICE_WORDS.title);
  });

  it("says the app is still being built and names the way back", () => {
    notice.due = true;
    mount();
    expect(words()).toContain(NEW_FRAPP_NOTICE_WORDS.title);
    expect(words()).toContain(NEW_FRAPP_NOTICE_WORDS.body);
    expect(NEW_FRAPP_NOTICE_WORDS.body).toContain("Back to the current Frapp");
  });

  it("Got it closes it and records it", () => {
    notice.due = true;
    mount();
    const gotIt = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === NEW_FRAPP_NOTICE_WORDS.done &&
        typeof node.props.onPress === "function",
    )[0]!;
    act(() => gotIt.props.onPress());
    expect(notice.close).toHaveBeenCalled();
  });

  it("a tap outside closes it and records it too", () => {
    notice.due = true;
    mount();
    const outside = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Close" &&
        typeof node.props.onPress === "function",
    )[0]!;
    act(() => outside.props.onPress());
    expect(notice.close).toHaveBeenCalled();
  });
});
