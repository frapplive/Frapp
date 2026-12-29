import { STRING_LIGHTS, STRING_LIGHTS_SCENE } from "@repo/theme/string-lights";
import { accent, timing } from "@repo/theme/phone";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { withDelay } from "react-native-reanimated";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { UiContext } from "../around/around.phone";
import { StringLights as PhoneLights } from "./string-lights.phone";
import { stringLightsStates } from "./string-lights.states";
import {
  StringLights as WebLights,
  StringLightsScene,
} from "./string-lights.web";

const values = (part: { props: Record<string, unknown> }) =>
  Object.values(part.props).map(String);

/** The lights in a drawing on web: how lit each is, one after another. */
const lightsIn = (drawn: ReturnType<typeof draw>) =>
  drawn
    .findAllByType("g")
    .filter(({ props: at }) => at.style?.transitionDelay)
    .map(({ props: at }) => at.style as { opacity: number });

describe.each(Object.entries(stringLightsStates))("%s", (_, { props }) => {
  it("draws every light and both marks on both, and nothing off the grid", () => {
    const onWeb = draw(WebLights, props);
    expect(lightsIn(onWeb).map(({ opacity }) => opacity)).toEqual(
      STRING_LIGHTS.wide.lights.map(() => (props.lit ? 1 : 0)),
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

it.each([false, true])(
  "stands what they say between the two, once, in a scene lit %s",
  (lit) => {
    const scene = draw(StringLightsScene, { lit, children: "said" });
    // The picture for a narrow page, and the scene for a wide one.
    const drawn = [
      ...STRING_LIGHTS.wide.lights,
      ...STRING_LIGHTS_SCENE.strand.lights,
    ];
    expect(lightsIn(scene).map(({ opacity }) => opacity)).toEqual(
      drawn.map(() => (lit ? 1 : 0)),
    );
    const all = scene.findAll(({ type }) => typeof type === "string");
    const said = all.filter(({ children }) => children.includes("said"));
    expect(said).toHaveLength(1);
    // Claude's tile, what they say, then Frapp's.
    const row = said[0]!.parent!.children as ReactTestInstance[];
    expect(row.map((part) => part.findAllByType("svg").length > 0)).toEqual([
      true,
      false,
      true,
    ]);
    expect(all.flatMap(values).filter((at) => /NaN/.test(at))).toEqual([]);
  },
);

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
