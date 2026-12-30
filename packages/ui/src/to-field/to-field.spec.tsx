import { size } from "@repo/theme/phone";
import { Pressable, ScrollView, TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Chip as PhoneChip } from "../chip/chip.phone";
import { Chip as WebChip } from "../chip/chip.web";
import { toFieldLook } from "./to-field.look";
import { ToField as PhoneTo } from "./to-field.phone";
import { toFieldStates } from "./to-field.states";
import { ToField as WebTo } from "./to-field.web";

const said = { label: "To", inputLabel: "People", onBackspaceEmpty: vi.fn() };
const onChange = vi.fn();
type State = (typeof toFieldStates)[string];
const onWeb = ({ picked, ...state }: State) =>
  draw(WebTo, {
    ...said,
    ...state,
    onChange,
    chips: picked.map((name) => <WebChip key={name} label={name} />),
  });
const onPhone = ({ picked, ...state }: State) =>
  draw(PhoneTo, {
    ...said,
    ...state,
    chips: picked.map((name) => <PhoneChip key={name} label={name} />),
  });

describe.each(Object.entries(toFieldStates))("%s", (_, state) => {
  it("is its word, what is picked and what is typed", () => {
    const web = onWeb(state);
    const phone = onPhone(state);
    expect(partsOnWeb(toFieldLook, web)).toEqual([
      "frame",
      "lines",
      "label",
      ...(state.closed ? [] : ["query"]),
    ]);
    expect(words(web)).toEqual(["To", ...state.picked]);
    expect(words(phone)).toEqual(["To", ...state.picked]);
    // Its box is as tall as the chips beside it, and a finger's are taller.
    const held = (rows: unknown[][]) =>
      rows.map(([part, style]) => [
        part,
        part === "query" ? { ...(style as object), height: null } : style,
      ]);
    const drawn = drawnAlike(toFieldLook, web, phone);
    expect(held(drawn.onWeb)).toEqual(held(drawn.onPhone));
  });
});

it("is edged in the chapter's color while it is typed in", () => {
  const state = toFieldStates.empty!;
  const phone = onPhone(state);
  act(() => phone.findByType(TextInput).props.onFocus({}));
  const edge = ([, style]: [string, Record<string, unknown>]) =>
    style.borderColor;
  const drawn = drawnAlike(toFieldLook, onWeb(state), phone, "focus");
  expect(edge(drawn.onWeb[0] as never)).toBe(edge(drawn.onPhone[0] as never));
});

it("isn't drawn as typed in once the box it was typed in has gone", () => {
  const look = (tree: ReactTestRenderer) =>
    JSON.stringify(styleOnPhone(toFieldLook, tree.root, "frame"));
  const at = (closed: boolean) => (
    <PhoneTo {...said} chips={null} value="" closed={closed} />
  );
  let tree!: ReactTestRenderer;
  act(() => void (tree = create(at(false))));
  const rest = look(tree);
  act(() => tree.root.findByType(TextInput).props.onFocus({}));
  expect(look(tree)).not.toBe(rest);
  act(() => tree.update(at(true)));
  expect(look(tree)).toBe(rest);
});

it("takes the last one back from an empty box, and only then", () => {
  const { onBackspaceEmpty } = said;
  const web = (value: string) =>
    onWeb({ picked: ["Jordan Ellis"], value }).findByType("input").props;
  const phone = (value: string) =>
    onPhone({ picked: ["Jordan Ellis"], value }).findByType(TextInput).props;
  const key = { key: "Backspace", defaultPrevented: false };
  web("Mar").onKeyDown(key);
  phone("Mar").onKeyPress({ nativeEvent: key });
  expect(onBackspaceEmpty).not.toHaveBeenCalled();
  web("").onKeyDown(key);
  phone("").onKeyPress({ nativeEvent: key });
  expect(onBackspaceEmpty).toHaveBeenCalledTimes(2);
});

it("leaves the frame out of what a screen reader stops on", () => {
  const phone = onPhone(toFieldStates.empty!);
  expect(phone.findAllByType(Pressable)[0]!.props.accessible).toBe(false);
});

it("stops growing at three lines of a finger's chips", () => {
  const phone = onPhone(toFieldStates["Many people"]!);
  const part = (name: string) => styleOnPhone(toFieldLook, phone, name);
  const { paddingVertical, gap } = part("lines");
  const { borderWidth, maxHeight } = part("frame");
  expect(maxHeight).toBe(
    3 * size.controlSmall +
      2 * Number(gap) +
      2 * Number(paddingVertical) +
      2 * Number(borderWidth),
  );
});

describe("the line being typed", () => {
  const chipsOf = (count: number) =>
    Array.from({ length: count }, (_, at) => <span key={at} />);

  it("is scrolled to on web as somebody is added, and left as one is taken out", () => {
    const frame = { scrollTop: 0, scrollHeight: 300 };
    const at = (count: number) => (
      <WebTo {...said} chips={chipsOf(count)} value="" onChange={onChange} />
    );
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(at(9), {
        createNodeMock: ({ type }) => (type === "div" ? frame : null),
      });
    });
    expect(frame.scrollTop).toBe(300);
    frame.scrollTop = 0;
    act(() => tree.update(at(8)));
    expect(frame.scrollTop).toBe(0);
    act(() => tree.update(at(9)));
    expect(frame.scrollTop).toBe(300);
  });

  it("is scrolled to on the phone as it is typed in or wraps, and left as one is taken out", () => {
    const frame = { scrollTop: 0, scrollHeight: 300 };
    const at = (count: number, value = "") => (
      <PhoneTo {...said} chips={chipsOf(count)} value={value} />
    );
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(at(9), {
        createNodeMock: ({ props }) =>
          (props as { "data-testid"?: string })["data-testid"] ===
          "to-field.frame"
            ? frame
            : null,
      });
    });
    const laidOut = (tall: number) =>
      act(() =>
        tree.root.findByType(ScrollView).props.onContentSizeChange(300, tall),
      );
    laidOut(200);
    frame.scrollTop = 0;
    act(() => tree.update(at(8)));
    laidOut(160);
    expect(frame.scrollTop).toBe(0);
    act(() => tree.update(at(8, "Mar")));
    expect(frame.scrollTop).toBe(300);
    frame.scrollTop = 0;
    laidOut(200);
    expect(frame.scrollTop).toBe(300);
  });
});
