import { tokenName } from "@repo/theme/frapp-css";
import { TextInput } from "react-native";
import { expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { colorOf } from "../look/phone";
import { PENS, written } from "./paper-field.model";
import { PaperField as PhoneField } from "./paper-field.phone";
import { PaperField as WebField } from "./paper-field.web";

const said = { label: "Event name", value: "", onChange: vi.fn() };
const PLACES = Object.keys(PENS) as (keyof typeof PENS)[];

it.each(PLACES)("is written in the ink of what it is on: %s", (on) => {
  const { ink, quiet } = PENS[on];
  const web = draw(WebField, { ...said, at: "", on }).findByType("textarea");
  const classes = web.props.className.split(" ");
  const named = (key: string) => tokenName(key.replace(".", "-"));
  expect(classes).toContain(`fr:caret-${named(ink)}`);
  expect(classes).toContain(`fr:placeholder:text-${named(quiet)}`);
  const phone = draw(PhoneField, {
    ...said,
    at: { testID: "name" },
    role: "title",
    on,
  }).findByType(TextInput);
  expect(phone.props).toMatchObject({
    cursorColor: colorOf(ink),
    placeholderTextColor: colorOf(quiet),
  });
});

it("is as tall as its words, with no cap to scroll under", () => {
  const web = draw(WebField, { ...said, at: "" }).findByType("textarea");
  expect(web.props.className).not.toMatch(/max-h-|overflow-/);
});

it("keeps what is pasted on one line, unless it is for writing", () => {
  expect(written("Formal\n  and dinner", false)).toBe("Formal and dinner");
  expect(written("Formal\nand dinner", true)).toBe("Formal\nand dinner");
});
