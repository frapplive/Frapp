import { accent } from "@repo/theme/phone";
import { withRepeat } from "react-native-reanimated";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { UiContext } from "../around/around.phone";
import { crestLook } from "./crest.look";
import { Crest as PhoneCrest } from "./crest.phone";
import { crestStates } from "./crest.states";
import { Crest as WebCrest } from "./crest.web";

describe.each(Object.entries(crestStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(crestLook, draw(WebCrest, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(crestLook, draw(PhoneCrest, props))).toEqual(draws);
  });
});

const still = {
  accent,
  reduceTransparency: false,
  reduceMotion: true,
  screenReader: false,
  webOrigin: "",
};

describe("its light", () => {
  beforeEach(() => vi.mocked(withRepeat).mockClear());

  it("breathes while it thinks, on both", () => {
    const moves = (light: true | "breathing") =>
      JSON.stringify(
        draw(WebCrest, { light })
          .findAllByType("span")
          .map(({ props }) => props.className),
      ).includes("fr:motion-safe:animate-crest");
    expect(moves(true)).toBe(false);
    expect(moves("breathing")).toBe(true);
    draw(PhoneCrest, { light: true });
    expect(withRepeat).not.toHaveBeenCalled();
    draw(PhoneCrest, { light: "breathing" });
    expect(withRepeat).toHaveBeenCalledOnce();
  });

  it("holds still for someone who asked for less motion", () => {
    const Still = () => (
      <UiContext value={still}>
        <PhoneCrest light="breathing" />
      </UiContext>
    );
    expect(partsOnPhone(crestLook, draw(Still, {}))).toContain("light");
    expect(withRepeat).not.toHaveBeenCalled();
  });
});
