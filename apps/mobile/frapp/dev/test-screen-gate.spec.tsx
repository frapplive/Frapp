import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({ Redirect: "Redirect" }));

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

afterEach(() => vi.unstubAllGlobals());

/** The gallery and the glass test, by their address (#8191). */
describe("TestScreenGate", () => {
  it("draws the screen on a build for development", () => {
    vi.stubGlobal("__DEV__", true);
    expect(render().root.findAllByType(Text)).toHaveLength(1);
  });

  it("sends everyone home on any other build", () => {
    vi.stubGlobal("__DEV__", false);
    const tree = render();
    expect(tree.root.findAllByType(Text)).toHaveLength(0);
    expect(tree.root.findByType("Redirect" as never).props.href).toBe(
      HOME_PATH,
    );
  });
});
