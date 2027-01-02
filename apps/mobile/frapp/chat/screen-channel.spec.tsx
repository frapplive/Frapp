import * as React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Text } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { KeyboardPanel } from "@/lib/keyboard-panel";
import { drawnText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { ConversationFrame } from "./screen-channel";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const draw = (covers: boolean) => {
  const whole = (
    <FrappUi>
      <ConversationFrame header={<Text>general</Text>}>
        <Text>The messages</Text>
        <KeyboardPanel covers={covers}>
          <Text>The library</Text>
        </KeyboardPanel>
      </ConversationFrame>
    </FrappUi>
  );
  act(() => {
    if (tree) tree.update(whole);
    else tree = create(whole);
  });
};

const named = (testID: string): ReactTestInstance =>
  tree!.root.find(
    (node) => typeof node.type === "string" && node.props.testID === testID,
  );

describe("ConversationFrame", () => {
  // Pulled up, the photo library covers the header and its way back too: drawn
  // among the messages it would pass under them (#9544).
  it("draws the composer's panel over its header, which a screen reader leaves while it is covered", () => {
    draw(false);
    const under = named("keyboard-panel-content");
    expect(drawnText(under)).toContain("general");
    expect(drawnText(under)).toContain("The messages");
    expect(drawnText(under)).not.toContain("The library");
    expect(drawnText(named("keyboard-panel"))).toBe("The library");
    expect(under.props.importantForAccessibility).toBe("auto");
    draw(true);
    expect(
      named("keyboard-panel-content").props.importantForAccessibility,
    ).toBe("no-hide-descendants");
  });
});
