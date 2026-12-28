import { useRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Keyboard, type ScrollView, type View } from "react-native";
import { size, space, timing } from "@repo/theme/phone";

type Field = {
  measureLayout: (inside: unknown, onSuccess: () => void) => void;
  measureInWindow: (
    tell: (x: number, y: number, width: number, height: number) => void,
  ) => void;
};
const phone = vi.hoisted(() => ({ focused: null as unknown }));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    TextInput: Object.assign(() => null, {
      State: { currentlyFocusedInput: () => phone.focused },
    }),
  };
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { BarPlaceContext, OPENED } from "@repo/ui/phone/bar-host";
import { useClearOfBar } from "./clear-of-bar";
import { Screen } from "./screen";

/** Where the keyboard's top edge is on the phone. */
const KEYBOARD_TOP = 538;
/** The lowest a field may reach: over the bar, and a step over that. */
const ROOM = KEYBOARD_TOP - size.barRow - space[2] * 2;
/** Where what stands over the page's top ends. */
const ROOF = 80;
/** How far the page is already scrolled. */
const SCROLLED = 120;

describe("a field someone is typing in, over the bar", () => {
  let tree: ReactTestRenderer | undefined;
  let keeps: ReturnType<typeof useClearOfBar>;
  const content = {} as View;
  const scrollTo = vi.fn<(to: { y: number; animated: boolean }) => void>();
  const shows = new Set<() => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    shows.clear();
    vi.mocked(Keyboard.addListener).mockImplementation((name, listener) => {
      if (name === "keyboardDidShow") shows.add(listener as never);
      return { remove: () => shows.delete(listener as never) } as never;
    });
    vi.mocked(Keyboard.metrics).mockReturnValue({
      screenY: KEYBOARD_TOP,
    } as never);
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    phone.focused = null;
    vi.useRealTimers();
    vi.mocked(Keyboard.addListener).mockImplementation(
      () => ({ remove: vi.fn() }) as never,
    );
    vi.mocked(Keyboard.metrics).mockReturnValue(undefined);
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
  });

  /** Puts the cursor in a field standing at `y` on the screen. */
  const typeIn = (y: number, height = 48, inside = true) => {
    phone.focused = {
      measureLayout: (within, onSuccess) => {
        if (inside && within === content) onSuccess();
      },
      measureInWindow: (tell) => tell(16, y, 370, height),
    } satisfies Field;
  };
  function Page({ on }: { on: boolean }) {
    keeps = useClearOfBar(
      useRef({ scrollTo } as unknown as ScrollView),
      useRef<View>(content),
      useRef({ y: SCROLLED, viewport: 700, content: 2000 }),
      on,
      ROOF,
    );
    return null;
  }
  const page = (on = true) =>
    act(() => {
      tree = create(<Page on={on} />);
    });
  const keyboardShows = () => act(() => shows.forEach((show) => show()));

  it("is scrolled clear of the bar once the keyboard has come to rest", () => {
    page();
    typeIn(480);
    expect(scrollTo).not.toHaveBeenCalled();
    keyboardShows();
    expect(scrollTo.mock.calls).toEqual([
      [{ y: SCROLLED + (480 + 48 - ROOM), animated: true }],
    ]);
  });

  it("is left alone where it is already clear", () => {
    page();
    typeIn(ROOM - 48);
    keyboardShows();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("is looked at again when the cursor goes on to the next field", () => {
    page();
    typeIn(200);
    keyboardShows();
    typeIn(500);
    act(() => keeps!.moved());
    // The phone's own scroll to it comes to rest first.
    expect(scrollTo).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(timing.sheetSettle));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("waits for the keyboard when the first field is pressed", () => {
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
    page();
    typeIn(500);
    act(() => keeps!.moved());
    act(() => keeps!.grew(20));
    act(() => void vi.advanceTimersByTime(timing.sheetSettle));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("is someone else's when it is in a sheet or the bar itself", () => {
    page();
    typeIn(600, 48, false);
    keyboardShows();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  // A description grows with what is typed (`TextArea`), and the line pressed
  // may be its first.
  it("keeps the top of a field taller than the room in view", () => {
    page();
    typeIn(100, 600);
    keyboardShows();
    const moved = (scrollTo.mock.calls[0]?.[0].y ?? SCROLLED) - SCROLLED;
    expect(100 - moved).toBe(ROOF);
  });

  it("goes up a line with each line typed at its foot, so the line stays put", () => {
    page();
    typeIn(480);
    act(() => keeps!.grew(20));
    // Only as far as it grew, though more of it is under the bar.
    expect(scrollTo.mock.calls).toEqual([
      [{ y: SCROLLED + 20, animated: true }],
    ]);
    scrollTo.mockClear();
    typeIn(200);
    act(() => keeps!.grew(20));
    act(() => keeps!.grew(-20));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("is not watched on a tab, whose bar the keyboard covers", () => {
    page(false);
    expect(keeps).toBeUndefined();
    typeIn(500);
    keyboardShows();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("goes up as the page it is on grows with it", () => {
    act(() => {
      tree = create(
        <BarPlaceContext value={OPENED}>
          <Screen>{null}</Screen>
        </BarPlaceContext>,
        {
          createNodeMock: ({ type }) =>
            (type as unknown) === "ScrollView" ? { scrollTo } : null,
        },
      );
    });
    const list = tree!.root.findByType("ScrollView" as never).props;
    list.innerViewRef.current = content;
    act(() => list.onContentSizeChange(390, 800));
    scrollTo.mockClear();
    typeIn(480);
    act(() => list.onContentSizeChange(390, 820));
    expect(scrollTo.mock.calls).toEqual([[{ y: 20, animated: true }]]);
  });

  it("is watched on every opened page, and on no tab's own", () => {
    const scroller = (place: string | typeof OPENED) => {
      act(() => {
        tree = create(
          <BarPlaceContext value={place}>
            <Screen>{null}</Screen>
          </BarPlaceContext>,
        );
      });
      const { onFocus: heard } = tree!.root.findByType(
        "ScrollView" as never,
      ).props;
      act(() => tree!.unmount());
      tree = undefined;
      return heard;
    };
    expect(scroller(OPENED)).toBeTypeOf("function");
    expect(scroller("calendar")).toBeUndefined();
  });
});
