import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  pathname: "/x/messages",
  dismissTo: vi.fn(),
  replace: vi.fn(),
  navigate: vi.fn(),
  push: vi.fn(),
}));

vi.mock("expo-router", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({
    dismissTo: nav.dismissTo,
    replace: nav.replace,
    navigate: nav.navigate,
    push: nav.push,
  }),
}));
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

import { FrappShell } from "@/frapp/shell/frapp-shell";

/**
 * The new shell's tab bar (#6443). Only Messages is built in Stage 0; Chat,
 * Calendar and Profile go to today's screens, and must get there without
 * stacking a second copy of the tabs, or of Calendar, over the shell.
 */
describe("the new Frapp's tab bar on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    nav.pathname = "/x/messages";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const tab = (label: string) => {
    if (!tree) {
      act(() => {
        tree = create(<FrappShell>{null}</FrappShell>);
      });
    }
    return tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );
  };

  it.each([
    ["Chat", "/"],
    ["Calendar", "/events"],
    ["Profile", "/you"],
  ])(
    "%s pops down to today's screen, or takes the shell's place",
    (label, href) => {
      const pressed = tab(label);
      act(() => pressed.props.onPress());
      expect(nav.dismissTo.mock.calls).toEqual([[href]]);
      expect(nav.navigate).not.toHaveBeenCalled();
      expect(nav.replace).not.toHaveBeenCalled();
      expect(nav.push).not.toHaveBeenCalled();
    },
  );

  it("marks Messages as the tab it is on, and pressing it goes nowhere", () => {
    expect(tab("Messages").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(tab("Profile").props.accessibilityState).toEqual({
      selected: false,
    });
    const messages = tab("Messages");
    act(() => messages.props.onPress());
    expect(nav.dismissTo).not.toHaveBeenCalled();
    expect(nav.navigate).not.toHaveBeenCalled();
  });
});
