import { color } from "@repo/theme/phone";
import { Pressable, View } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { groupLook } from "../group/group.look";
import { rowLook } from "../row/row.look";
import type { RowSize } from "../row/row.model";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { radioLook } from "./radio.look";
import * as phone from "./radio.phone";
import { radioRowStates, radioStates } from "./radio.states";
import * as web from "./radio.web";

vi.mock("next/link", () => ({ default: "a" }));
const { ticked } = vi.hoisted(() => ({ ticked: vi.fn() }));
vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: ticked }));

type Style = Record<string, unknown>;
type Said = {
  value: "roomy" | "tight" | null;
  disabled?: boolean;
  onChange?: (value: "roomy" | "tight") => void;
};

const Web = ({ onChange = () => {}, ...said }: Said) => (
  <web.RadioGroup label="Density" pictures onChange={onChange} {...said}>
    <web.RadioPicture value="roomy" title="Roomy" picture={<i />} />
    <web.RadioPicture value="tight" title="Tight" picture={<i />} />
  </web.RadioGroup>
);
const Phone = ({ onChange = () => {}, ...said }: Said) => (
  <phone.RadioGroup label="Density" pictures onChange={onChange} {...said}>
    <phone.RadioPicture value="roomy" title="Roomy" picture={<View />} />
    <phone.RadioPicture value="tight" title="Tight" picture={<View />} />
  </phone.RadioGroup>
);
type RowsSaid = Said & { size?: RowSize; meta?: string; plain?: boolean };

const WebRows = ({
  onChange = () => {},
  size = "base",
  meta,
  ...said
}: RowsSaid) => (
  <web.RadioGroup label="Density" onChange={onChange} {...said}>
    <web.RadioRow value="roomy" title="Roomy" size={size} />
    <web.RadioRow value="tight" title="Tight" size={size} meta={meta} />
  </web.RadioGroup>
);
const Rows = ({
  onChange = () => {},
  size = "base",
  meta,
  ...said
}: RowsSaid) => (
  <phone.RadioGroup label="Density" onChange={onChange} {...said}>
    <phone.RadioRow value="roomy" title="Roomy" size={size} />
    <phone.RadioRow value="tight" title="Tight" size={size} meta={meta} />
  </phone.RadioGroup>
);

describe.each(Object.entries(radioRowStates))(
  "in rows, %s",
  (_, { draws, ...said }) => {
    it("draws its rows in one look on both, the picked one filled", () => {
      const onWeb = draw(WebRows, said);
      const onPhone = draw(Rows, said);
      expect(partsOnWeb(rowLook, onWeb)).toEqual(draws);
      expect(partsOnPhone(rowLook, onPhone)).toEqual(draws);
      const alike = drawnAlike(rowLook, onWeb, onPhone, undefined, {
        by: "touch",
      });
      expect(alike.onWeb).toEqual(alike.onPhone);
      expect(words(onWeb)).toEqual(words(onPhone));
      const filled = alike.onWeb
        .filter(([part]) => part === "row")
        .map(([, style]) => (style as Style).backgroundColor === color.held);
      expect(filled).toEqual([said.value === "roomy", said.value === "tight"]);
      for (const at of [
        onWeb.findAllByType(WebSymbol),
        onPhone.findAllByType(PhoneSymbol),
      ])
        expect(at.map(({ props }) => props.name)).toEqual(
          said.value ? ["check"] : [],
        );
    });
  },
);

it("marks the picked row by its check alone, unboxed, in what floats", () => {
  const rows = draw(WebRows, { value: "roomy", plain: true });
  expect(partsOnWeb(groupLook, rows)).toEqual([]);
  const worn = rows
    .findAllByProps({ role: "listitem" })
    .map(({ props }) => props.className as string);
  expect(worn).toHaveLength(2);
  for (const className of worn) {
    expect(className).toContain("ui-row-row--stands-float");
    expect(className).not.toContain("--current-row");
  }
});

describe.each(Object.entries(radioStates))("%s", (_, { draws, ...said }) => {
  it("draws its pictures in one look on both", () => {
    const onWeb = draw(Web, said);
    const onPhone = draw(Phone, said);
    expect(partsOnWeb(radioLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(radioLook, onPhone)).toEqual(draws);
    const alike = drawnAlike(radioLook, onWeb, onPhone);
    expect(alike.onWeb).toEqual(alike.onPhone);
    expect(words(onWeb)).toEqual(words(onPhone));
  });

  it("says which is picked", () => {
    const checked = [said.value === "roomy", said.value === "tight"];
    const onWeb = draw(Web, said).findAllByProps({ role: "radio" });
    expect(onWeb.map(({ props }) => props["aria-checked"])).toEqual(checked);
    for (const Drawing of [Phone, Rows]) {
      const radios = draw(Drawing, said).findAll(
        ({ type, props }) =>
          (type === Pressable || type === View) &&
          props.accessibilityRole === "radio",
        { deep: false },
      );
      expect(radios).toHaveLength(2);
      for (const { props } of radios)
        expect(props.accessibilityState.checked).toBe(
          checked[props.accessibilityLabel === "Roomy" ? 0 : 1],
        );
    }
  });
});

it.each([
  ["a picture", Phone],
  ["a row", Rows],
])("ticks as %s is picked, and not when it already was", (_, Drawing) => {
  const onChange = vi.fn();
  const radios = draw(Drawing, { value: "roomy", onChange })
    .findAllByType(Pressable)
    .filter(({ props }) => props.accessibilityRole === "radio");
  const press = (at: number) => act(() => radios[at]!.props.onPress());
  ticked.mockClear();
  press(0);
  expect(ticked).not.toHaveBeenCalled();
  press(1);
  expect(ticked).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenLastCalledWith("tight");
});
