import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({ usePathname: () => "/" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { Text } from "react-native";
import { composerAnatomy, size } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { Button } from "@repo/ui/phone/button";
import { BAR_EDGE } from "@repo/ui/phone/stands-on";
import { DropAnswers, DropFoot } from "./drop-foot";
import { DropWords } from "./drop-words";
import { FrappUi } from "./provider";

let tree: ReactTestRenderer | undefined;
const draw = (ui: React.ReactElement) =>
  act(() => {
    const whole = <FrappUi>{ui}</FrappUi>;
    if (tree) tree.update(whole);
    else tree = create(whole);
  });
const byId = (id: string) =>
  tree!.root.findAll(
    (node) => typeof node.type === "string" && node.props.testID === id,
  );
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("the bar where a page is for writing (#9140)", () => {
  const Words = () => (
    <DropWords value="" empty placeholder="Message #general" />
  );

  it("keeps the same field as what stands over it, and beside it, comes and goes", () => {
    const at = (over: boolean) => (
      <DropFoot
        over={over ? <Text>Replying to Maya</Text> : null}
        lead={over ? <Text>Plus</Text> : null}
        after={over ? <Text>Send</Text> : null}
      >
        <Words />
      </DropFoot>
    );
    const field = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput")[0];
    draw(at(false));
    const first = field();
    draw(at(true));
    expect(screenText(tree!)).toContain("Replying to Maya");
    expect(field()).toBe(first);
    draw(at(false));
    expect(field()).toBe(first);
  });

  // Beside the plus and Send the words had about 200 across, half what
  // they had before the bar, so anything past a few words was a tall sliver.
  it("gives words that wrap the bar's whole width, until they are gone", () => {
    const at = (words: string) => (
      <DropFoot lead={<Text>Plus</Text>} after={<Text>Send</Text>}>
        <DropWords
          value={words}
          empty={words === ""}
          placeholder="Message #general"
        />
      </DropFoot>
    );
    const field = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput")[0]!;
    const stands = (height: number) =>
      act(() =>
        field().props.onLayout({ nativeEvent: { layout: { height } } }),
      );
    const well = () => flatStyle(byId("drop-well")[0]!.props.style);
    // A sibling whose order changes has the phone take the ones after it out
    // and put them back, so the field lost its focus as the words wrapped.
    const orders = () =>
      tree!.root
        .findAll((node) => typeof node.type === "string")
        .map((node) => flatStyle(node.props.style).zIndex);
    const line = composerAnatomy.control;
    const taller = line - 2 * composerAnatomy.fieldPad;
    draw(at("On my way"));
    const first = field();
    const inOrder = orders();
    stands(line);
    expect(well().marginRight).toBeUndefined();
    draw(at("On my way, and I have the tent in my trunk"));
    stands(line + taller);
    const beside = -(size.barControl + BAR_EDGE);
    expect(well().marginRight).toBe(beside);
    // Room for the buttons under the words.
    expect(well().paddingBottom).toBeGreaterThanOrEqual(size.barControl);
    expect(field()).toBe(first);
    expect(orders()).toEqual(inOrder);
    // At that width it is one line again, and stays where it is.
    stands(line);
    expect(well().marginRight).toBe(beside);
    draw(at(""));
    expect(well().marginRight).toBeUndefined();
  });

  // Two lines left empty by return are still tall, with nothing to send.
  it("keeps tall words inside the glass where nothing stands after them", () => {
    draw(
      <DropFoot start={<Text>X</Text>} tail={<Text>Mic</Text>} after={null}>
        <DropWords value={"\n"} empty={false} placeholder="Message #general" />
      </DropFoot>,
    );
    act(() =>
      tree!.root
        .findAll((node) => (node.type as unknown) === "TextInput")[0]!
        .props.onLayout({ nativeEvent: { layout: { height: 200 } } }),
    );
    const well = flatStyle(byId("drop-well")[0]!.props.style);
    expect(well.marginLeft).toBeLessThan(0);
    expect(well.marginRight).toBeUndefined();
    // The mic is in the row under the words, not beside them.
    expect(flatStyle(byId("drop-tail")[0]!.props.style).position).toBe(
      "absolute",
    );
  });

  it("is the bar's height with one line in it", () => {
    draw(
      <DropFoot>
        <Words />
      </DropFoot>,
    );
    const drop = flatStyle(byId("drop")[0]!.props.style);
    const row = flatStyle(byId("drop-row")[0]!.props.style);
    const well = flatStyle(byId("drop-well")[0]!.props.style);
    expect(
      Number(row.paddingTop) +
        Number(well.minHeight) +
        Number(drop.paddingBottom),
    ).toBe(size.barRow);
  });

  it("holds two answers in halves, as tall as the box that takes their place", () => {
    draw(
      <DropFoot>
        <Words />
      </DropFoot>,
    );
    const edges = (row: string) => {
      const drop = flatStyle(byId("drop")[0]!.props.style);
      const { paddingTop } = flatStyle(byId(row)[0]!.props.style);
      return [paddingTop, drop.paddingBottom, drop.paddingHorizontal];
    };
    const box = edges("drop-row");
    draw(
      <DropAnswers>
        <Button wide label="Decline" onPress={() => undefined} />
        <Button wide label="Accept" variant="main" onPress={() => undefined} />
      </DropAnswers>,
    );
    expect(edges("drop-answers")).toEqual(box);
    const answers = byId("drop-answers")[0]!.children;
    expect(answers).toHaveLength(2);
    for (const label of ["Decline", "Accept"]) {
      const button = tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === label,
      );
      const style = button.props.style({ pressed: false });
      expect(flatStyle(style).height).toBe(size.barControl);
    }
  });
});
