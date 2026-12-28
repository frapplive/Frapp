import { accent as houseAccent } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import { draw, styleOnPhone } from "../../testing/parts";
import { progressLook } from "../progress/progress.look";
import { ProgressBar } from "../progress/progress.phone";
import { AccentPreview, type Accent } from "./around.phone";

const Bar = () => <ProgressBar share={0.5} tone="chapter" />;
const drawnIn = (accent: Accent) => {
  const bar = <Bar />;
  return styleOnPhone(
    progressLook,
    draw(AccentPreview, { accent, children: bar }),
    "fill",
  );
};

describe("the chapter's color", () => {
  it("is what a look draws once a chapter has one, and the house gold until then", () => {
    const theirs = { ...houseAccent, primary: "#123456" };
    expect(styleOnPhone(progressLook, draw(Bar, {}), "fill")).toMatchObject({
      backgroundColor: houseAccent.primary,
    });
    expect(drawnIn(theirs)).toMatchObject({ backgroundColor: "#123456" });
  });
});
