import { size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import { draw, partsOnWeb, styleOnPhone } from "../../testing/parts";
import { brandMarkLook } from "./brand-mark.look";
import { BRAND_MARKS } from "./brand-mark.model";
import { BrandMark as PhoneMark } from "./brand-mark.phone";
import { brandMarkStates } from "./brand-mark.states";
import { BrandMark as WebMark } from "./brand-mark.web";

describe.each(Object.entries(brandMarkStates))("%s", (_, { props }) => {
  it("is its owner's artwork on both, as big as a symbol", () => {
    const { paths } = BRAND_MARKS[props.name];
    const onWeb = draw(WebMark, props);
    const onPhone = draw(PhoneMark, { ...props, tint: "#123456" });
    expect(partsOnWeb(brandMarkLook, onWeb)).toEqual(["frame"]);
    expect(onWeb.findAllByType("path").map(({ props: at }) => at.fill)).toEqual(
      paths.map(({ fill }) => fill ?? "currentColor"),
    );
    const drawn = onPhone.findAll(
      ({ type, props: at }) => String(type) === "Path" && Boolean(at.d),
    );
    expect(drawn.map(({ props: at }) => at.fill)).toEqual(
      paths.map(({ fill }) => fill ?? "#123456"),
    );
    expect(styleOnPhone(brandMarkLook, onPhone, "frame").width).toBe(
      props.size === "small" ? size.iconSmall : size.icon,
    );
  });
});
