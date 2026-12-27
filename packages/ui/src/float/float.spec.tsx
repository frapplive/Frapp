import { color, lift } from "@repo/theme/phone";
import { View } from "react-native";
import { expect, it } from "vitest";
import { draw, drawnAlike, styleOnPhone } from "../../testing/parts";
import { floatLook } from "./float.look";
import { floatPanel as phonePanel } from "./float.phone";
import { floatStates } from "./float.states";
import { floatPanelClass as webPanel } from "./float.web";

const Web = ({ rows }: { rows: boolean }) => (
  <div className={webPanel("", { holds: rows ? "rows" : undefined })} />
);
const Phone = (said: { rows?: boolean; casts?: boolean }) => (
  <View {...phonePanel(said)} />
);

it.each(Object.entries(floatStates))(
  "draws one panel on both %s",
  (_, { rows }) => {
    const { onWeb, onPhone } = drawnAlike(
      floatLook,
      draw(Web, { rows }),
      draw(Phone, { rows }),
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
  },
);

it("casts a shadow on the page, and none on a thing held down", () => {
  const panel = (said: { casts?: boolean }) =>
    styleOnPhone(floatLook, draw(Phone, said), "panel");
  expect(panel({}).backgroundColor).toBe(color.float);
  expect(panel({}).boxShadow).toBeTruthy();
  expect(panel({ casts: false }).boxShadow).toBeUndefined();
  expect(lift.onPage.fill).toBe(color.float);
});
