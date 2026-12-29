import { NavigationContext } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { AccessibilityInfo, Keyboard, Text } from "react-native";
import {
  useReducedMotion,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { motion, size, space } from "@repo/theme/phone";
import { useFade } from "@repo/ui/phone/motion";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { fakeScreen } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";

/**
 * What everything grown out of the bar shares (`BarGrown`, #9165): one at a
 * time, the drag that closes it, and the height it stands at.
 */
let tree: ReactTestRenderer | undefined;
const draw = (ui: ReactNode) => {
  const whole = <FrappUi>{ui}</FrappUi>;
  return act(async () => {
    if (tree) tree.update(whole);
    else tree = create(whole);
  });
};
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const host = (testID: string, holding?: string) =>
  tree!.root.find(
    (node) =>
      typeof node.type === "string" &&
      node.props.testID === testID &&
      (!holding || node.findAllByProps({ children: holding }).length > 0),
  );
const drawn = (testID: string, holding?: string) =>
  flatStyle(host(testID, holding).props.style);
/** The phone lays out what is in the panel, `tall` in all. */
const settle = (testID: string, tall: number, holding?: string) =>
  act(() =>
    host(`${testID}-inside`, holding).props.onLayout({
      nativeEvent: { layout: { height: tall } },
    }),
  );
const pull = (down: number, holding?: string) => {
  const detector = tree!.root
    .findAll((node) => (node.type as unknown) === "GestureDetector")
    .find(
      (node) =>
        !holding || node.findAllByProps({ children: holding }).length > 0,
    )!;
  const { handlers } = detector.props.gesture as {
    handlers: Record<string, (event: object) => void>;
  };
  act(() => {
    handlers.onChange!({ translationY: down });
    handlers.onEnd!({ translationY: down, velocityY: 0 });
  });
};

const sheet = (title: string) => (
  <Sheet open onClose={vi.fn()} title={title}>
    <Text>{`In ${title}`}</Text>
  </Sheet>
);

describe("one panel at a time", () => {
  it("gives its place to the next, which grows from its height, and has it back after", async () => {
    await draw(sheet("Log hours"));
    settle("sheet", 420, "Log hours");
    await draw(
      <>
        {sheet("Log hours")}
        <Dialog
          open
          title="Discard your changes?"
          onClose={vi.fn()}
          actions={<Button label="Keep editing" onPress={vi.fn()} />}
        />
      </>,
    );
    expect(drawn("sheet").opacity).toBe(0);
    expect(host("sheet").props.pointerEvents).toBe("none");
    expect(drawn("dialog").opacity).toBe(1);
    // Not from the bar: from what it took the place of.
    expect(drawn("dialog").height).toBe(420);
    settle("dialog", 180);
    expect(drawn("dialog").height).toBe(180);
    await draw(sheet("Log hours"));
    expect(drawn("sheet").opacity).toBe(1);
    expect(host("sheet").props.pointerEvents).toBe("auto");
    expect(drawn("sheet").height).toBe(420);
  });

  it("counts none whose page another covers, even one that opens or grows last", async () => {
    const under = fakeScreen();
    const pages = (late: boolean) => (
      <>
        <Text>Page</Text>
        {sheet("In front")}
        <NavigationContext.Provider value={under.navigation as never}>
          {late ? sheet("Behind") : null}
        </NavigationContext.Provider>
      </>
    );
    under.blur();
    await draw(pages(false));
    await draw(pages(true));
    settle("sheet", 500, "Behind");
    expect(drawn("sheet", "In front").opacity).toBe(1);
    expect(host("sheet", "In front").props.pointerEvents).toBe("auto");
    // Its page in front again, it is the one on top, as it was left.
    act(() => under.focus());
    expect(drawn("sheet", "Behind").opacity).toBe(1);
    expect(drawn("sheet", "In front").opacity).toBe(0);
  });
});

describe("a drag down", () => {
  beforeEach(() => vi.mocked(withDelay).mockClear());

  it("closes a question by its words, as a tap outside does", async () => {
    const onClose = vi.fn();
    await draw(
      <Dialog
        open
        title="Leave the chapter?"
        line="You'd need a new invite."
        onClose={onClose}
        actions={<Button label="Stay" onPress={vi.fn()} />}
      />,
    );
    pull(10);
    expect(onClose).not.toHaveBeenCalled();
    pull(200);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs a question straight back while its answer is carried out (#9348)", async () => {
    const onClose = vi.fn();
    await draw(
      <Dialog
        open
        busy
        title="Delete this thread?"
        onClose={onClose}
        actions={<Button label="Delete" onPress={vi.fn()} />}
      />,
    );
    pull(200);
    expect(onClose).not.toHaveBeenCalled();
    expect(withDelay).not.toHaveBeenCalled();
  });

  it("scrolls a question's words instead where they are taller than their room", async () => {
    await draw(
      <Dialog
        open
        title="Leave the chapter?"
        onClose={vi.fn()}
        actions={<Button label="Stay" onPress={vi.fn()} />}
      />,
    );
    const words = () =>
      tree!.root.find((node) => (node.type as unknown) === "ScrollView");
    const detectors = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "GestureDetector")
        .length;
    const lay = (room: number, tall: number) =>
      act(() => {
        words().props.onLayout({ nativeEvent: { layout: { height: room } } });
        words().props.onContentSizeChange(0, tall);
      });
    lay(120, 120);
    expect(words().props.scrollEnabled).toBe(false);
    expect(detectors()).toBe(1);
    lay(120, 300);
    expect(words().props.scrollEnabled).toBe(true);
    expect(detectors()).toBe(0);
  });

  it("closes a sheet with a head of its own by that head", async () => {
    const onClose = vi.fn();
    await draw(
      <Sheet
        open
        onClose={onClose}
        label="Join the council?"
        head={<Text>Join the council?</Text>}
      >
        <Text>What it sees</Text>
      </Sheet>,
    );
    pull(200, "Join the council?");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves one that stays open after all where it was", async () => {
    // Its owner is still saving, and keeps it.
    await draw(sheet("Same person?"));
    pull(200);
    expect(withDelay).toHaveBeenCalledTimes(1);
    expect(drawn("sheet").transform).toEqual([{ translateY: 0 }]);
  });
});

describe("the height it stands at", () => {
  it("gets no shorter while it is searched", async () => {
    const roles = (query: string) => (
      <Sheet open onClose={vi.fn()} title="Roles">
        <SheetSearch value={query} onChange={vi.fn()} placeholder="Find" />
      </Sheet>
    );
    await draw(roles(""));
    settle("sheet", 480);
    expect(drawn("sheet-inside").minHeight).toBeUndefined();
    await draw(roles("tre"));
    expect(drawn("sheet-inside").minHeight).toBe(480);
    await draw(roles(""));
    expect(drawn("sheet-inside").minHeight).toBeUndefined();
  });

  it("stands on the keyboard with only a small gap", async () => {
    const heard = new Map<string, Set<(event: never) => void>>();
    vi.mocked(Keyboard.addListener).mockImplementation((name, listener) => {
      const all = heard.get(name) ?? new Set();
      heard.set(name, all.add(listener as never));
      return { remove: () => all.delete(listener as never) } as never;
    });
    try {
      await draw(sheet("Invite"));
      expect(drawn("sheet-dock").paddingBottom).toBe(size.floatingBarFoot);
      act(() =>
        ["keyboardWillShow", "keyboardDidShow"].forEach((name) =>
          heard
            .get(name)
            ?.forEach((listener) =>
              listener({ endCoordinates: { height: 300 } } as never),
            ),
        ),
      );
      expect(drawn("sheet-dock").paddingBottom).toBe(space[2]);
    } finally {
      vi.mocked(Keyboard.addListener).mockImplementation(
        () => ({ remove: vi.fn() }) as never,
      );
    }
  });
});

it("fades in for someone who asked for less motion, who sees no growing", async () => {
  vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
  vi.mocked(useReducedMotion).mockReturnValue(true);
  try {
    await draw(null);
    vi.mocked(withTiming).mockClear();
    await draw(sheet("Status"));
    expect(withTiming).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: motion.standard.duration }),
    );
    settle("sheet", 300);
    vi.mocked(withTiming).mockClear();
    expect(drawn("sheet").height).toBe(300);
    expect(withTiming).toHaveBeenCalledWith(
      300,
      expect.objectContaining({ duration: 0 }),
    );
  } finally {
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
    vi.mocked(useReducedMotion).mockReturnValue(false);
  }
});

it("can come up from nothing", async () => {
  const seen: number[] = [];
  function Fades() {
    seen.push(useFade(1, 0).get());
    return null;
  }
  await draw(<Fades />);
  await draw(<Fades />);
  expect(seen[0]).toBe(0);
  expect(seen.at(-1)).toBe(1);
});
