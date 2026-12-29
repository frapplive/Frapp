import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A list opened again is scrolled where it was left (#8669), as web's is
 * (`apps/web/frapp/ui/use-kept-scroll.spec.tsx`). The scroll view here is a
 * stand-in: a test says what its size and place are, and reads where the
 * screen puts it.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

const INSETS = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => INSETS,
}));

import type { ReactElement } from "react";
import { Text, type ViewStyle } from "react-native";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { color, size, space } from "@repo/theme/phone";
import { BarPlaceContext } from "@repo/ui/phone/bar-host";
import { Header } from "./header";
import { Screen, useScrollToView } from "./screen";
import { onStir } from "./touch-timing";
import { flatStyle } from "@/test/flat-style";

const VIEWPORT = 600;

let tree: ReactTestRenderer | undefined;
const scrollTo = vi.fn();
let onScroll: ((scroll: ScreenScroll) => void) | undefined;

function page(keep?: string, fresh?: boolean) {
  return (
    <Screen keep={keep} fresh={fresh} onScroll={onScroll}>
      {null}
    </Screen>
  );
}

function open(keep?: string, fresh?: boolean) {
  act(() => {
    tree = create(page(keep, fresh), {
      createNodeMock: (element) =>
        (element.type as unknown) === "ScrollView" ? { scrollTo } : null,
    });
  });
}

function leave() {
  act(() => tree?.unmount());
  tree = undefined;
  scrollTo.mockClear();
}

const list = () => tree!.root.findByType("ScrollView" as never).props;

/** The rows are laid out, `content` tall in all. */
function rows(content: number) {
  act(() => {
    list().onLayout({ nativeEvent: { layout: { height: VIEWPORT } } });
    list().onContentSizeChange(390, content);
  });
}

/** The scroll view says where it is. */
function at(y: number, content: number) {
  act(() =>
    list().onScroll({
      nativeEvent: {
        contentOffset: { y },
        layoutMeasurement: { height: VIEWPORT },
        contentSize: { height: content },
      },
    }),
  );
}

function drag(y: number, content: number) {
  act(() => list().onScrollBeginDrag());
  at(y, content);
}

const putAt = () =>
  (
    scrollTo.mock.lastCall as [{ y: number; animated: boolean }] | undefined
  )?.[0];

beforeEach(() => {
  dropAllKeptDrafts();
  scrollTo.mockClear();
  onScroll = undefined;
});
afterEach(() => {
  if (tree) leave();
});

describe("Screen keep", () => {
  it("opens a list where it was left, with no animation", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);
    leave();

    open("directory:actives");
    rows(3000);
    expect(putAt()).toEqual({ y: 900, animated: false });
  });

  it("opens a list at its top for a link to what is there", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);
    leave();

    open("directory:actives", true);
    rows(400);
    rows(3000);
    expect(putAt()?.y).toBe(0);
  });

  it("leaves a list opened for the first time at its top", () => {
    open("directory:actives");
    rows(3000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("holds the place while the rows load, then stops holding it", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);
    leave();

    open("directory:actives");
    // The skeleton is no taller than the screen.
    rows(400);
    expect(putAt()?.y).toBe(0);
    at(0, 400);
    rows(1200);
    expect(putAt()?.y).toBe(600);
    at(600, 1200);
    rows(3000);
    expect(putAt()?.y).toBe(900);
    at(900, 3000);

    // There now: rows that arrive later move nothing.
    scrollTo.mockClear();
    rows(4000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("lets go when the member drags before the rows are in", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);
    leave();

    open("directory:actives");
    rows(1200);
    drag(200, 1200);
    scrollTo.mockClear();
    rows(3000);
    expect(scrollTo).not.toHaveBeenCalled();
    leave();

    open("directory:actives");
    rows(3000);
    expect(putAt()?.y).toBe(200);
  });

  it("lets go when something else scrolls the list, a tap on the status bar", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);
    leave();

    open("directory:actives");
    rows(1200);
    at(600, 1200);
    at(0, 1200);
    scrollTo.mockClear();
    rows(3000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("opens another list on the same screen at its own place", () => {
    open("directory:actives");
    rows(3000);
    drag(900, 3000);

    act(() => tree!.update(page("directory:alumni")));
    expect(putAt()?.y).toBe(0);
    rows(2000);
    at(0, 2000);
    drag(300, 2000);

    act(() => tree!.update(page("directory:actives")));
    // The rows are swapped for a moment's skeleton before they are back.
    rows(400);
    rows(3000);
    expect(putAt()?.y).toBe(900);
  });

  it("keeps a list pulled past its top at its top", () => {
    open("directory:actives");
    rows(3000);
    drag(-80, 3000);
    leave();

    open("directory:actives");
    rows(3000);
    expect(putAt()?.y).toBe(0);
  });

  it("keeps nothing without a name", () => {
    onScroll = vi.fn();
    open();
    rows(3000);
    at(900, 3000);
    leave();
    open();
    rows(3000);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(onScroll).toHaveBeenLastCalledWith({
      y: 0,
      viewport: VIEWPORT,
      content: 3000,
    });
  });
});

it("says the phone is in use as it scrolls, and not as its rows arrive", () => {
  const heard = vi.fn();
  const stop = onStir(heard);
  open();
  rows(3000);
  expect(heard).not.toHaveBeenCalled();
  at(900, 3000);
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
});

describe("a row a link named", () => {
  /** Measures as the phone does: the list, its content, the row's place in it. */
  const reach = (rowTop: number, content: number) => {
    let toRow: ((node: never) => void) | undefined;
    const Row = () => {
      toRow = useScrollToView();
      return null;
    };
    const sized = (height: number) => ({
      measure: (told: (...size: number[]) => void) => told(0, 0, 390, height),
    });
    act(() => {
      tree = create(
        <Screen>
          <Row />
        </Screen>,
        {
          createNodeMock: (element) =>
            (element.type as unknown) === "ScrollView"
              ? { scrollTo, getNativeScrollRef: () => sized(VIEWPORT) }
              : null,
        },
      );
    });
    list().innerViewRef.current = sized(content);
    toRow!({
      measureLayout: (_in: unknown, told: (x: number, y: number) => void) =>
        told(0, rowTop),
    } as never);
    return putAt();
  };

  it("comes a little under the top of the screen", () => {
    expect(reach(1000, 3000)).toEqual({ y: 1000 - space[16], animated: true });
  });

  it("stops at the list's end, where an iPhone would go on past it", () => {
    expect(reach(1000, 1100)?.y).toBe(1100 - VIEWPORT);
    leave();
    expect(reach(100, 400)?.y).toBe(0);
  });
});

describe("Screen's foot", () => {
  /** The room under the content: the bar's own place, and a gap over it. */
  const under = (bar: number) => size.floatingBarFoot + bar + space[4];
  const foot = (place: string | null = null) => {
    act(() => {
      tree = create(
        <BarPlaceContext value={place}>
          <Screen>{null}</Screen>
        </BarPlaceContext>,
      );
    });
    return flatStyle(list().contentContainerStyle as ViewStyle) as ViewStyle;
  };

  it("is as tall as its content, over the room the bar takes", () => {
    const { flexGrow, paddingBottom } = foot();
    expect(flexGrow).toBeUndefined();
    expect(paddingBottom).toBe(under(size.barRow));
  });

  it("leaves room for the bar's places too on a tab's own screen", () => {
    expect(foot("calendar").paddingBottom).toBe(
      under(size.barRow + size.barPlaces),
    );
  });

  it("is an opened page's on a tab's own screen that has a way back", () => {
    act(() => {
      tree = create(
        <BarPlaceContext value="profile">
          <Screen bar={{ onBack: vi.fn() }}>{null}</Screen>
        </BarPlaceContext>,
      );
    });
    const { paddingBottom } = flatStyle(
      list().contentContainerStyle as ViewStyle[],
    ) as ViewStyle;
    expect(paddingBottom).toBe(under(size.barRow));
  });
});

describe("what a page is answered with (#7674)", () => {
  const answers = <Text>Yes</Text>;
  const draw = (screen: ReactElement) =>
    act(() => {
      tree = create(screen);
    });
  const under = () =>
    (flatStyle(list().contentContainerStyle as ViewStyle) as ViewStyle)
      .paddingBottom;
  /** The room the bar takes from under it. */
  const room = () => {
    const foot = tree!.root.findByType("Text" as never).parent!;
    return (flatStyle(foot.props.style) as ViewStyle).paddingBottom;
  };

  it("stays in sight under the page, over the bar", () => {
    draw(<Screen foot={answers}>{null}</Screen>);
    expect(
      tree!.root
        .findByType("ScrollView" as never)
        .findAllByType("Text" as never),
    ).toHaveLength(0);
    expect(under()).toBe(space[4]);
    expect(room()).toBe(size.floatingBarFoot + size.barRow + space[4]);
  });

  it("goes down to the screen's foot on a page with no bar", () => {
    draw(
      <Screen bar={null} foot={answers}>
        {null}
      </Screen>,
    );
    expect(room()).toBe(size.floatingBarFoot);
  });
});

describe("a screen with no header", () => {
  afterEach(() => {
    INSETS.top = 0;
  });

  it("still starts its content under the clock", () => {
    INSETS.top = 59;
    act(() => {
      tree = create(<Screen>{null}</Screen>);
    });
    expect(
      flatStyle(list().contentContainerStyle as ViewStyle[]),
    ).toMatchObject({ paddingTop: INSETS.top });
  });
});

describe("a page's name (#9141)", () => {
  it("is the first thing in the page, so it scrolls away with it", () => {
    act(() => {
      tree = create(
        <Screen header={<Header title="Calendar" />}>{null}</Screen>,
      );
    });
    const scrolled = tree!.root.findByType("ScrollView" as never);
    expect(scrolled.findAllByType(Header)).toHaveLength(1);
  });

  it("goes away under the clock: the ground is behind it once the page is read, and not before", () => {
    INSETS.top = 59;
    act(() => {
      tree = create(
        <Screen header={<Header title="Calendar" />}>{null}</Screen>,
      );
    });
    const shade = () => tree!.root.findByProps({ testID: "top-shade" });
    const shown = () => (shade().props.style as ViewStyle[]).at(-1)!.opacity;
    expect(shown()).toBe(0);
    at(200, 3000);
    expect(shown()).toBe(1);
    // As tall as the clock's own room and Back's line, over the page and not
    // in it.
    const [ground] = shade().findAllByType("View" as never);
    expect(flatStyle(ground!.props.style)).toMatchObject({
      height: INSETS.top + space[1] + size.touch,
      backgroundColor: color.ground,
    });
    expect(
      tree!.root
        .findByType("ScrollView" as never)
        .findAllByProps({ testID: "top-shade" }),
    ).toHaveLength(0);
    // The name is there again, small, wherever the shade has taken it: a page
    // that scrolls only a little stops there.
    const small = () => {
      const [words] = shade().findAllByType("Text" as never);
      return (words!.parent!.props.style as ViewStyle[]).at(-1)!.opacity;
    };
    for (const y of [0, 12, 24, 40]) {
      at(y, 900);
      expect(small()).toBe(shown());
    }
    at(0, 3000);
    expect(shown()).toBe(0);
    INSETS.top = 0;
  });
});
