import { flatStyle } from "@/test/flat-style";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackHandler, Text } from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/observability/identified-posthog", async (original) => ({
  ...(await original<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));

import { captureUiEvent } from "@repo/observability/identified-posthog";
import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { size } from "@repo/theme/phone";
import { Button } from "@/frapp/ui/button";
import { FrappUi } from "@/frapp/ui/provider";
import { Group, Row } from "@/frapp/ui/row";
import { Sheet, SheetList } from "@/frapp/ui/sheet";

/** The buttons and links in the row at a sheet's foot, by what they say. */
const footOf = (tree: ReactTestRenderer) => {
  const foot = tree.root.findByProps({ testID: "sheet-foot" });
  return foot
    .findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "button",
    )
    .map((node) => node.props.accessibilityLabel as string);
};
/** Presses one of them. */
const pressFoot = (tree: ReactTestRenderer, label: string) =>
  act(() =>
    tree.root
      .findByProps({ testID: "sheet-foot" })
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === label,
      )[0]!
      .props.onPress(),
  );

/**
 * The phone's sheet (#6446, #9165): the bar grown open over the screen, drawn
 * in the provider's layer, closed by a tap outside or Android's back.
 */
describe("Sheet", () => {
  let tree: ReactTestRenderer | undefined;
  const back = vi.mocked(BackHandler.addEventListener);
  beforeEach(() => back.mockClear());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (open: boolean, onClose = vi.fn()) => {
    const ui = (
      <FrappUi>
        <Text>The screen</Text>
        <Sheet open={open} onClose={onClose} label="New">
          <Button variant="quiet" label="New event" onPress={vi.fn()} />
        </Sheet>
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
    return onClose;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );

  it("draws nothing while closed, and holds no back button", async () => {
    await draw(false);
    expect(labelled("New")).toHaveLength(0);
    expect(back).not.toHaveBeenCalled();
  });

  it("opens over the screen, in the provider's layer, and says what it is", async () => {
    await draw(true);
    const [sheet] = labelled("New");
    expect(sheet?.props.accessibilityViewIsModal).toBe(true);
    expect(labelled("New event")).toHaveLength(1);
    // In the host's layer, over the screen, not in place under the screen
    // that opened it (where a scroll view or a row would clip it).
    const layer = tree!.root.findByProps({ testID: "layer" });
    expect(
      layer.findAll((node) => node.props.accessibilityLabel === "New"),
    ).not.toHaveLength(0);
    const screen = tree!.root.findByProps({ testID: "layer-host-screen" });
    expect(
      screen.findAll((node) => node.props.accessibilityLabel === "New"),
    ).toHaveLength(0);
    expect(
      screen.findAll((node) => node.props.children === "The screen"),
    ).not.toHaveLength(0);
  });

  it("hides the screen under it from a screen reader, and gives it back on close", async () => {
    await draw(true);
    const screen = () =>
      tree!.root.findByProps({ testID: "layer-host-screen" });
    expect(screen().props.accessibilityElementsHidden).toBe(true);
    expect(screen().props.importantForAccessibility).toBe(
      "no-hide-descendants",
    );
    await draw(false);
    expect(screen().props.accessibilityElementsHidden).toBe(false);
    expect(screen().props.importantForAccessibility).toBe("auto");
  });

  it("keeps its one back subscription when its owner re-renders, so the layer opened last still answers first", async () => {
    await draw(true, vi.fn());
    const latest = await draw(true, vi.fn());
    const subscriptions = back.mock.calls.filter(
      ([name]) => name === "hardwareBackPress",
    );
    expect(subscriptions).toHaveLength(1);
    // The one handler calls the newest onClose.
    (subscriptions[0]![1] as () => boolean)();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it("closes by a tap outside it", async () => {
    const onClose = await draw(true);
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes by Android's back button, which goes no further", async () => {
    const onClose = await draw(true);
    const handler = back.mock.calls.find(
      ([name]) => name === "hardwareBackPress",
    )?.[1] as (() => boolean) | undefined;
    expect(handler?.()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves the layer when it closes", async () => {
    await draw(true);
    await draw(false);
    expect(labelled("New")).toHaveLength(0);
    expect(labelled("New event")).toHaveLength(0);
  });
});

/**
 * A titled sheet's body scrolls when it outgrows the sheet (a long role
 * list stood cut off), and one holding a short form asks before a close
 * throws the typing away, with no Done to lose it by.
 */
describe("Sheet's body and its form", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (props: {
    scrolls?: boolean;
    changed?: boolean;
    onClose?: () => void;
  }) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Sheet
            open
            title="Edit"
            onClose={props.onClose ?? vi.fn()}
            scrolls={props.scrolls}
            changed={props.changed}
          >
            <Text>Body</Text>
          </Sheet>
        </FrappUi>,
      );
    });
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );

  it("scrolls its body unless the body scrolls itself", async () => {
    const scroller = () =>
      tree!.root.findAll(
        (node) =>
          node.props.testID === "sheet-body" &&
          (node.type as unknown) === "ScrollView",
      );
    await draw({});
    expect(scroller()).not.toHaveLength(0);
    act(() => tree!.unmount());
    await draw({ scrolls: false });
    expect(scroller()).toHaveLength(0);
  });

  it("asks before a tap outside throws away a changed form, and has no Done", async () => {
    const onClose = vi.fn();
    await draw({ changed: true, onClose });
    expect(
      tree!.root.findAll((node) => node.props.label === "Done"),
    ).toHaveLength(0);
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    const discard = tree!.root.findAll(
      (node) =>
        node.props.label === UNSAVED_CHANGES_WORDS.discard &&
        typeof node.props.onPress === "function",
    )[0];
    act(() => discard!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes an unchanged form at once", async () => {
    const onClose = vi.fn();
    await draw({ changed: false, onClose });
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/**
 * The parts every sheet shares (#8192): one dim under the top layer, the
 * body at the sheet's one edge, and a form's commit at the foot.
 */
describe("Sheet's slots", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (ui: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{ui}</FrappUi>);
    });
  };
  const dims = () => tree!.root.findAllByProps({ testID: "layer-dim" });
  const margin = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.accessibilityRole === "list",
      )
      .map((node) => flatStyle(node.props.style).marginHorizontal);

  it("darkens the screen once under two sheets, and a tap on it closes the top one", async () => {
    const lower = vi.fn();
    const upper = vi.fn();
    await draw(
      <>
        <Sheet open onClose={lower} label="Lower">
          <Text>Lower</Text>
        </Sheet>
        <Sheet open onClose={upper} label="Upper">
          <Text>Upper</Text>
        </Sheet>
      </>,
    );
    expect(dims()).toHaveLength(1);
    act(() =>
      dims()[0]!
        .findByProps({ accessibilityLabel: CONTROL_WORDS.close })
        .props.onPress(),
    );
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });

  it("blurs the screen under its dim on an iPhone, but not under a short sheet, which keeps what was pressed readable", async () => {
    const blurs = () =>
      tree!.root.findAll((node) => node.props.testID === "layer-dim-blur");
    await draw(
      <Sheet open onClose={vi.fn()} title="Sort by">
        <Text>Newest</Text>
      </Sheet>,
    );
    expect(blurs()).toHaveLength(1);
    act(() => tree!.unmount());
    await draw(
      <Sheet open onClose={vi.fn()} label="Message" height="short">
        <Text>Reply</Text>
      </Sheet>,
    );
    expect(dims()).toHaveLength(1);
    expect(blurs()).toHaveLength(0);
  });

  it("holds a form's commit at its foot, with no Done", async () => {
    const send = vi.fn();
    await draw(
      <Sheet
        open
        onClose={vi.fn()}
        title="Log hours"
        changed={false}
        commit={{ label: "Send for approval", onPress: send }}
      >
        <Text>Body</Text>
      </Sheet>,
    );
    const foot = tree!.root.findByProps({ testID: "sheet-foot" });
    const main = foot.findAll(
      (node) => node.props.label === "Send for approval",
    )[0]!;
    expect(main.props.variant).toBe("main");
    act(() => main.props.onPress());
    expect(send).toHaveBeenCalledTimes(1);
    // Outside the scroll, so it never scrolls away.
    expect(
      tree!.root
        .findByProps({ testID: "sheet-body" })
        .findAllByProps({ testID: "sheet-foot" }),
    ).toHaveLength(0);
    expect(
      tree!.root.findAll((node) => node.props.label === "Done"),
    ).toHaveLength(0);
  });

  it("closes a sheet that isn't a form by the X where the bar's button was", async () => {
    const onClose = vi.fn();
    await draw(
      <Sheet open onClose={onClose} title="Sort by">
        <Text>Body</Text>
      </Sheet>,
    );
    expect(footOf(tree!)).toEqual([CONTROL_WORDS.close]);
    pressFoot(tree!, CONTROL_WORDS.close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("goes back a step by its arrow and by Android's back, and still closes by its X (#8555)", async () => {
    const onClose = vi.fn();
    const onStepBack = vi.fn();
    const back = vi.mocked(BackHandler.addEventListener);
    back.mockClear();
    await draw(
      <Sheet open onClose={onClose} title="Who can see" onStepBack={onStepBack}>
        <Text>Body</Text>
      </Sheet>,
    );
    const button = (symbol: string) =>
      tree!.root.findAll((node) => node.props.symbol === symbol)[0]!;
    act(() => button("back").props.onPress());
    const handler = back.mock.calls.find(
      ([name]) => name === "hardwareBackPress",
    )?.[1] as (() => boolean) | undefined;
    act(() => void handler?.());
    expect(onStepBack).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    act(() => button("close").props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("puts what is in it at its one edge, where a group adds no inset of its own", async () => {
    await draw(
      <Sheet open onClose={vi.fn()} title="Roles">
        <Group>
          <Row title="Treasurer" />
        </Group>
      </Sheet>,
    );
    expect(margin()).toEqual([0]);
    act(() => tree!.unmount());
    await draw(
      <Sheet open onClose={vi.fn()} title="Roles" edge="flush">
        <Group>
          <Row title="Treasurer" />
        </Group>
      </Sheet>,
    );
    expect(margin()).toEqual([size.screenInset]);
  });

  it("lets a drag anywhere on its head pull it, title and all, and a far one close it", async () => {
    const onClose = vi.fn();
    await draw(
      <Sheet open onClose={onClose} title="Sort by">
        <Text>Body</Text>
      </Sheet>,
    );
    const detector = tree!.root.find(
      (node) => (node.type as unknown) === "GestureDetector",
    );
    // The detector holds the whole head, so the title is what is pulled.
    const head = detector.findByProps({ testID: "sheet-head" });
    expect(
      head.findAll((node) => node.props.accessibilityRole === "header"),
    ).not.toHaveLength(0);
    const pan = detector.props.gesture as {
      handlers: Record<string, (event: object) => void>;
    };
    // A short drag springs back.
    act(() => pan.handlers.onEnd!({ translationY: 10, velocityY: 0 }));
    expect(onClose).not.toHaveBeenCalled();
    act(() => pan.handlers.onEnd!({ translationY: 200, velocityY: 0 }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before a far drag throws away a changed form", async () => {
    const onClose = vi.fn();
    await draw(
      <Sheet open onClose={onClose} title="Edit" changed>
        <Text>Body</Text>
      </Sheet>,
    );
    const pan = tree!.root.find(
      (node) => (node.type as unknown) === "GestureDetector",
    ).props.gesture as { handlers: Record<string, (event: object) => void> };
    act(() => pan.handlers.onEnd!({ translationY: 200, velocityY: 0 }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      tree!.root.findAll(
        (node) => node.props.label === UNSAVED_CHANGES_WORDS.discard,
      ),
    ).not.toHaveLength(0);
  });
});

/**
 * The list of a sheet whose body scrolls itself: a vote's names, and who gave
 * an answer (#7674).
 */
describe("a sheet's own list", () => {
  let tree: ReactTestRenderer | undefined;
  const scrollTo = vi.fn();
  beforeEach(() => scrollTo.mockClear());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const ROW = 44;
  const draw = async (opensAt?: number) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Sheet open onClose={vi.fn()} title="Bid ready" scrolls={false}>
            <SheetList opensAt={opensAt}>
              {Array.from({ length: 24 }, (_, index) => (
                <Row key={index} title={`Sample ${index + 1}`} size="compact" />
              ))}
            </SheetList>
          </Sheet>
        </FrappUi>,
        { createNodeMock: () => ({ scrollTo }) },
      );
    });
  };
  const list = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "ScrollView" &&
        node.props.testID === "sheet-list",
    );
  /** The phone lays the list out: ten rows in view of 24. */
  const layOut = () => {
    const at = list().findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        typeof node.props.onLayout === "function",
    );
    act(() => {
      list().props.onLayout({ nativeEvent: { layout: { height: 10 * ROW } } });
      for (const node of at) {
        const index = Number(
          node.findByType(Row).props.title.replace("Sample ", ""),
        );
        node.props.onLayout({
          nativeEvent: { layout: { y: (index - 1) * ROW, height: ROW } },
        });
      }
      list().props.onContentSizeChange(0, 24 * ROW);
    });
  };

  it("opens with the row it is given in view, three rows down", async () => {
    await draw(11);
    layOut();
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 8 * ROW,
      animated: false,
    });
    // Laid out again (the phone turned), it stays where the finger left it.
    layOut();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("goes no further than its last row", async () => {
    await draw(23);
    layOut();
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 14 * ROW,
      animated: false,
    });
  });

  it.each([
    ["with nothing to open at", undefined],
    ["when the row is near the top", 2],
  ])("stays at its top %s", async (_when, opensAt) => {
    await draw(opensAt);
    layOut();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

/**
 * The way out of a sheet stands first in the bar's row, and a form's commit
 * last, under the thumb that opened it (#9165).
 */
describe("Sheet's way out", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (ui: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{ui}</FrappUi>);
    });
  };
  const modalView = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityViewIsModal === true,
    );
  const pressDiscard = () =>
    act(() =>
      tree!.root
        .findAll(
          (node) =>
            node.props.label === UNSAVED_CHANGES_WORDS.discard &&
            typeof node.props.onPress === "function",
        )[0]!
        .props.onPress(),
    );
  const form = (props: Partial<React.ComponentProps<typeof Sheet>>) => (
    <Sheet
      open
      onClose={vi.fn()}
      title="Invite to chapter"
      changed={false}
      commit={{ label: "Send", onPress: vi.fn() }}
      {...props}
    >
      <Text>Body</Text>
    </Sheet>
  );

  it("is inside the sheet, so a screen reader reaches it, and so is its escape", async () => {
    const onClose = vi.fn();
    await draw(
      <Sheet open onClose={onClose} label="New">
        <Text>Body</Text>
      </Sheet>,
    );
    expect(
      modalView().findAllByProps({ testID: "sheet-foot" }),
    ).not.toHaveLength(0);
    act(() => modalView().props.onAccessibilityEscape());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is Cancel on a form, before the commit, with no X", async () => {
    const onClose = vi.fn();
    await draw(form({ onClose }));
    expect(footOf(tree!)).toEqual([CONTROL_WORDS.cancel, "Send"]);
    pressFoot(tree!, CONTROL_WORDS.cancel);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is an answer of its own where the sheet words one", async () => {
    const later = vi.fn();
    await draw(
      form({
        changed: undefined,
        aside: { label: "Not now", onPress: later },
        commit: { label: "Continue", onPress: vi.fn() },
      }),
    );
    expect(footOf(tree!)).toEqual(["Not now", "Continue"]);
    pressFoot(tree!, "Not now");
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("stands beside a fact, where a filter says how many it leaves", async () => {
    await draw(
      <Sheet
        open
        onClose={vi.fn()}
        title="Filter"
        aside={{ label: "Clear", onPress: vi.fn() }}
        fact="12 people"
      >
        <Text>Body</Text>
      </Sheet>,
    );
    expect(footOf(tree!)).toEqual(["Clear", CONTROL_WORDS.close]);
    expect(
      tree!.root
        .findByProps({ testID: "sheet-foot" })
        .findAllByType(Text)
        .map((node) => node.props.children),
    ).toContain("12 people");
  });

  it("gives a long title a second line, since it often carries a name", async () => {
    await draw(form({ title: "Mute Jordan in #general" }));
    const title = modalView().find(
      (node) => node.type === Text && node.props.accessibilityRole === "header",
    );
    expect(title.props.numberOfLines).toBe(2);
  });

  it("is recorded as what it was: Cancel, or the X", async () => {
    const closedHow = () =>
      vi
        .mocked(captureUiEvent)
        .mock.calls.filter(([name]) => name === "sheet-closed")
        .map(([, props]) => (props as { how: string }).how);
    vi.mocked(captureUiEvent).mockClear();
    await draw(form({}));
    pressFoot(tree!, CONTROL_WORDS.cancel);
    act(() => tree!.unmount());
    expect(closedHow()).toEqual(["cancel"]);

    vi.mocked(captureUiEvent).mockClear();
    await draw(
      <Sheet open onClose={vi.fn()} title="Sort by">
        <Text>Body</Text>
      </Sheet>,
    );
    pressFoot(tree!, CONTROL_WORDS.close);
    act(() => tree!.unmount());
    expect(closedHow()).toEqual(["x"]);
  });

  it("can't be taken while the form is being sent, by Cancel, a drag or the escape (#8900)", async () => {
    const onClose = vi.fn();
    await draw(form({ onClose, changed: true, busy: true }));
    pressFoot(tree!, CONTROL_WORDS.cancel);
    act(() => modalView().props.onAccessibilityEscape());
    const pan = tree!.root.find(
      (node) => (node.type as unknown) === "GestureDetector",
    ).props.gesture as { handlers: Record<string, (event: object) => void> };
    act(() => pan.handlers.onEnd!({ translationY: 200, velocityY: 0 }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      tree!.root.findAll(
        (node) => node.props.label === UNSAVED_CHANGES_WORDS.discard,
      ),
    ).toHaveLength(0);
  });

  it("asks before Cancel or the escape throws a changed form away", async () => {
    for (const leave of [
      () => pressFoot(tree!, CONTROL_WORDS.cancel),
      () => act(() => modalView().props.onAccessibilityEscape()),
    ]) {
      const onClose = vi.fn();
      await draw(form({ onClose, changed: true }));
      leave();
      expect(onClose).not.toHaveBeenCalled();
      pressDiscard();
      expect(onClose).toHaveBeenCalledTimes(1);
      act(() => tree!.unmount());
    }
  });
});
