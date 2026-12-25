import { font, italicFont } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import { fontFaces } from "./font-faces";

// A family no one registered draws in the phone's own font, silently.
describe("the faces the app registers", () => {
  it("are exactly the ones a text style can name", () => {
    expect(Object.keys(fontFaces).sort()).toEqual(
      [...Object.values(font), ...Object.values(italicFont)].sort(),
    );
  });
});
