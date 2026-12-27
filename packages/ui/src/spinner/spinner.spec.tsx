import { accent } from "@repo/theme/phone";
import { createElement } from "react";
import { withRepeat } from "react-native-reanimated";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { UiContext } from "../around/around.phone";
import { spinnerLook } from "./spinner.look";
import { Spinner as PhoneSpinner } from "./spinner.phone";
import { Spinner as WebSpinner } from "./spinner.web";

const PARTS = ["frame", "track", "turning"];

beforeEach(() => vi.mocked(withRepeat).mockClear());

it("draws its parts, and turns, on both", () => {
  const web = draw(WebSpinner, {});
  expect(partsOnWeb(spinnerLook, web)).toEqual(PARTS);
  expect(web.findByType("svg").props.className).toContain("fr:animate-spin");
  expect(partsOnPhone(spinnerLook, draw(PhoneSpinner, {}))).toEqual(PARTS);
  expect(withRepeat).toHaveBeenCalledOnce();
});

it("stands still for someone who asked for less motion", () => {
  expect(draw(WebSpinner, {}).findByType("svg").props.className).toContain(
    "fr:motion-reduce:animate-none",
  );
  const around = {
    accent,
    reduceTransparency: false,
    reduceMotion: true,
    screenReader: false,
    webOrigin: "",
  };
  const Still = () =>
    createElement(UiContext, { value: around }, createElement(PhoneSpinner));
  expect(partsOnPhone(spinnerLook, draw(Still, {}))).toEqual(PARTS);
  expect(withRepeat).not.toHaveBeenCalled();
});
