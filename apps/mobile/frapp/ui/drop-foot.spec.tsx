import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ back: vi.fn() }));
vi.mock("expo-router", () => ({
  useRouter: () => router,
  usePathname: () => "/",
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { Text } from "react-native";
import { composerAnatomy, size } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { BAR_EDGE } from "./bar-move";
import { BackInBar, DropBackPlace, DropFoot } from "./drop-foot";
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
const button = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  )[0];

beforeEach(() => {
  router.back.mockClear();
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

  it("leads with the page's way back, and goes there once for a double tap", () => {
    draw(
      <DropBackPlace to="Channels">
        <DropFoot>
          <Words />
        </DropFoot>
      </DropBackPlace>,
    );
    const back = button("Back to Channels")!;
    act(() => {
      back.props.onPress();
      back.props.onPress();
    });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("does what the page asks for instead of going back", () => {
    const leave = vi.fn();
    draw(
      <DropBackPlace onPress={leave}>
        <DropFoot>
          <Words />
        </DropFoot>
      </DropBackPlace>,
    );
    act(() => button("Back")!.props.onPress());
    expect(leave).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
  });

  it("has no way back where nothing gives it one (a note over a meeting)", () => {
    draw(
      <DropFoot>
        <Words />
      </DropFoot>,
    );
    expect(button("Back")).toBeUndefined();
  });

  it("keeps the same field as what stands over it, and beside it, comes and goes", () => {
    const at = (over: boolean) => (
      <DropBackPlace to="Channels">
        <DropFoot
          over={over ? <Text>Replying to Maya</Text> : null}
          lead={over ? <Text>Plus</Text> : null}
          after={over ? <Text>Send</Text> : null}
        >
          <Words />
        </DropFoot>
      </DropBackPlace>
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

  // Beside Back, the plus and Send the words had about 200 across, half what
  // they had before the bar, so anything past a few words was a tall sliver.
  it("gives words that wrap the bar's whole width, until they are gone", () => {
    const at = (words: string) => (
      <DropBackPlace to="Channels">
        <DropFoot lead={<Text>Plus</Text>} after={<Text>Send</Text>}>
          <DropWords
            value={words}
            empty={words === ""}
            placeholder="Message #general"
          />
        </DropFoot>
      </DropBackPlace>
    );
    const field = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput")[0]!;
    const stands = (height: number) =>
      act(() =>
        field().props.onLayout({ nativeEvent: { layout: { height } } }),
      );
    const well = () => flatStyle(byId("drop-well")[0]!.props.style);
    const line = composerAnatomy.control;
    const taller = line - 2 * composerAnatomy.fieldPad;
    draw(at("On my way"));
    const first = field();
    stands(line);
    expect(well().marginLeft).toBeUndefined();
    draw(at("On my way, and I have the tent in my trunk"));
    stands(line + taller);
    const beside = -(size.barControl + BAR_EDGE);
    expect([well().marginLeft, well().marginRight]).toEqual([beside, beside]);
    // Room for the buttons under the words.
    expect(well().paddingBottom).toBeGreaterThanOrEqual(size.barControl);
    expect(field()).toBe(first);
    // At that width it is one line again, and stays where it is.
    stands(line);
    expect(well().marginLeft).toBe(beside);
    draw(at(""));
    expect(well().marginLeft).toBeUndefined();
  });

  // Two lines left empty by return are still tall, with nothing to send.
  it("keeps tall words inside the glass where nothing stands after them", () => {
    draw(
      <DropBackPlace to="Channels">
        <DropFoot tail={<Text>Mic</Text>} after={null}>
          <DropWords value={"\n"} empty={false} placeholder="Message #general" />
        </DropFoot>
      </DropBackPlace>,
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

  it("doesn't leave the page on the second tap of the X that was in Back's place", () => {
    const at = (start: React.ReactNode) => (
      <DropBackPlace to="Channels">
        <DropFoot start={start}>
          <Words />
        </DropFoot>
      </DropBackPlace>
    );
    draw(at(<Text>X</Text>));
    draw(at(null));
    act(() => button("Back to Channels")!.props.onPress());
    expect(router.back).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => button("Back to Channels")!.props.onPress());
    expect(router.back).toHaveBeenCalledTimes(1);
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

  it("gives a page with nothing to write in its way back, and only a page that has one", () => {
    draw(
      <DropBackPlace to="Messages">
        <BackInBar />
      </DropBackPlace>,
    );
    expect(button("Back to Messages")).toBeDefined();
    draw(<BackInBar />);
    expect(button("Back")).toBeUndefined();
  });
});
