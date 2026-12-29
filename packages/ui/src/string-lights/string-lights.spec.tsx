import { STRING_LIGHTS } from "@repo/theme/string-lights";
import { accent, timing } from "@repo/theme/phone";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { withDelay } from "react-native-reanimated";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { UiContext } from "../around/around.phone";
import { StringLights as PhoneLights } from "./string-lights.phone";
import { stringLightsStates } from "./string-lights.states";
import { StringLights as WebLights } from "./string-lights.web";

const values = (part: { props: Record<string, unknown> }) =>
  Object.values(part.props).map(String);

describe.each(Object.entries(stringLightsStates))("%s", (_, { props }) => {
  it("draws every light and both marks on both, and nothing off the grid", () => {
    const onWeb = draw(WebLights, props);
    const lights = onWeb
      .findAllByType("g")
      .filter(({ props: at }) => at.style?.transitionDelay);
    expect(lights).toHaveLength(STRING_LIGHTS.wide.lights.length);
    expect(new Set(lights.map(({ props: at }) => at.style.opacity))).toEqual(
      new Set([props.lit ? 1 : 0]),
    );
    const onPhone = draw(PhoneLights, props);
    for (const drawn of [onWeb, onPhone]) {
      const all = drawn.findAll(({ type }) => typeof type === "string");
      expect(all.flatMap(values).filter((at) => /NaN/.test(at))).toEqual([]);
      expect(
        new Set(
          drawn
            .findAll(({ props: at }) => at.fillRule === "evenodd")
            .map(({ props: at }) => at.fill),
        ).size,
      ).toBe(2);
    }
  });
});

describe("on the phone", () => {
  beforeEach(() => vi.mocked(withDelay).mockClear());

  it("comes on one light after another, and at once under Reduce Motion", () => {
    const around = (reduceMotion: boolean) => ({
      accent,
      reduceTransparency: false,
      reduceMotion,
      screenReader: false,
      webOrigin: "",
    });
    const lights = (lit: boolean, still: boolean) => (
      <UiContext value={around(still)}>
        <PhoneLights lit={lit} />
      </UiContext>
    );
    for (const still of [false, true]) {
      let drawn!: ReactTestRenderer;
      act(() => {
        drawn = create(lights(false, still));
      });
      vi.mocked(withDelay).mockClear();
      act(() => drawn.update(lights(true, still)));
      expect(vi.mocked(withDelay).mock.calls.map(([after]) => after)).toEqual(
        still
          ? []
          : STRING_LIGHTS.narrow.lights.map(
              (_, index) => index * timing.doorLightBeat,
            ),
      );
    }
  });
});
