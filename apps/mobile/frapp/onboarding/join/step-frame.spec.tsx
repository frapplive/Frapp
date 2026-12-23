import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Keyboard, ScrollView, Text } from "react-native";

vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));

import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { FrappUi } from "../../ui/provider";
import { StepFrame } from "./step-frame";

/**
 * A question with a box to type in keeps the box and its answer in view
 * while the keyboard is up (#8872). What a phone does with the keyboard's
 * height is watched on a simulator, not here.
 */
describe("a question's frame on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
  });

  function draw(keyboardUp: boolean) {
    vi.mocked(Keyboard.isVisible).mockReturnValue(keyboardUp);
    act(() => {
      tree = create(
        <FrappUi>
          <StepFrame
            step={1}
            of={2}
            title="Your room"
            picture={<Text>picture</Text>}
            foot={<Text>Continue</Text>}
          >
            <Text>box</Text>
          </StepFrame>
        </FrappUi>,
      );
    });
  }
  const said = (root: ReactTestInstance) =>
    root.findAllByType(Text).map((node) => node.props.children);

  it("puts the picture away while someone types", () => {
    draw(false);
    expect(said(tree!.root)).toContain("picture");
    act(() => tree?.unmount());
    draw(true);
    expect(said(tree!.root)).not.toContain("picture");
    expect(said(tree!.root)).toContain("box");
  });

  it("holds the answer still at the foot, on the keyboard", () => {
    draw(true);
    const area = tree!.root.findByType(KeyboardAvoidingArea);
    expect(area.props.atScreenBottom).toBe(true);
    expect(said(area)).toContain("Continue");
    expect(said(area.findByType(ScrollView))).not.toContain("Continue");
  });
});
