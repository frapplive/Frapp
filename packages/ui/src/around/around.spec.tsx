import { accent as houseAccent } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import { draw, styleOnPhone } from "../../testing/parts";
import { progressLook } from "../progress/progress.look";
import { ProgressRing } from "../progress/progress.phone";
import { AccentPreview, type Accent } from "./around.phone";

const Ring = () => (
  <ProgressRing share={0.5} size={20} line={3} tone="chapter" />
);
const drawnIn = (accent: Accent) => {
  const ring = <Ring />;
  return styleOnPhone(
    progressLook,
    draw(AccentPreview, { accent, children: ring }),
    "drawn",
  );
};

describe("the chapter's color", () => {
  it("is what a look draws once a chapter has one, and the house gold until then", () => {
    const theirs = { ...houseAccent, primary: "#123456" };
    expect(styleOnPhone(progressLook, draw(Ring, {}), "drawn")).toMatchObject({
      stroke: houseAccent.primary,
    });
    expect(drawnIn(theirs)).toMatchObject({ stroke: "#123456" });
  });
});
