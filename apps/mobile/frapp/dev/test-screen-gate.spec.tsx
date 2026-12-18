import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

const allowed = vi.hoisted(() => ({ value: null as boolean | null }));

vi.mock("expo-router", () => ({ Redirect: "Redirect" }));
vi.mock("./ring-proof", () => ({
  useTestScreensAllowed: () => allowed.value,
}));

import { HOME_PATH } from "../shell/places";
import { TestScreenGate } from "./test-screen-gate";

function render(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestScreenGate>
        <Text>the test screen</Text>
      </TestScreenGate>,
    );
  });
  return renderer;
}

/** The gallery and the glass test, by their address (#8191). */
describe("TestScreenGate", () => {
  it("draws the screen for a developer or the ring proof's tester", () => {
    allowed.value = true;
    expect(render().root.findAllByType(Text)).toHaveLength(1);
  });

  it("sends any other member home", () => {
    allowed.value = false;
    const tree = render();
    expect(tree.root.findAllByType(Text)).toHaveLength(0);
    expect(tree.root.findByType("Redirect" as never).props.href).toBe(
      HOME_PATH,
    );
  });

  it("draws nothing while the account is still loading", () => {
    allowed.value = null;
    expect(render().toJSON()).toBeNull();
  });
});
