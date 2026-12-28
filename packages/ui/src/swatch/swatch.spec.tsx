import { AA_LARGE, contrastRatio, parseHex } from "@repo/color";
import { color } from "@repo/theme/tokens";
import { color as tokens } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { swatchLook } from "./swatch.look";
import { Swatch as PhoneSwatch } from "./swatch.phone";
import { swatchStates } from "./swatch.states";
import { Swatch as WebSwatch } from "./swatch.web";

describe.each(Object.entries(swatchStates))("%s", (_, state) => {
  it("is the same dot on both, painted the color it offers", () => {
    const web = draw(WebSwatch, state);
    const phone = draw(PhoneSwatch, state);
    const whole = state.as === "whole";
    const parts = [
      "frame",
      ...(whole ? [] : ["paint"]),
      ...(state.as === "ticked" && state.picked ? ["check"] : []),
    ];
    expect(partsOnWeb(swatchLook, web)).toEqual(parts);
    expect(partsOnPhone(swatchLook, phone)).toEqual(parts);
    const painted = whole ? "frame" : "paint";
    expect(styleOnPhone(swatchLook, phone, painted).backgroundColor).toBe(
      state.hex,
    );
    expect(
      web
        .findAll(({ props }) => !!props.style?.backgroundColor)
        .map(({ props }) => props.style.backgroundColor),
    ).toEqual([state.hex]);
  });
});

it.each(["whole", "ticked", "ringed"] as const)(
  "rings the picked one, %s",
  (as) => {
    const ringOf = (picked: boolean) => {
      const props = { hex: "#6b1024", picked, as };
      const { borderColor, backgroundColor } = styleOnPhone(
        swatchLook,
        draw(PhoneSwatch, props),
        "frame",
      );
      const { className } = draw(WebSwatch, props).findAll(({ props: at }) =>
        String(at.className).startsWith("ui-swatch-frame"),
      )[0]!.props;
      const web = String(className).match(/--ring-(on|dark)/);
      // The phone's ticked one is ringed by its frame's own fill.
      const phone = as === "ticked" ? backgroundColor : borderColor;
      return { web: Boolean(web), phone: phone === tokens.text };
    };
    expect(ringOf(true)).toEqual({ web: true, phone: true });
    expect(ringOf(false)).toEqual({ web: false, phone: false });
  },
);

it.each(["#ffffff", "#f7e7a1", "#e08a2e", "#c4122f", "#1d4ed8", "#0b0a0d"])(
  "has a check that can be seen on %s",
  (hex) => {
    const state = { hex, picked: true, as: "ticked" } as const;
    const ink = styleOnPhone(swatchLook, draw(PhoneSwatch, state), "check")
      .color as string;
    expect([color.text, color.ground]).toContain(ink);
    const seen = contrastRatio(
      parseHex(ink === color.ground ? color.ground : "#ffffff")!,
      parseHex(hex)!,
    );
    expect(seen).toBeGreaterThan(AA_LARGE);
    const classes = draw(WebSwatch, state).findAll(({ props }) =>
      String(props.className).includes("ui-swatch-check"),
    )[0]!.props.className as string;
    expect(classes.includes("--ink-dark")).toBe(ink === color.ground);
  },
);

it("keeps the ring clear of the next one, however many there are", () => {
  const { maxWidth, maxHeight } = styleOnPhone(
    swatchLook,
    draw(PhoneSwatch, swatchStates["on its own page, picked"]!),
    "frame",
  );
  expect([maxWidth, maxHeight]).toEqual([40, 40]);
});
