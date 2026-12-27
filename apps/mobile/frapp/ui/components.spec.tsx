import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessibilityInfo,
  FlatList,
  Keyboard,
  Platform,
  Switch as NativeSwitch,
  Text,
} from "react-native";
import * as Haptics from "expo-haptics";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { usePathname } from "expo-router";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// The picker's list draws its rows here, as a phone does.
const phone = vi.hoisted(() => ({ width: 402, fontScale: 1 }));
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    useWindowDimensions: () => ({
      ...reactNativeStub.useWindowDimensions(),
      ...phone,
    }),
  };
});

import {
  CONTROL_WORDS,
  ERROR_CARD_WORDS,
  nothingMatchesLine,
  STATUS_SYMBOLS,
  STATUS_WORDS,
  UNSAVED_CHANGES_WORDS,
} from "@repo/validation";
import { errorCopy } from "@repo/hooks/error-copy";
import { PHONE_PRESS_NAME_PROP } from "@repo/observability";
import {
  accent,
  color,
  faceTint,
  lift,
  opacity,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { AnswerPills } from "@/frapp/ui/answer-pills";
import { Button, IconButton } from "@/frapp/ui/button";
import { Chip } from "@/frapp/ui/chip";
import { Beside, besidePosition } from "@/frapp/ui/beside";
import { DateField, formatTimeLabel, TimeField } from "@/frapp/ui/date-field";
import { Dialog } from "@/frapp/ui/dialog";
import { Face } from "@/frapp/ui/face";
import { Field, SearchField, TextArea, TextField } from "@/frapp/ui/field";
import type { FilterRow } from "@repo/hooks/filter-rows";
import { FilterButton } from "@/frapp/ui/filter-button";
import { Glass } from "@/frapp/ui/glass";
import { Picture } from "@repo/ui/phone/drawing";
import { Header } from "@/frapp/ui/header";
import { HeaderMarks } from "@/frapp/ui/header-marks";
import { wordPosition } from "@/frapp/ui/hover-word";
import { LongPress, Menu, MoreMenu } from "@/frapp/ui/menu";
import {
  matchingOptions,
  MultiPicker,
  Picker,
  PICKER_SEARCH_PAST,
} from "@/frapp/ui/picker";
import { ProgressBar } from "@/frapp/ui/progress";
import { FrappUi } from "@/frapp/ui/provider";
import { PickerRow } from "@/frapp/ui/picker-row";
import { Group, RadioGroup, RadioPicture, RadioRow, Row } from "@/frapp/ui/row";
import { LinkButton, SectionHeader } from "@/frapp/ui/section-header";
import { screenText } from "@/test/screen-text";
import { Choice } from "@/frapp/ui/segments";
import { ViewSections, ViewWord } from "@/frapp/ui/view-word";
import { Sheet } from "@/frapp/ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "@/frapp/ui/states";
import { StatusSymbol } from "@/frapp/ui/status-symbol";
import { Switch } from "@/frapp/ui/switch";
import { dismissToast, errorToast, toast, Toaster } from "@/frapp/ui/toast";
import { DraftRestored } from "@/frapp/ui/unsaved-guard";
import { drawnSymbol, drawnSymbols } from "@/test/symbols";
import { flatStyle } from "@/test/flat-style";

/**
 * The rest of the phone's component list (#6446): the same names, states
 * and words as web's contract (#6445), in their phone forms.
 */
const drawnStyle = (node: { props: { style?: unknown } }, pressed = false) => {
  const style = node.props.style;
  return flatStyle(
    typeof style === "function"
      ? (style as (state: { pressed: boolean }) => unknown)({ pressed })
      : style,
  );
};

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    if (tree) tree.update(<FrappUi>{ui}</FrappUi>);
    else tree = create(<FrappUi>{ui}</FrappUi>);
  });
  return tree!;
};
const pressable = (label: string) =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const pressables = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const texts = () =>
  tree!.root
    .findAllByType(Text)
    .map((node) => [node.props.children].flat().join(""));
const inkOf = (words: string) =>
  flatStyle(
    tree!.root
      .findAllByType(Text)
      .find((node) => [node.props.children].flat().join("") === words)!.props
      .style,
  ).color;

beforeEach(() => {
  vi.mocked(Haptics.impactAsync).mockClear();
  vi.mocked(Haptics.selectionAsync).mockClear();
  vi.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  vi.mocked(AccessibilityInfo.getRecommendedTimeoutMillis).mockClear();
  dismissToast();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
  Platform.OS = "ios";
  vi.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(false);
});

describe("a status symbol", () => {
  it("draws each status its own glyph, but late: that is waiting's yellow clock", async () => {
    await draw(
      <>
        {STATUS_SYMBOLS.map((status) => (
          <StatusSymbol key={status} status={status} />
        ))}
      </>,
    );
    const glyphs = STATUS_SYMBOLS.map((status) => {
      const symbol = drawnSymbol(pressable(STATUS_WORDS[status]));
      return [symbol.name, symbol.color];
    });
    expect(glyphs).toEqual([
      ["done", color.ok],
      ["waiting", color.warn],
      ["waiting", color.warn],
      ["excused", color.textFaint],
      ["absent", color.bad],
      ["possibleDuplicate", color.warn],
    ]);
    expect(new Set(glyphs.map(([name]) => name)).size).toBe(5);
  });

  it("is named by its word, and a tap shows the word and reads it out", async () => {
    vi.useFakeTimers();
    await draw(
      <StatusSymbol
        status="waiting"
        word="Waiting for approval"
        detail="Sent Sunday, November 22"
      />,
    );
    const named = "Waiting for approval. Sent Sunday, November 22";
    expect(texts()).not.toContain("Waiting for approval");
    act(() => pressable(named).props.onPress());
    expect(texts()).toEqual(
      expect.arrayContaining([
        "Waiting for approval",
        "Sent Sunday, November 22",
      ]),
    );
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      named,
    );
    // The word takes nothing over: the screen under it stays reachable.
    expect(
      tree!.root.findByProps({ testID: "layer-host-screen" }).props
        .accessibilityElementsHidden,
    ).toBe(false);
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(texts()).not.toContain("Waiting for approval");
  });

  it("puts its word over the control, or under it when there is no room above", () => {
    const frame = { width: 402, height: 874 };
    const inset = { top: 60, side: 14, gap: 8 };
    const bubble = { width: 160, height: 40 };
    expect(
      wordPosition(
        { x: 300, y: 400, width: 28, height: 28 },
        bubble,
        frame,
        inset,
      ),
    ).toEqual({
      left: 402 - 14 - 160,
      top: 400 - 8 - 40,
      below: false,
      // The control's centre, measured from the label's left edge.
      arrow: 314 - (402 - 14 - 160),
    });
    expect(
      wordPosition(
        { x: 20, y: 70, width: 28, height: 28 },
        bubble,
        frame,
        inset,
      ),
    ).toEqual({ left: 14, top: 70 + 28 + 8, below: true, arrow: 34 - 14 });
  });
});

describe("a face", () => {
  it("shows a person's initials on their own tint, the same letters as web", async () => {
    // The first two words, as both apps already drew a member: never the
    // first and the last.
    await draw(
      <>
        <Face name="Mary Ann Smith" />
        <Face name="Maya" />
      </>,
    );
    expect(texts()).toEqual(["MA", "M"]);
    await draw(<Face name="Elias Brandt" tint={faceTint[2]} />);
    expect(texts()).toEqual(["EB"]);
    expect(inkOf("EB")).toBe(faceTint[2].text);
    const face = tree!.root.findByProps({ accessibilityLabel: "Elias Brandt" });
    expect(flatStyle(face.props.style)).toMatchObject({
      backgroundColor: faceTint[2].fill,
    });
  });

  it("draws the bare shape for no name: never a made-up identity", async () => {
    await draw(<Face name={null} tint={faceTint[0]} />);
    expect(texts()).toEqual([]);
    expect(tree!.root.findAllByType("ExpoImage" as never)).toEqual([]);
  });

  it("shows the photo when there is one, and a thing's symbol on a neutral tile", async () => {
    await draw(
      <>
        <Face name="Maya Kim" src="https://example.test/maya.jpg" />
        <Face
          name="general"
          shape="thing"
          symbol="channel"
          tint={faceTint[1]}
        />
      </>,
    );
    expect(tree!.root.findByType("ExpoImage" as never).props.source).toEqual({
      uri: "https://example.test/maya.jpg",
    });
    const thing = tree!.root.findByProps({ accessibilityLabel: "general" });
    expect(flatStyle(thing.props.style).backgroundColor).toBe(color.fillActive);
    expect(drawnSymbol(thing).name).toBe("channel");
  });

  it("draws a person whose name isn't said as a symbol in their tint (#8869)", async () => {
    await draw(
      <Face name="Another chapter" symbol="person" tint={faceTint[1]} />,
    );
    const face = tree!.root.findByProps({
      accessibilityLabel: "Another chapter",
    });
    expect(flatStyle(face.props.style).backgroundColor).toBe(faceTint[1].fill);
    expect(drawnSymbol(face)).toMatchObject({
      name: "person",
      color: faceTint[1].text,
    });
  });

  it("away fades the fill, never the letters, and says the word (#6680)", async () => {
    await draw(<Face name="Elias Brandt" tint={faceTint[2]} away="Idle" />);
    const face = tree!.root.findByProps({
      accessibilityLabel: "Elias Brandt, Idle",
    });
    expect(flatStyle(face.props.style).opacity).toBeUndefined();
    expect(flatStyle(face.props.style).backgroundColor).toBeUndefined();
    const fill = tree!.root.findByProps({ testID: "face-fill" });
    expect(flatStyle(fill.props.style)).toMatchObject({
      backgroundColor: faceTint[2].fill,
      opacity: opacity.away,
    });
    expect(inkOf("EB")).toBe(faceTint[2].text);
    // Drawn first, so the letters sit on top of the fade.
    const children = face.findByType("View" as never).props
      .children as unknown[];
    const drawn = children.flat().filter(Boolean) as {
      props: { testID?: string };
    }[];
    expect(drawn[0]?.props.testID).toBe("face-fill");
    expect(drawn.length).toBeGreaterThan(1);
  });

  it("is not away with no word", async () => {
    await draw(<Face name="Elias Brandt" tint={faceTint[2]} away={null} />);
    tree!.root.findByProps({ accessibilityLabel: "Elias Brandt" });
    expect(tree!.root.findAllByProps({ testID: "face-fill" })).toEqual([]);
  });
});

describe("a row", () => {
  it("opens its thing from anywhere on it, and a trailing control stays its own", async () => {
    const onOpen = vi.fn();
    await draw(
      <Group>
        <Row
          title="Maya Kim"
          meta="Recruitment Chair"
          trailing={<StatusSymbol status="done" word="Here" />}
          onOpen={onOpen}
        />
      </Group>,
    );
    act(() => pressable("Maya Kim, Recruitment Chair").props.onPress());
    expect(onOpen).toHaveBeenCalledTimes(1);
    act(() => pressable("Here").props.onPress());
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(texts()).toContain("Here");
  });

  it("draws no group with no rows in it, so an empty list leaves no line", async () => {
    await draw(<Group>{[]}</Group>);
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "list"),
    ).toHaveLength(0);
  });

  it("sits on the background in a bare group: no pane, no rules, its own rounded fill (#7834)", async () => {
    await draw(
      <Group look="bare">
        <Row title="general" onOpen={vi.fn()} />
        <Row title="house" onOpen={vi.fn()} />
      </Group>,
    );
    const [list] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "list",
    );
    const surface = flatStyle(list!.props.style);
    expect(surface.backgroundColor).toBeUndefined();
    expect(surface.borderWidth).toBeUndefined();
    expect(surface.marginHorizontal).toBe(size.screenInset);
    // Two rows and nothing ruled between them.
    expect(list!.children).toHaveLength(2);
    const row = pressable("general").parent!;
    expect(flatStyle(row.props.style).borderRadius).toBe(radius.control);
  });

  it("keeps a long name to one line", async () => {
    const name = "Bartholomew Featherstonehaugh-Montgomery the Third";
    await draw(
      <Row title={name} meta="Scholarship and Academic Standards Chair" />,
    );
    const lines = tree!.root.findAllByType(Text);
    expect(lines.map((line) => line.props.numberOfLines)).toEqual([1, 1]);
  });

  it("marks unread in bold white and read in grey", async () => {
    await draw(
      <>
        <Row title="general" emphasis="unread" />
        <Row title="house" emphasis="read" />
      </>,
    );
    expect(inkOf("general")).toBe(color.text);
    expect(inkOf("house")).toBe(color.textMuted);
  });

  it("a long press taps firmly and opens the thing's menu", async () => {
    const message = vi.fn();
    await draw(
      <Row
        title="Maya Kim"
        onOpen={vi.fn()}
        menu={[{ label: "Message", icon: "message", onSelect: message }]}
      />,
    );
    act(() =>
      pressable("Maya Kim").props.onLongPress({
        nativeEvent: { pageX: 100, pageY: 200 },
      }),
    );
    expect(vi.mocked(Haptics.impactAsync).mock.calls).toEqual([
      [Haptics.ImpactFeedbackStyle.Medium],
    ]);
    // A row's symbol is muted, as on web (R4Menus; #6681).
    expect(drawnSymbol(pressable("Message")).color).toBe(color.textMuted);
    act(() => pressable("Message").props.onPress());
    expect(message).toHaveBeenCalledTimes(1);
  });

  it("its menu draws destructive rows last under a line, and checks the chosen row small in the row's ink, as web does", async () => {
    await draw(
      <Row
        title="Maya Kim"
        onOpen={vi.fn()}
        menu={[
          { label: "Remove", icon: "delete", danger: true, onSelect: vi.fn() },
          {
            label: "Officer",
            icon: "people",
            checked: true,
            onSelect: vi.fn(),
          },
          { label: "Message", icon: "message", onSelect: vi.fn() },
        ]}
      />,
    );
    act(() =>
      pressable("Maya Kim").props.onLongPress({
        nativeEvent: { pageX: 100, pageY: 200 },
      }),
    );
    // One list, one order on both apps (#6446, #6681).
    const menu = tree!.root.find(
      (node) => node.props.accessibilityRole === "menu",
    );
    const drawn = menu
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" ||
          ((node.type as unknown) === "View" &&
            node.props.style !== undefined &&
            flatStyle(node.props.style).height !== undefined &&
            node.children.length === 0),
      )
      .map((node) =>
        (node.type as unknown) === "Pressable"
          ? node.props.accessibilityLabel
          : "line",
      );
    expect(drawn).toEqual(["Officer", "Message", "line", "Remove"]);
    const check = drawnSymbols(pressable("Officer")).find(
      (symbol) => symbol.name === "check",
    )!;
    expect(check.color).toBe(color.text);
    expect(check.size).toBe(size.iconSmall);
  });

  it("with `tapsMenu`, a tap opens its menu too, and is still heard", async () => {
    const heard = vi.fn();
    await draw(
      <Row
        title="How to Order Letters"
        meta="PDF"
        tapsMenu
        onOpen={heard}
        menu={[{ label: "Copy link", icon: "link", onSelect: vi.fn() }]}
      />,
    );
    act(() =>
      pressable("How to Order Letters, PDF").props.onPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    expect(heard).toHaveBeenCalledTimes(1);
    expect(pressable("Copy link").props.accessibilityRole).toBe("menuitem");
  });

  it('with `more`, shows its "...", which opens the same menu as a long press (#7900)', async () => {
    const copy = vi.fn();
    await draw(
      <Row
        title="How to Order Letters"
        meta="PDF"
        more
        menu={[{ label: "Copy link", icon: "link", onSelect: copy }]}
      />,
    );
    expect(
      tree!.root.findAllByProps({ accessibilityRole: "menu" }),
    ).toHaveLength(0);
    act(() =>
      pressable("More for How to Order Letters").props.onPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    expect(
      tree!.root.findAllByProps({ accessibilityRole: "menu" }),
    ).toHaveLength(1);
    act(() => pressable("Copy link").props.onPress());
    expect(copy).toHaveBeenCalledTimes(1);
  });

  it('draws no "..." without `more`, or with nothing in its menu', async () => {
    await draw(
      <Group>
        <Row
          title="general"
          menu={[{ label: "Copy link", icon: "link", onSelect: vi.fn() }]}
        />
        <Row title="house" more menu={[]} />
        <Row title="rush" more />
      </Group>,
    );
    expect(pressables("More for general")).toHaveLength(0);
    expect(pressables("More for house")).toHaveLength(0);
    expect(pressables("More for rush")).toHaveLength(0);
  });

  it("offers its menu to a screen reader by place, so two rows that read the same stay apart", async () => {
    const first = vi.fn();
    const second = vi.fn();
    await draw(
      <Row
        title="Maya Kim"
        menu={[
          { label: "Remove", icon: "delete", onSelect: first },
          { label: "Remove", icon: "delete", onSelect: second },
        ]}
      />,
    );
    const row = pressable("Maya Kim");
    expect(row.props.accessibilityActions).toEqual([
      { name: "0", label: "Remove" },
      { name: "1", label: "Remove" },
    ]);
    act(() =>
      row.props.onAccessibilityAction({ nativeEvent: { actionName: "1" } }),
    );
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("offers its spoken actions after its menu's, named apart from them (#7155)", async () => {
    const remove = vi.fn();
    const back = vi.fn();
    await draw(
      <Row
        title="general"
        onOpen={() => {}}
        menu={[{ label: "Remove", icon: "delete", onSelect: remove }]}
        spokenActions={[{ label: "Return to #rides", onSelect: back }]}
      />,
    );
    const row = pressable("general");
    expect(row.props.accessibilityActions).toEqual([
      { name: "0", label: "Remove" },
      { name: "spoken-0", label: "Return to #rides" },
    ]);
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "spoken-0" },
      }),
    );
    expect(back).toHaveBeenCalledTimes(1);
    act(() =>
      row.props.onAccessibilityAction({ nativeEvent: { actionName: "0" } }),
    );
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("keeps a row's open menu with its item when the list reorders", async () => {
    const people = ["Maya Kim", "Cole Hartman", "Jordan Ellis"];
    const list = (names: string[]) => (
      <Group>
        {names.map((name) => (
          <Row
            key={name}
            title={name}
            menu={[
              { label: `Message ${name}`, icon: "message", onSelect: vi.fn() },
            ]}
          />
        ))}
      </Group>
    );
    await draw(list(people));
    act(() =>
      pressable("Jordan Ellis").props.onLongPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    expect(pressables("Message Jordan Ellis")).toHaveLength(1);
    // Someone new sorts in above: the open menu is still Jordan's.
    await draw(list(["Ben Carver", ...people]));
    expect(pressables("Message Jordan Ellis")).toHaveLength(1);
    expect(pressables("Message Cole Hartman")).toHaveLength(0);
  });

  it("rules its rows apart, with no line before the first", async () => {
    await draw(
      <Group>
        <Row title="One" />
        <Row title="Two" />
        <Row title="Three" />
      </Group>,
    );
    const list = tree!.root.findByProps({ accessibilityRole: "list" });
    // Three rows and the two rules between them.
    expect(list.findAllByType(Row)).toHaveLength(3);
    expect(
      list.findAll(
        (node) =>
          typeof node.type === "string" &&
          flatStyle(node.props.style).backgroundColor === color.line,
      ),
    ).toHaveLength(2);
  });
});

describe("a section header", () => {
  it("folds from its title, and says whether it is open", async () => {
    const onFoldedChange = vi.fn();
    await draw(
      <SectionHeader
        title="Not here"
        count={11}
        folded={false}
        onFoldedChange={onFoldedChange}
        action={<LinkButton label="Add people" onPress={vi.fn()} />}
      />,
    );
    expect(texts()).toEqual(["Not here", "11", "Add people"]);
    expect(pressable("Not here").props.accessibilityState).toEqual({
      expanded: true,
    });
    act(() => pressable("Not here").props.onPress());
    expect(onFoldedChange).toHaveBeenCalledWith(true);
    // A link is the chapter's colour's job.
    expect(inkOf("Add people")).toBe(accent.text);
  });

  it("greys a link that has nothing to do right now, where it is", async () => {
    await draw(<LinkButton label="Mark all read" disabled onPress={vi.fn()} />);
    expect(pressable("Mark all read").props.disabled).toBe(true);
    expect(pressable("Mark all read").props.accessibilityState).toEqual({
      disabled: true,
    });
    expect(inkOf("Mark all read")).toBe(color.textOff);
  });

  it("greys a link whose requirement isn't met, and a press doesn't act", async () => {
    const onPress = vi.fn();
    await draw(
      <LinkButton label="Add email" unmet="5 emails added" onPress={onPress} />,
    );
    const link = pressable("Add email").props;
    expect(link.disabled).toBe(false);
    expect(link.accessibilityState).toEqual({ disabled: true });
    expect(link.accessibilityHint).toBe("5 emails added");
    expect(inkOf("Add email")).toBe(color.textOff);
    await act(async () => link.onPress());
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("a row with something under its words (#7674)", () => {
  it("reads its words as one, and leaves what is under them to itself", async () => {
    const onPress = vi.fn();
    await draw(
      <Group>
        <Row
          lead={<Face name="Owen Bradley" />}
          title="Owen Bradley"
          meta="Sophomore"
          trailing={<Text>4.5</Text>}
          under={<Button label="Yes" onPress={onPress} />}
        />
      </Group>,
    );
    const words = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessible === true &&
        node.props.accessibilityLabel === "Owen Bradley, Sophomore",
    );
    expect(words.findAllByType(Button)).toEqual([]);
    expect(texts()).toContain("4.5");
    act(() => pressable("Yes").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("the segment", () => {
  const views = [
    { value: "schedule", label: "Schedule" },
    { value: "month", label: "Month" },
    { value: "tasks", label: "Tasks", count: 3 },
  ] as const;

  const word = () => pressable("Calendar views, Schedule");

  it("says the view you are in as a word, and opens the rest beside it", async () => {
    const onChange = vi.fn();
    await draw(
      <ViewWord
        label="Calendar views"
        views={views}
        value="schedule"
        onChange={onChange}
      />,
    );
    // The word is ink, never the chapter's color: a view is not a selection.
    expect(texts()).toEqual(["Schedule"]);
    expect(inkOf("Schedule")).toBe(color.text);
    expect(word().props.accessibilityState).toEqual({ expanded: false });
    act(() => word().props.onPress());
    expect(word().props.accessibilityState).toEqual({ expanded: true });
    expect(texts()).toEqual(expect.arrayContaining(["Month", "Tasks", "3"]));
    act(() => pressable("Tasks. 3").props.onPress());
    expect(onChange).toHaveBeenCalledExactlyOnceWith("tasks");
    // Picked, so the list is gone.
    expect(texts()).toEqual(["Schedule"]);
  });

  it("picking the view you are on only closes the list", async () => {
    const onChange = vi.fn();
    await draw(
      <ViewWord
        label="Calendar views"
        views={views}
        value="month"
        onChange={onChange}
      />,
    );
    act(() => pressable("Calendar views, Month").props.onPress());
    act(() => pressable("Month").props.onPress());
    expect(onChange).not.toHaveBeenCalled();
    expect(texts()).toEqual(["Month"]);
  });

  it("holds the page's filters in the same list, and says how many are on", async () => {
    await draw(
      <ViewWord
        label="Calendar views"
        views={views}
        value="schedule"
        onChange={vi.fn()}
        filter={{ rows: [filterRow("role"), filterRow("status")] }}
      />,
    );
    const says = "Schedule · 2 filters";
    expect(texts()).toEqual([says]);
    // The one time the word takes the chapter's color.
    expect(inkOf(says)).toBe(accent.text);
    act(() => pressable("Calendar views, Schedule, 2 filters").props.onPress());
    act(() => pressable("Filter, 2 on").props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(["role", "status"]));
    expect(texts()).not.toContain("Month");
  });

  it("with one view it is the filter's own door", async () => {
    await draw(
      <ViewWord
        label="Directory lists"
        views={views.slice(0, 1)}
        value="schedule"
        filter={{
          rows: [filterRow("role", "any"), filterRow("status", "any")],
        }}
      />,
    );
    expect(texts()).toEqual([CONTROL_WORDS.filter]);
    act(() => pressable(CONTROL_WORDS.filter).props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(["role", "status"]));
  });

  it("draws nothing for a page with one view and no filter", async () => {
    await draw(
      <ViewWord
        label="Calendar views"
        views={views.slice(0, 1)}
        value="schedule"
        onChange={vi.fn()}
      />,
    );
    expect(texts()).toEqual([]);
  });

  it("a choice tints what holding an answer means, and starts with none held", async () => {
    const options = [
      { value: "here", label: "Here", tone: "ok" },
      { value: "late", label: "Late", tone: "warn" },
      { value: "excused", label: "Excused" },
    ] as const;
    await draw(
      <Choice
        label="Ben Carver"
        options={options}
        value={null}
        onChange={vi.fn()}
      />,
    );
    for (const option of options) {
      expect(pressable(option.label).props.accessibilityState).toMatchObject({
        checked: false,
      });
    }
    await draw(
      <Choice
        label="Ben Carver"
        options={options}
        value="late"
        onChange={vi.fn()}
      />,
    );
    expect(drawnStyle(pressable("Late")).backgroundColor).toBe(color.warnWash);
    expect(inkOf("Late")).toBe(color.warn);
  });

  it("a page's sections mount only the one that is shown, under its word", async () => {
    await draw(
      <ViewSections
        label="Maya Kim"
        value="points"
        onChange={vi.fn()}
        sections={[
          { value: "about", label: "About", content: <Text>Her major</Text> },
          { value: "points", label: "Points", content: <Text>47 points</Text> },
        ]}
      />,
    );
    expect(texts()).toEqual(["Points", "47 points"]);
  });
});

describe("a chip", () => {
  it("a chip that is on wears the chapter's colour", async () => {
    const onPress = vi.fn();
    await draw(<Chip label="Following" pressed onPress={onPress} />);
    // A chip that toggles is a control (#8315): the tint, with no edge.
    expect(drawnStyle(pressable("Following"))).toMatchObject({
      borderColor: color.clear,
      backgroundColor: accent.subtleBg,
    });
    expect(inkOf("Following")).toBe(accent.text);
    act(() => pressable("Following").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a picked chip takes its value away from its X, by name", async () => {
    const onRemove = vi.fn();
    await draw(
      <Chip
        label="Jordan Ellis"
        removeLabel="Remove Jordan Ellis"
        onRemove={onRemove}
      />,
    );
    act(() => pressable("Remove Jordan Ellis").props.onPress());
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe("a picker", () => {
  const sorts = [
    { value: "name", label: "Name" },
    { value: "class", label: "Pledge class" },
    { value: "points", label: "Most points" },
  ] as const;

  it("shows its value on the pill, and picking is the commit", async () => {
    const onChange = vi.fn();
    await draw(
      <Picker
        label="Sort by"
        value="class"
        onChange={onChange}
        options={sorts}
      />,
    );
    expect(texts()).toEqual(["Pledge class"]);
    act(() => pressable("Sort by, Pledge class").props.onPress());
    // Three choices open beside the pill, not in a sheet (Paul,
    // 2026-12-11): no title row, no Done.
    expect(tree!.root.findAllByType(Sheet).map((s) => s.props.open)).toEqual([
      false,
    ]);
    expect(texts()).toEqual(
      expect.arrayContaining(["Name", "Pledge class", "Most points"]),
    );
    expect(texts()).not.toContain("Done");
    expect(pressable("Pledge class").props.accessibilityState).toEqual({
      checked: true,
    });
    act(() => pressable("Most points").props.onPress());
    expect(onChange).toHaveBeenCalledWith("points");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(texts()).not.toContain("Name");
  });

  it("picking the value it already has changes nothing, and a tap outside closes", async () => {
    const onChange = vi.fn();
    await draw(
      <Picker
        label="Sort by"
        value="class"
        onChange={onChange}
        options={sorts}
      />,
    );
    act(() => pressable("Sort by, Pledge class").props.onPress());
    act(() => pressable("Pledge class").props.onPress());
    expect(onChange).not.toHaveBeenCalled();
    act(() => pressable("Sort by, Pledge class").props.onPress());
    act(() => pressable(CONTROL_WORDS.close).props.onPress());
    expect(texts()).not.toContain("Name");
  });

  it("past eight choices it opens a sheet, with its search line", async () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      value: `role-${index}`,
      label: `Role ${index}`,
    }));
    await draw(
      <Picker label="Role" value="role-0" onChange={vi.fn()} options={many} />,
    );
    act(() => pressable("Role, Role 0").props.onPress());
    expect(tree!.root.findByType(Sheet).props.open).toBe(true);
    expect(texts()).toEqual(expect.arrayContaining(["Role"]));
    expect(texts()).not.toContain("Done");
  });

  it("with nothing picked it is a dashed pill showing its placeholder", async () => {
    await draw(
      <Picker
        label="Role"
        placeholder="Add a role"
        value={null}
        onChange={vi.fn()}
        options={sorts}
      />,
    );
    const pill = pressable("Role, Add a role");
    expect(drawnStyle(pill).borderStyle).toBe("dashed");
    // It keeps its chevron, as the boards' `.chip.pk.mty` and web's do.
    expect(drawnSymbol(pill).name).toBe("expand");
  });

  it("checks the picked option small, in the text's colour, as web does", async () => {
    await draw(
      <Picker
        label="Sort by"
        value="class"
        onChange={vi.fn()}
        options={sorts}
      />,
    );
    act(() => pressable("Sort by, Pledge class").props.onPress());
    const check = drawnSymbols(pressable("Pledge class")).find(
      (symbol) => symbol.name === "check",
    )!;
    expect(check.color).toBe(color.text);
    expect(check.size).toBe(size.iconSmall);
  });

  it("gets a search line past eight options, and says so when nothing matches", async () => {
    const roles = Array.from(
      { length: PICKER_SEARCH_PAST + 1 },
      (_, index) => ({
        value: `role-${index}`,
        label: `Role ${index}`,
      }),
    );
    await draw(
      <Picker label="Role" value={null} onChange={vi.fn()} options={roles} />,
    );
    expect(drawnStyle(pressable("Role, ")).borderColor).toBe(color.fieldEdge);
    act(() => pressable("Role, ").props.onPress());
    // Its list scrolls under a light indicator on the dark sheet (#6721).
    const lists = tree!.root.findAllByType(FlatList);
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) {
      expect(list.props.indicatorStyle).toBe(scrollbar.indicatorOnPhone);
    }
    const search = tree!.root.findByProps({
      accessibilityLabel: CONTROL_WORDS.search,
    });
    act(() => search.props.onChangeText("Role 7"));
    expect(pressables("Role 7")).toHaveLength(1);
    expect(pressables("Role 2")).toHaveLength(0);
    act(() => search.props.onChangeText("treasurer"));
    expect(texts()).toContain(nothingMatchesLine("treasurer"));

    expect(matchingOptions(sorts, "  POINTS ")).toEqual([sorts[2]]);
    expect(matchingOptions(sorts.slice(0, 2), "")).toHaveLength(2);
  });

  it("matches the way every other picker does: by the start of each word, accents ignored", () => {
    const options = [
      { value: "vp", label: "Vice President" },
      { value: "jose", label: "José Ramírez", detail: "Recruitment Chair" },
    ] as const;
    expect(matchingOptions(options, "vi pre")).toEqual([options[0]]);
    expect(matchingOptions(options, "jose")).toEqual([options[1]]);
    expect(matchingOptions(options, "rec ch")).toEqual([options[1]]);
    // The middle of a word is not a match. Web's Picker pins the same cases
    // (apps/web/frapp/ui/picker.spec.tsx), so both apps leave the same rows.
    expect(matchingOptions(options, "ice")).toEqual([]);
    expect(matchingOptions(options, "resident")).toEqual([]);
  });
});

describe("a picker of several (#7674)", () => {
  const roles = [
    {
      value: "actives",
      label: "Actives",
      count: 47,
      spoken: "Actives, 47 people",
      held: "One role has to vote",
    },
    {
      value: "alumni",
      label: "Alumni",
      count: 12,
      spoken: "Alumni, 12 people",
    },
  ] as const;

  it("stays open, ticks each on its own press, and says why one is held", async () => {
    const onToggle = vi.fn();
    await draw(
      <MultiPicker
        label="Who votes"
        shown="Actives"
        options={roles}
        picked={(role) => role === "actives"}
        onToggle={onToggle}
      />,
    );
    act(() => pressable("Who votes, Actives").props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(["47", "12"]));
    const held = "Actives, 47 people. One role has to vote";
    expect(pressable(held).props.accessibilityRole).toBe("checkbox");
    expect(pressable(held).props.accessibilityState).toEqual({ checked: true });
    act(() => pressable(held).props.onPress());
    expect(onToggle).not.toHaveBeenCalled();
    expect(texts()).toContain("One role has to vote");
    act(() => pressable("Alumni, 12 people").props.onPress());
    expect(onToggle).toHaveBeenCalledWith("alumni");
    expect(texts()).not.toContain("One role has to vote");
    expect(pressables("Alumni, 12 people")).toHaveLength(1);
  });
});

describe("an answer in pills (#7674)", () => {
  const pills = (onPick = vi.fn(), size: "stage" | "reply" = "reply") => (
    <AnswerPills
      size={size}
      label="Your vote on Owen Bradley"
      track="Bid vote: answer"
      options={[
        { answer: "yes", label: "Yes", picked: true },
        { answer: "no", label: "No", picked: false },
      ]}
      onPick={onPick}
    />
  );

  it("fills the one picked, and picks another in one press", async () => {
    const onPick = vi.fn();
    await draw(pills(onPick));
    expect(drawnStyle(pressable("Yes")).backgroundColor).toBe(color.mainButton);
    expect(inkOf("Yes")).toBe(color.onMainButton);
    expect(pressable("Yes").props.accessibilityState).toEqual({
      checked: true,
    });
    act(() => pressable("Yes").props.onPress());
    expect(onPick).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    act(() => pressable("No").props.onPress());
    expect(onPick).toHaveBeenCalledWith("no");
    // An answer given is felt, once.
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("fills a screen's width with a vote's, and says which was picked with a check", async () => {
    const onPick = vi.fn();
    await draw(pills(onPick, "stage"));
    for (const label of ["Yes", "No"]) {
      expect(drawnStyle(pressable(label))).toMatchObject({
        flexGrow: 1,
        flexBasis: 0,
        minHeight: size.barRow,
      });
    }
    expect(drawnSymbols(pressable("Yes")).map(({ name }) => name)).toEqual([
      "check",
    ]);
    expect(drawnSymbols(pressable("No"))).toHaveLength(0);
    // Pressed again, it goes on with the answer given.
    act(() => pressable("Yes").props.onPress());
    expect(onPick).toHaveBeenCalledExactlyOnceWith("yes");
  });

  it("records every answer under one name", async () => {
    await draw(pills());
    expect(
      ["Yes", "No"].map(
        (label) =>
          tree!.root.find((node) => node.props.accessibilityLabel === label)
            .props[PHONE_PRESS_NAME_PROP],
      ),
    ).toEqual(["Bid vote: answer", "Bid vote: answer"]);
  });
});

describe("a bar", () => {
  const drawnFill = () =>
    flatStyle(
      tree!.root.find(
        (node) => typeof node.type === "string" && node.props.testID === "bar",
      ).props.style,
    );

  it("fills its share, and never past either end", async () => {
    for (const [share, width] of [
      [0.25, "25%"],
      [1.5, "100%"],
      [-1, "0%"],
    ] as const) {
      await draw(<ProgressBar testID="bar" share={share} />);
      expect(drawnFill().width).toBe(width);
    }
  });

  it("draws a second share after the first, and none for nothing (#9181)", async () => {
    const widths = async (share: number, then: number) => {
      await draw(
        <ProgressBar
          testID="bar"
          share={share}
          then={{ share: then, fill: color.warn }}
        />,
      );
      return tree!.root
        .findAll((node) => typeof node.type === "string")
        .map((node) => flatStyle(node.props.style ?? {}).width)
        .filter((width) => typeof width === "string" && width.endsWith("%"));
    };
    expect(await widths(0.5, 0.25)).toEqual(["50%", "25%"]);
    expect(await widths(0.5, 0)).toEqual(["50%"]);
  });
});

describe("a field", () => {
  it("names its control, and shows its error in the destructive tone", async () => {
    await draw(
      <Field label="Major" error="Add your major">
        <TextField value="" onChangeText={vi.fn()} />
      </Field>,
    );
    const input = tree!.root.findByType("TextInput" as never);
    expect(input.props.accessibilityLabel).toContain("Major");
    expect(input.props.accessibilityLabelledBy).toBeTruthy();
    // The softer edge, as on web; the red line under it carries the alarm.
    expect(flatStyle(input.props.style).borderColor).toBe(color.badEdge);
    expect(inkOf("Add your major")).toBe(color.bad);
    // The label is `meta`, as on web and the boards' `.pfl` (#6681).
    const label = tree!.root
      .findAllByType(Text)
      .find((node) => node.props.children === "Major")!;
    expect(flatStyle(label.props.style).fontSize).toBe(text("meta").fontSize);
  });

  it("announces an error once as it appears or changes, on both phone systems (#6682)", async () => {
    const field = (error?: string) => (
      <Field label="Major" error={error}>
        <TextField value="" onChangeText={vi.fn()} />
      </Field>
    );
    const announce = vi.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    );
    announce.mockClear();
    // Queued: the errors one submit shows don't cut each other off on iPhone.
    const queued = { queue: true };
    await draw(field());
    expect(announce).not.toHaveBeenCalled();
    await draw(field("Add your major"));
    expect(announce.mock.calls).toEqual([["Add your major", queued]]);
    // The same error drawn again is not said again.
    await draw(field("Add your major"));
    expect(announce).toHaveBeenCalledTimes(1);
    await draw(field("Use 40 letters or fewer"));
    expect(announce.mock.calls).toEqual([
      ["Add your major", queued],
      ["Use 40 letters or fewer", queued],
    ]);
    // Clearing says nothing; the error coming back is a new one.
    await draw(field());
    expect(announce).toHaveBeenCalledTimes(2);
    await draw(field("Add your major"));
    expect(announce).toHaveBeenCalledTimes(3);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    // Announced by hand, so Android's live region would say it twice.
    expect(
      tree!.root.findAll((node) => node.props.accessibilityLiveRegion != null),
    ).toHaveLength(0);
  });

  it("doesn't read out an error the screen opens with", async () => {
    const announce = vi.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    );
    announce.mockClear();
    await draw(
      <Field label="Major" error="Add your major">
        <TextField value="" onChangeText={vi.fn()} />
      </Field>,
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it("says its error with its name while one stands, so landing on it reads it", async () => {
    const field = (error?: string) => (
      <Field label="Major" error={error}>
        <TextField value="" onChangeText={vi.fn()} />
      </Field>
    );
    const input = () => tree!.root.findByType("TextInput" as never);
    await draw(field("Add your major"));
    expect(input().props.accessibilityLabel).toBe("Major, Add your major");
    await draw(field());
    expect(input().props.accessibilityLabel).toBe("Major");
    // A name the screen passes itself replaces the label's, and keeps the error.
    await draw(
      <Field label="Major" error="Add your major">
        <TextField
          value=""
          onChangeText={vi.fn()}
          accessibilityLabel="Your major"
        />
      </Field>,
    );
    expect(input().props.accessibilityLabel).toBe("Your major, Add your major");
    await draw(
      <Field label="Major">
        <TextField
          value=""
          onChangeText={vi.fn()}
          accessibilityLabel="Your major"
        />
      </Field>,
    );
    expect(input().props.accessibilityLabel).toBe("Your major");
  });

  it("a text area says its error with its name too", async () => {
    const input = () => tree!.root.findByType("TextInput" as never);
    await draw(
      <Field label="Bio" error="Keep it under 300 letters">
        <TextArea value="" onChangeText={vi.fn()} />
      </Field>,
    );
    expect(input().props.accessibilityLabel).toBe(
      "Bio, Keep it under 300 letters",
    );
    await draw(
      <Field label="Bio">
        <TextArea value="" onChangeText={vi.fn()} />
      </Field>,
    );
    expect(input().props.accessibilityLabel).toBe("Bio");
  });

  it("takes the chapter's colour on its edge while it is typed in", async () => {
    const onBlur = vi.fn();
    await draw(
      <Field label="Name">
        <TextField value="Maya" onChangeText={vi.fn()} onBlur={onBlur} />
      </Field>,
    );
    const input = () => tree!.root.findByType("TextInput" as never);
    // Filled with no edge at rest (#8315): focus draws the edge.
    expect(flatStyle(input().props.style).borderColor).toBe(color.clear);
    expect(flatStyle(input().props.style).backgroundColor).toBe(
      color.fillControl,
    );
    act(() => input().props.onFocus({}));
    expect(flatStyle(input().props.style).borderColor).toBe(accent.text);
    act(() => input().props.onBlur({}));
    expect(flatStyle(input().props.style).borderColor).toBe(color.clear);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("paints what the system draws in it: placeholder, caret, handles, a dark iPhone keyboard (#6721)", async () => {
    await draw(
      <TextField value="" onChangeText={vi.fn()} placeholder="Major" />,
    );
    const input = () => tree!.root.findByType("TextInput" as never);
    expect(input().props.keyboardAppearance).toBe("dark");
    expect(input().props.placeholderTextColor).toBe(color.textFaint);
    // iOS takes one tint for the caret and the handles.
    expect(input().props.selectionColor).toBe(accent.text);
    act(() => tree?.unmount());
    tree = undefined;
    Platform.OS = "android";
    await draw(
      <TextField value="" onChangeText={vi.fn()} placeholder="Major" />,
    );
    // Android paints the highlight as given, behind the words: the tint.
    expect(input().props.selectionColor).toBe(accent.subtleBg);
    expect(input().props.cursorColor).toBe(accent.text);
    expect(input().props.selectionHandleColor).toBe(accent.text);
  });

  it("search clears from its X, which is only there once it holds text", async () => {
    const onChange = vi.fn();
    await draw(
      <SearchField value="" onChange={onChange} placeholder="Find a name" />,
    );
    expect(pressables(CONTROL_WORDS.clearSearch)).toHaveLength(0);
    // The box the search input sits in.
    const box = () => {
      let node = tree!.root.findByType("TextInput" as never).parent;
      while (node && flatStyle(node.props.style).borderWidth === undefined) {
        node = node.parent;
      }
      return node!;
    };
    // Filled with no edge (#8315), holding text or not: the X says it holds some.
    expect(flatStyle(box().props.style).borderColor).toBe(color.clear);
    await draw(
      <SearchField value="mar" onChange={onChange} placeholder="Find a name" />,
    );
    expect(flatStyle(box().props.style).borderColor).toBe(color.clear);
    act(() => pressable(CONTROL_WORDS.clearSearch).props.onPress());
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("a date and a time", () => {
  const now = new Date(2026, 11, 2, 9, 0);

  it("reads the day and the time written out, the same words as web", async () => {
    await draw(
      <>
        <DateField
          label="Due"
          value="2026-12-12"
          onChange={vi.fn()}
          now={now}
        />
        <TimeField label="Starts" value="18:30" onChange={vi.fn()} />
      </>,
    );
    expect(texts()).toEqual(["Saturday, December 12", "6:30 PM"]);
    // The minutes are written on the hour too, and the words are the shared
    // ones: never the phone's locale, so a 24-hour phone reads the same.
    expect(formatTimeLabel("21:00")).toBe("9:00 PM");
    expect(formatTimeLabel("12:00")).toBe("12:00 PM");
    expect(formatTimeLabel("00:05")).toBe("12:05 AM");
    expect(formatTimeLabel("25:00")).toBe("");
    expect(formatTimeLabel(null)).toBe("");
  });

  it("on an iPhone the calendar opens beside the pill, never a sheet: a day tapped is the value, and a tap outside closes", async () => {
    const onChange = vi.fn();
    await draw(
      <DateField
        label="Due"
        placeholder="Add a date"
        value={null}
        onChange={onChange}
        now={now}
      />,
    );
    expect(tree!.root.findAllByType("DateTimePicker" as never)).toEqual([]);
    act(() => pressable("Due, Add a date").props.onPress());
    const picker = () => tree!.root.findByType("DateTimePicker" as never);
    expect(picker().props).toMatchObject({ mode: "date", display: "inline" });
    expect(tree!.root.findAllByType(Sheet)).toEqual([]);
    // Opening it writes nothing: only a day tapped does.
    expect(onChange).not.toHaveBeenCalled();
    act(() => picker().props.onValueChange({}, new Date(2026, 11, 24, 12)));
    expect(onChange).toHaveBeenCalledWith("2026-12-24");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    // The calendar reports a change when only its month is turned, too, so
    // a change never closes the bubble: a tap outside does.
    expect(tree!.root.findAllByType("DateTimePicker" as never)).toHaveLength(1);
    act(() => pressable(CONTROL_WORDS.close).props.onPress());
    expect(tree!.root.findAllByType("DateTimePicker" as never)).toEqual([]);
  });

  it("on an iPhone the time's wheels open beside the pill, never a sheet", async () => {
    const onChange = vi.fn();
    await draw(<TimeField label="Ends" value="17:00" onChange={onChange} />);
    act(() => pressable("Ends, 5:00 PM").props.onPress());
    const picker = tree!.root.findByType("DateTimePicker" as never);
    expect(picker.props).toMatchObject({ mode: "time", display: "spinner" });
    expect(tree!.root.findAllByType(Sheet)).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    act(() => picker.props.onValueChange({}, new Date(2023, 0, 1, 17, 30)));
    expect(onChange).toHaveBeenCalledWith("17:30");
  });

  it("stands the bubble under its pill, lined up with the pill's end, and over it when there is no room under", () => {
    const frame = { width: 390, height: 844 };
    const inset = { top: 54, bottom: 42, side: 16 };
    const bubble = { width: 320, height: 220 };
    // A time pill at the right of the Starts row.
    const pill = { x: 260, y: 400, width: 110, height: 26 };
    expect(besidePosition(pill, bubble, frame, inset)).toEqual({
      left: 50,
      top: 400 + 26 + space[2],
    });
    // Near the foot of the screen: over the pill instead.
    const low = { ...pill, y: 700 };
    expect(besidePosition(low, bubble, frame, inset)).toEqual({
      left: 50,
      top: 700 - space[2] - 220,
    });
    // A pill at the left edge never pushes the bubble off the screen.
    const leftPill = { x: 16, y: 400, width: 80, height: 26 };
    expect(besidePosition(leftPill, bubble, frame, inset).left).toBe(16);
    // A header's title has its panel centred under it.
    const title = { x: 95, y: 60, width: 200, height: 44 };
    expect(besidePosition(title, bubble, frame, inset, "middle").left).toBe(35);
  });

  it("on Android it is the system's own dialog", async () => {
    Platform.OS = "android";
    const open = vi.mocked(DateTimePickerAndroid.open);
    open.mockClear();
    const onChange = vi.fn();
    await draw(<TimeField label="Starts" value="18:30" onChange={onChange} />);
    act(() => pressable("Starts, 6:30 PM").props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    const asked = open.mock.calls[0]![0];
    expect(asked.mode).toBe("time");
    act(() => asked.onValueChange!({} as never, new Date(2023, 0, 1, 7, 5)));
    expect(onChange).toHaveBeenCalledWith("07:05");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(tree!.root.findAllByType("DateTimePicker" as never)).toEqual([]);
  });
});

describe("a date and a time inside a Field (#6906)", () => {
  const now = new Date(2026, 11, 2, 9, 0);

  it("takes the field's label, and while an error stands, says it and wears its edge", async () => {
    await draw(
      <>
        <Field label="Ends" error="Pick a date after the start">
          <DateField value="2026-12-12" onChange={vi.fn()} now={now} />
        </Field>
        <Field label="Ends at" error="Pick a time after the start">
          <TimeField value="18:30" onChange={vi.fn()} />
        </Field>
        <Field label="Due">
          <DateField value={null} placeholder="Add a date" onChange={vi.fn()} />
        </Field>
      </>,
    );
    const day = pressable(
      "Ends, Saturday, December 12, Pick a date after the start",
    );
    const time = pressable("Ends at, 6:30 PM, Pick a time after the start");
    expect(drawnStyle(day).borderColor).toBe(color.badEdge);
    expect(drawnStyle(time).borderColor).toBe(color.badEdge);
    // No error, no edge and nothing more said.
    expect(drawnStyle(pressable("Due, Add a date")).borderColor).not.toBe(
      color.badEdge,
    );
  });

  it("names its bubble with the field's label", async () => {
    await draw(
      <Field label="Ends">
        <DateField value="2026-12-12" onChange={vi.fn()} now={now} />
      </Field>,
    );
    act(() => pressable("Ends, Saturday, December 12").props.onPress());
    expect(
      tree!.root.findAll((node) => node.props.accessibilityLabel === "Ends"),
    ).not.toHaveLength(0);
    expect(tree!.root.findAllByType("DateTimePicker" as never)).toHaveLength(1);
  });
});

describe("a radio row (#6987)", () => {
  const Which = ({
    value,
    onChange,
  }: {
    value: "this" | "upcoming";
    onChange: (value: "this" | "upcoming") => void;
  }) => (
    <RadioGroup label="Change which events?" value={value} onChange={onChange}>
      <RadioRow value="this" title="This event" meta="Thursday, December 10" />
      <RadioRow
        value="upcoming"
        title="All upcoming events"
        meta="Past ones stay as they were"
      />
    </RadioGroup>
  );
  const radios = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "radio",
    );

  it("is one named radio group of radios, checked or not, each read with its line", async () => {
    await draw(<Which value="upcoming" onChange={vi.fn()} />);
    const group = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "radiogroup",
    );
    expect(group.props.accessibilityLabel).toBe("Change which events?");
    expect(
      radios().map((node) => [
        node.props.accessibilityLabel,
        node.props.accessibilityState,
      ]),
    ).toEqual([
      ["This event, Thursday, December 10", { checked: false }],
      ["All upcoming events, Past ones stay as they were", { checked: true }],
    ]);
    // One check, on the checked row.
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "radio-checked",
      ),
    ).toHaveLength(1);
  });

  it("picks on a press with the selection tick, and a press on the checked one doesn't tick", async () => {
    const onChange = vi.fn();
    await draw(<Which value="this" onChange={onChange} />);
    act(() =>
      pressable(
        "All upcoming events, Past ones stay as they were",
      ).props.onPress(),
    );
    expect(onChange).toHaveBeenCalledWith("upcoming");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    act(() => pressable("This event, Thursday, December 10").props.onPress());
    // The checked one still reaches onChange, for a screen that must act
    // on a pick it holds, but gives no tick.
    expect(onChange).toHaveBeenLastCalledWith("this");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("can be pictures side by side, each read by its name and picked the same way", async () => {
    const onChange = vi.fn();
    await draw(
      <RadioGroup label="Density" value="soft" onChange={onChange} pictures>
        <RadioPicture value="soft" title="Comfortable" picture={null} />
        <RadioPicture value="crisp" title="Compact" picture={null} />
      </RadioGroup>,
    );
    expect(
      radios().map((node) => [
        node.props.accessibilityLabel,
        node.props.accessibilityState.checked,
      ]),
    ).toEqual([
      ["Comfortable", true],
      ["Compact", false],
    ]);
    act(() => pressable("Compact").props.onPress());
    expect(onChange).toHaveBeenCalledWith("crisp");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });
});

describe("a row that picks its value", () => {
  const symbols = () => drawnSymbols(tree!.root).map(({ name }) => name);
  const Level = ({ shown }: { shown?: string }) => (
    <Group>
      <PickerRow
        title="Messages"
        shown={shown}
        value="all"
        options={[
          { value: "all", label: "All" },
          { value: "none", label: "None" },
        ]}
        onChange={() => {}}
      />
    </Group>
  );

  it("shows it at its end with an arrow down, and reads the two together", async () => {
    await draw(<Level shown="All" />);
    expect(pressable("Messages, All")).toBeTruthy();
    expect(symbols()).toEqual(["expand"]);
  });

  it("keeps the arrow to the side where the value is said elsewhere", async () => {
    await draw(<Level />);
    expect(symbols()).toEqual(["open"]);
  });
});

describe("a switch", () => {
  it("is named for its row, and a press is the commit, felt", async () => {
    const onCheckedChange = vi.fn();
    await draw(
      <Switch
        label="Pinned to the top of your list"
        checked={false}
        onCheckedChange={onCheckedChange}
      />,
    );
    const drawn = tree!.root.findByType(NativeSwitch);
    expect(drawn.props.accessibilityRole).toBe("switch");
    expect(drawn.props.accessibilityLabel).toBe(
      "Pinned to the top of your list",
    );
    expect(drawn.props.accessibilityState).toEqual({
      checked: false,
      disabled: false,
    });
    act(() => drawn.props.onValueChange(true));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("on wears the chapter's colour, and off is a quiet track", async () => {
    await draw(<Switch label="Pin" checked onCheckedChange={vi.fn()} />);
    const on = tree!.root.findByType(NativeSwitch);
    expect(on.props.trackColor).toEqual({
      true: accent.primary,
      false: color.fillActive,
    });
    expect(on.props.thumbColor).toBe(accent.onPrimary);
    await draw(
      <Switch label="Pin" checked={false} onCheckedChange={vi.fn()} />,
    );
    const off = tree!.root.findByType(NativeSwitch);
    expect(off.props.thumbColor).toBe(color.textMuted);
    expect(off.props.ios_backgroundColor).toBe(color.fillActive);
  });

  it("held, it takes no press", async () => {
    await draw(
      <Switch label="Pin" checked={false} disabled onCheckedChange={vi.fn()} />,
    );
    expect(tree!.root.findByType(NativeSwitch).props.disabled).toBe(true);
  });

  it.each([
    ["android", opacity.disabled],
    // iOS dims its own.
    ["ios", undefined],
  ] as const)("held, it is dimmed on %s", async (os, dim) => {
    const was = Platform.OS;
    Platform.OS = os;
    try {
      await draw(
        <Switch
          label="Pin"
          checked={false}
          disabled
          onCheckedChange={vi.fn()}
        />,
      );
      const { style } = tree!.root.findByType(NativeSwitch).props;
      expect(flatStyle(style)?.opacity).toBe(dim);
    } finally {
      Platform.OS = was;
    }
  });
});

/** One filter, set to `value`. */
const filterRow = (
  key: string,
  value = "one",
  onChange: (value: string) => void = vi.fn(),
): FilterRow => ({
  key,
  label: key,
  options: [
    { value: "any", label: `Any ${key}` },
    { value: "one", label: `One ${key}` },
  ],
  value,
  anyValue: "any",
  onChange,
});

describe("the Filter button", () => {
  it("says how many filters are on and wears the chapter's colour", async () => {
    await draw(
      <FilterButton
        filter={{
          rows: [
            filterRow("role"),
            filterRow("status"),
            filterRow("year", "any"),
            { ...filterRow("sort"), isSort: true },
          ],
          fact: "2 of 9",
        }}
      />,
    );
    const button = pressable("Filter, 2 on");
    expect(drawnStyle(button)).toMatchObject({
      backgroundColor: accent.subtleBg,
    });
    expect(texts()).toEqual([CONTROL_WORDS.filter, "2"]);
    act(() => button.props.onPress());
    // Each says what it is set to, and how many the list now holds.
    expect(texts()).toEqual(
      expect.arrayContaining(["role", "One role", "Any year", "2 of 9"]),
    );
  });

  it("with none on it is quiet", async () => {
    await draw(<FilterButton filter={{ rows: [filterRow("role", "any")] }} />);
    const button = pressable(CONTROL_WORDS.filter);
    // The boards' three shortening lines: the register's `filter`, the
    // same `list-filter` web draws (#6681, #7952).
    expect(drawnSymbol(button)).toMatchObject({
      name: "filter",
      color: color.text,
    });
  });

  it("shows a pressed filter's choices in the rows' place, and a pick comes back", async () => {
    const role = vi.fn();
    const status = vi.fn();
    await draw(
      <FilterButton
        filter={{
          rows: [
            filterRow("role", "any", role),
            filterRow("status", "one", status),
          ],
        }}
      />,
    );
    act(() => pressable("Filter, 1 on").props.onPress());
    act(() => pressable("role, Any role").props.onPress());
    expect(texts()).not.toContain("status");
    act(() => pressable(CONTROL_WORDS.back).props.onPress());
    expect(texts()).toContain("status");
    act(() => pressable("role, Any role").props.onPress());
    act(() => pressable("One role").props.onPress());
    expect(role).toHaveBeenCalledWith("one");
    expect(texts()).toContain("status");
    act(() => pressable(CONTROL_WORDS.clear).props.onPress());
    expect(status).toHaveBeenCalledWith("any");
  });

  it("opens a lone filter on its choices, and a pick closes it", async () => {
    const onChange = vi.fn();
    await draw(
      <FilterButton filter={{ rows: [filterRow("role", "any", onChange)] }} />,
    );
    act(() => pressable(CONTROL_WORDS.filter).props.onPress());
    act(() => pressable("One role").props.onPress());
    expect(onChange).toHaveBeenCalledWith("one");
    expect(texts()).toEqual([CONTROL_WORDS.filter]);
  });
});

describe("empty, failed and loading", () => {
  it("an empty list is one line and at most one action", async () => {
    const onPress = vi.fn();
    await draw(
      <EmptyLine
        line="No tasks yet."
        action={<LinkButton label="Give a task" onPress={onPress} />}
      />,
    );
    expect(texts()).toEqual(["No tasks yet.", "Give a task"]);
    act(() => pressable("Give a task").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a part that failed says so in the failure's shared words, and retries in place", async () => {
    const noAnswer = Object.assign(new Error("Server error"), { status: 503 });
    const onRetry = vi.fn();
    await draw(<ErrorCard error={noAnswer} onRetry={onRetry} />);
    // The line is the words both apps share for this failure, never the
    // status or the server's message.
    expect(texts()).toEqual([
      ERROR_CARD_WORDS.title,
      errorCopy(noAnswer),
      ERROR_CARD_WORDS.retry,
    ]);
    expect(texts().join(" ")).not.toMatch(/503|Server error/);
    act(() => pressable(ERROR_CARD_WORDS.retry).props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
    await draw(<ErrorCard error={noAnswer} onRetry={onRetry} retrying />);
    act(() => pressable(ERROR_CARD_WORDS.retry).props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers no retry for a refusal, which would only be refused again", async () => {
    const refused = Object.assign(new Error("Forbidden"), { status: 403 });
    await draw(
      <ErrorCard
        title="Recruitment didn't load"
        error={refused}
        onRetry={vi.fn()}
      />,
    );
    expect(texts()).toEqual(["Recruitment didn't load", errorCopy(refused)]);
    expect(texts().join(" ")).not.toMatch(/403|Forbidden/);
  });

  it("takes a screen's own line, and with no failure and no retry is only words", async () => {
    await draw(
      <ErrorCard
        title="Google Drive stopped syncing"
        body="The link expired on Tuesday."
      />,
    );
    expect(texts()).toEqual([
      "Google Drive stopped syncing",
      "The link expired on Tuesday.",
    ]);
    // With nothing handed over it is the title and the retry: no made-up line.
    await draw(<ErrorCard onRetry={vi.fn()} />);
    expect(texts()).toEqual([ERROR_CARD_WORDS.title, ERROR_CARD_WORDS.retry]);
  });

  it("loading says so once, and its bars stay silent", async () => {
    await draw(
      <Skeleton label="Loading the directory">
        <SkeletonRow />
      </Skeleton>,
    );
    const status = tree!.root.findByProps({
      accessibilityLabel: "Loading the directory",
    });
    expect(status.props.accessibilityState).toEqual({ busy: true });
    expect(texts()).toEqual([]);
  });
});

describe("a toast", () => {
  it("shows one line with its one action, and a new one replaces it", async () => {
    await draw(
      <>
        <Text>The screen</Text>
        <Toaster />
      </>,
    );
    const undo = vi.fn();
    act(() => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: undo } });
    });
    expect(texts()).toEqual(["The screen", "Deleted", "Undo"]);
    // A screen reader is told the action is there, not only the line.
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      "Deleted. Undo available.",
    );
    act(() => {
      toast({ line: "Moved to Minutes" });
    });
    expect(texts()).toEqual(["The screen", "Moved to Minutes"]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      "Moved to Minutes",
    );
    // Nobody without a screen reader is given a second control to read.
    expect(pressables(CONTROL_WORDS.dismiss)).toHaveLength(0);
    // It takes nothing over: the screen under it is still reachable.
    expect(
      tree!.root.findByProps({ testID: "layer-host-screen" }).props
        .accessibilityElementsHidden,
    ).toBe(false);
  });

  it("a lasting one stays, with its Dismiss, until it is dismissed (#7037)", async () => {
    vi.useFakeTimers();
    await draw(
      <>
        <Text>The screen</Text>
        <Toaster />
      </>,
    );
    act(() => {
      toast({ line: "Posted, but not saved on this phone.", lasting: true });
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(texts()).toContain("Posted, but not saved on this phone.");
    act(() => pressable(CONTROL_WORDS.dismiss).props.onPress());
    expect(texts()).toEqual(["The screen"]);
  });

  it("its action acts and takes it down, and it leaves by itself after five seconds", async () => {
    vi.useFakeTimers();
    await draw(
      <>
        <Text>The screen</Text>
        <Toaster />
      </>,
    );
    const undo = vi.fn();
    act(() => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: undo } });
    });
    act(() => pressable("Undo").props.onPress());
    expect(undo).toHaveBeenCalledTimes(1);
    expect(texts()).toEqual(["The screen"]);
    act(() => {
      toast({ line: "Deleted" });
    });
    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(texts()).toContain("Deleted");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(texts()).toEqual(["The screen"]);
  });

  describe("with a screen reader on", () => {
    const deleted = (undo = vi.fn()) => ({
      line: "Deleted",
      action: { label: "Undo", onAction: undo },
    });
    const withScreenReader = async () => {
      vi.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(
        true,
      );
      vi.useFakeTimers();
      await draw(<Toaster />);
    };

    it("one with an action stays until its action is pressed", async () => {
      await withScreenReader();
      const undo = vi.fn();
      act(() => {
        toast(deleted(undo));
      });
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(texts()).toEqual(["Deleted", "Undo"]);
      act(() => pressable("Undo").props.onPress());
      expect(undo).toHaveBeenCalledTimes(1);
      expect(texts()).toEqual([]);
    });

    it("and goes on its Dismiss, or on VoiceOver's two-finger scrub", async () => {
      await withScreenReader();
      const undo = vi.fn();
      act(() => {
        toast(deleted(undo));
      });
      act(() => pressable(CONTROL_WORDS.dismiss).props.onPress());
      expect(texts()).toEqual([]);
      act(() => {
        toast(deleted(undo));
      });
      act(() =>
        tree!.root
          .findByProps({ testID: "toast" })
          .props.onAccessibilityEscape(),
      );
      expect(texts()).toEqual([]);
      expect(undo).not.toHaveBeenCalled();
    });

    it("TalkBack is a screen reader too: Android's own timeout does not take it down", async () => {
      Platform.OS = "android";
      await withScreenReader();
      await act(async () => {
        toast(deleted());
      });
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(texts()).toEqual(["Deleted", "Undo"]);
      expect(pressables(CONTROL_WORDS.dismiss)).toHaveLength(1);
      expect(
        AccessibilityInfo.getRecommendedTimeoutMillis,
      ).not.toHaveBeenCalled();
    });

    it("one with no action still leaves after five seconds, with no Dismiss", async () => {
      await withScreenReader();
      act(() => {
        toast({ line: "Moved to Minutes" });
      });
      expect(pressables(CONTROL_WORDS.dismiss)).toHaveLength(0);
      act(() => {
        vi.advanceTimersByTime(5100);
      });
      expect(texts()).toEqual([]);
    });

    describe("comes down on the second move to another screen (#6898)", () => {
      const goTo = async (path: string) => {
        vi.mocked(usePathname).mockReturnValue(path);
        await draw(<Toaster />);
      };
      afterEach(() => {
        vi.mocked(usePathname).mockReturnValue("/");
      });

      it("so delete, then back to the list, still offers Undo", async () => {
        vi.mocked(usePathname).mockReturnValue("/tasks/t1");
        await withScreenReader();
        const undo = vi.fn();
        act(() => {
          toast(deleted(undo));
        });
        await goTo("/tasks");
        act(() => {
          vi.advanceTimersByTime(60_000);
        });
        expect(texts()).toEqual(["Deleted", "Undo"]);
        act(() => pressable("Undo").props.onPress());
        expect(undo).toHaveBeenCalledTimes(1);
      });

      it("and its action can't be pressed from an unrelated screen after", async () => {
        vi.mocked(usePathname).mockReturnValue("/tasks/t1");
        await withScreenReader();
        const undo = vi.fn();
        act(() => {
          toast(deleted(undo));
        });
        await goTo("/tasks");
        await goTo("/chat");
        expect(texts()).toEqual([]);
        expect(pressables("Undo")).toHaveLength(0);
        expect(undo).not.toHaveBeenCalled();
      });

      it("counts a move made in the same render as the toast as the first", async () => {
        vi.mocked(usePathname).mockReturnValue("/tasks/t1");
        await withScreenReader();
        vi.mocked(usePathname).mockReturnValue("/tasks");
        await act(async () => {
          toast(deleted());
          tree!.update(
            <FrappUi>
              <Toaster />
            </FrappUi>,
          );
        });
        expect(texts()).toEqual(["Deleted", "Undo"]);
        await goTo("/chat");
        expect(texts()).toEqual([]);
      });

      it("a lasting one stays through any number of moves", async () => {
        await withScreenReader();
        act(() => {
          toast({ ...deleted(), lasting: true });
        });
        await goTo("/tasks");
        await goTo("/chat");
        await goTo("/calendar");
        expect(texts()).toEqual(["Deleted", "Undo"]);
      });
    });
  });

  describe("an error toast (#8544)", () => {
    afterEach(() => {
      vi.mocked(usePathname).mockReturnValue("/");
    });

    it("stays with Try again and its Dismiss until one is pressed, and comes down when its caller says the failure cleared", async () => {
      vi.useFakeTimers();
      await draw(<Toaster />);
      const retry = vi.fn();
      let id = 0;
      act(() => {
        id = errorToast({ line: "2 photos didn't upload", retry });
      });
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(texts()).toEqual([
        "2 photos didn't upload",
        ERROR_CARD_WORDS.retry,
      ]);
      expect(pressables(CONTROL_WORDS.dismiss)).toHaveLength(1);
      act(() => pressable(ERROR_CARD_WORDS.retry).props.onPress());
      expect(retry).toHaveBeenCalledTimes(1);
      expect(texts()).toEqual([]);
      act(() => {
        id = errorToast({ line: "Couldn't forward" });
      });
      expect(pressables(ERROR_CARD_WORDS.retry)).toHaveLength(0);
      expect(dismissToast(id + 1)).toBe(false);
      act(() => {
        expect(dismissToast(id)).toBe(true);
      });
      expect(texts()).toEqual([]);
    });

    it("comes down on the second move to another screen", async () => {
      vi.mocked(usePathname).mockReturnValue("/chat/c1");
      await draw(<Toaster />);
      act(() => {
        errorToast({ line: "Couldn't forward" });
      });
      vi.mocked(usePathname).mockReturnValue("/chat");
      await draw(<Toaster />);
      expect(texts()).toEqual(["Couldn't forward"]);
      vi.mocked(usePathname).mockReturnValue("/calendar");
      await draw(<Toaster />);
      expect(texts()).toEqual([]);
    });
  });

  it("a screen reader switched on under a toast with an action keeps it, and says nothing twice", async () => {
    vi.useFakeTimers();
    await draw(<Toaster />);
    act(() => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: vi.fn() } });
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    const heard = vi
      .mocked(AccessibilityInfo.addEventListener)
      .mock.calls.findLast(
        ([event]) => (event as string) === "screenReaderChanged",
      )![1] as unknown as (on: boolean) => void;
    act(() => heard(true));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(texts()).toEqual(["Deleted", "Undo"]);
    expect(pressables(CONTROL_WORDS.dismiss)).toHaveLength(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    // Switched off again, it is an ordinary toast: five seconds from now.
    act(() => heard(false));
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(texts()).toEqual([]);
  });

  it("on Android, one with an action stays as long as the phone's own setting asks", async () => {
    Platform.OS = "android";
    vi.mocked(
      AccessibilityInfo.getRecommendedTimeoutMillis,
    ).mockResolvedValueOnce(30_000);
    vi.useFakeTimers();
    await draw(<Toaster />);
    await act(async () => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: vi.fn() } });
    });
    expect(
      AccessibilityInfo.getRecommendedTimeoutMillis,
    ).toHaveBeenLastCalledWith(5000);
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(texts()).toEqual(["Deleted", "Undo"]);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(texts()).toEqual([]);
  });

  it("on Android, a setting that can't be read is five seconds, not a toast that never leaves", async () => {
    Platform.OS = "android";
    vi.mocked(
      AccessibilityInfo.getRecommendedTimeoutMillis,
    ).mockRejectedValueOnce(new Error("no accessibility service"));
    vi.useFakeTimers();
    await draw(<Toaster />);
    await act(async () => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: vi.fn() } });
    });
    expect(texts()).toEqual(["Deleted", "Undo"]);
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(texts()).toEqual([]);
  });

  it("on Android, a timeout answered after TalkBack came on takes nothing down", async () => {
    Platform.OS = "android";
    let answer: (milliseconds: number) => void = () => undefined;
    vi.mocked(
      AccessibilityInfo.getRecommendedTimeoutMillis,
    ).mockReturnValueOnce(
      new Promise<number>((resolve) => {
        answer = resolve;
      }),
    );
    vi.useFakeTimers();
    await draw(<Toaster />);
    await act(async () => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: vi.fn() } });
    });
    const heard = vi
      .mocked(AccessibilityInfo.addEventListener)
      .mock.calls.findLast(
        ([event]) => (event as string) === "screenReaderChanged",
      )![1] as unknown as (on: boolean) => void;
    act(() => heard(true));
    await act(async () => answer(5000));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(texts()).toEqual(["Deleted", "Undo"]);
  });
});

describe("where a toast lives", () => {
  // Paul, 2026-12-15 (#8045): "a toast that maybe comes down from the top
  // on mobile". At the foot it sat on the keyboard, the composer and the
  // recorder's bar.
  it("comes down from the top of the screen, not up from its foot", async () => {
    await draw(<Toaster />);
    act(() => {
      toast({ line: "Note saved" });
    });
    const shown = tree!.root.findByProps({ testID: "toast" });
    const style = flatStyle(shown.props.style);
    expect(style.top).toEqual(expect.any(Number));
    expect(style.bottom).toBeUndefined();
    expect(shown.props.entering.animation).toBe("FadeInUp");
    expect(shown.props.exiting.animation).toBe("FadeOutUp");
  });

  it("goes when the new Frapp goes, and never comes back with a stale Undo", async () => {
    const undo = vi.fn();
    await draw(<Toaster />);
    act(() => {
      toast({ line: "Deleted", action: { label: "Undo", onAction: undo } });
    });
    expect(texts()).toContain("Deleted");
    act(() => tree!.unmount());
    tree = undefined;
    await draw(<Toaster />);
    expect(texts()).toEqual([]);
  });

  it("a new toast draws over a dialog that opened since the last one", async () => {
    const screen = (asking: boolean) => (
      <>
        <Toaster />
        <Dialog
          open={asking}
          title="Remove Cole Hartman?"
          actions={<Button label="Keep him" onPress={vi.fn()} />}
          onClose={vi.fn()}
        />
      </>
    );
    await draw(screen(false));
    act(() => {
      toast({ line: "Deleted" });
    });
    await draw(screen(true));
    act(() => {
      toast({ line: "Moved to Minutes" });
    });
    const layers = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        (node.props.testID === "layer" ||
          node.props.testID === "passive-layer"),
    );
    // The dialog, then the new toast above it, reachable by a screen reader.
    expect(layers.map((layer) => layer.props.testID)).toEqual([
      "layer",
      "passive-layer",
    ]);
    expect(layers[1]!.props.accessibilityElementsHidden).toBe(false);
  });
});

describe("a dialog's title", () => {
  it("is set in the heading role, as on web (#6677)", async () => {
    await draw(
      <Dialog
        open
        title="Remove Sam Example from Test Chapter?"
        actions={<Button label="Keep them" onPress={vi.fn()} />}
        onClose={vi.fn()}
      />,
    );
    const title = tree!.root
      .findAllByType(Text)
      .find(
        (node) =>
          [node.props.children].flat().join("") ===
          "Remove Sam Example from Test Chapter?",
      )!;
    expect(flatStyle(title.props.style)).toMatchObject(text("heading", "bold"));
  });
});

describe("a tap outside a dialog", () => {
  const close = () => pressable(CONTROL_WORDS.close);

  it("answers a plain question with its safe answer", async () => {
    const onClose = vi.fn();
    await draw(
      <Dialog
        open
        title="Discard your changes?"
        actions={<Button label="Keep editing" onPress={vi.fn()} />}
        onClose={onClose}
      />,
    );
    act(() => close().props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("never throws away typing: it puts the keyboard away, then stays open", async () => {
    const onClose = vi.fn();
    // Catch the dialog's keyboard listener, to raise the keyboard for a field.
    const listeners: Record<string, () => void> = {};
    vi.mocked(Keyboard.addListener).mockImplementation(((
      name: string,
      listener: () => void,
    ) => {
      listeners[name] = listener;
      return { remove: vi.fn() };
    }) as unknown as typeof Keyboard.addListener);
    await draw(
      <Dialog
        open
        title="Edit name and year"
        actions={<Button label="Save" onPress={vi.fn()} />}
        onClose={onClose}
      >
        <Text>A field</Text>
      </Dialog>,
    );
    act(() => listeners.keyboardDidShow?.());
    vi.mocked(Keyboard.isVisible).mockReturnValueOnce(true);
    act(() => close().props.onPress());
    expect(Keyboard.dismiss).toHaveBeenCalled();
    act(() => close().props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    vi.mocked(Keyboard.addListener).mockImplementation((() => ({
      remove: vi.fn(),
    })) as unknown as typeof Keyboard.addListener);
  });

  it("closes a choice that holds no field, its safe answer (the series question)", async () => {
    const onClose = vi.fn();
    await draw(
      <Dialog
        open
        title="Change the series?"
        actions={<Button label="Save" onPress={vi.fn()} />}
        onClose={onClose}
      >
        <Text>This one, or this and upcoming</Text>
      </Dialog>,
    );
    act(() => close().props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("a press that commits or answers", () => {
  it("the danger button's confirming press is a commit, and is felt", async () => {
    const onPress = vi.fn();
    await draw(<Button variant="danger" label="Remove" onPress={onPress} />);
    act(() => pressable("Remove").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Haptics.impactAsync).mock.calls).toEqual([
      [Haptics.ImpactFeedbackStyle.Light],
    ]);
  });

  it("every quiet variant answers a press, the one in the chapter's colour too", async () => {
    await draw(
      <>
        <Button label="More time" onPress={vi.fn()} />
        <Button variant="quietOn" label="Following" onPress={vi.fn()} />
        <Button variant="quietOk" label="2 hours" onPress={vi.fn()} />
        <Button variant="quietDanger" label="Discard" onPress={vi.fn()} />
      </>,
    );
    for (const label of ["More time", "Following", "2 hours", "Discard"]) {
      const rest = drawnStyle(pressable(label)).backgroundColor;
      const held = drawnStyle(pressable(label), true).backgroundColor;
      expect(held, label).toBe(color.fillControlPressed);
      expect(rest, label).not.toBe(color.fillControlPressed);
    }
  });

  it("a button that opens a menu draws a chevron and says when it's open (#8758)", async () => {
    const button = (open: boolean) => (
      <Button
        variant="quietOk"
        label="2 hours"
        opensMenu
        menuOpen={open}
        onPress={vi.fn()}
      />
    );
    await draw(button(false));
    expect(drawnSymbol(tree!.root).name).toBe("expand");
    expect(pressable("2 hours").props.accessibilityState.expanded).toBe(false);
    await draw(button(true));
    expect(pressable("2 hours").props.accessibilityState.expanded).toBe(true);
    expect(drawnStyle(pressable("2 hours")).backgroundColor).toBe(
      color.fillControlPressed,
    );
  });

  it("a symbol button with nothing to do stays, and takes no press (#8758)", async () => {
    await draw(
      <IconButton symbol="open" label="Next week" disabled onPress={vi.fn()} />,
    );
    const next = pressable("Next week");
    expect(next.props.disabled).toBe(true);
    expect(next.props.accessibilityState.disabled).toBe(true);
  });
});

describe("the header", () => {
  const order = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "button",
      )
      .map((node) => node.props.accessibilityLabel);

  const link = { label: "Copy link", icon: "link", onSelect: vi.fn() } as const;
  const hide = { label: "Hide", icon: "hide", onSelect: vi.fn() } as const;

  it("draws the page's own symbol, then More, on no glass", async () => {
    await draw(
      <Header
        title="Calendar"
        // Handed over out of order on purpose: the header owns the order.
        more={[link, hide]}
        aside={
          <IconButton symbol="notifications" label="Alerts" onPress={vi.fn()} />
        }
      />,
    );
    expect(order()).toEqual(["Alerts", "More for Calendar"]);
    expect(tree!.root.findAllByType(Glass)).toEqual([]);
  });

  it("on a person's own page, puts their face before the name and a line under it", async () => {
    await draw(
      <Header
        title="Oscar Lindgren"
        lead={<Face size="medium" name="Oscar Lindgren" />}
        line="Bid given yesterday"
        more={[link, hide]}
      />,
    );
    // The line opens nothing, so the one button is More.
    expect(order()).toEqual(["More for Oscar Lindgren"]);
    const words = tree!.root.findAllByType(Text);
    const heading = words.find(
      (node) => node.props.accessibilityRole === "header",
    )!;
    expect(heading.props.accessibilityLabel).toBe("Oscar Lindgren");
    expect(flatStyle(heading.props.style).fontSize).toBe(
      text("pageName").fontSize,
    );
    expect(texts()).toContain("Bid given yesterday");
  });

  it("names its More for the thing when it draws no title", async () => {
    await draw(<Header thing="this event" more={[link, hide]} />);
    expect(order()).toEqual(["More for this event"]);
    // No title is drawn for a record's page: its content carries it.
    expect(texts()).toEqual([]);
  });

  it("draws a menu of one row as that row's own button", async () => {
    const onSelect = vi.fn();
    await draw(<Header title="Calendar" more={[{ ...link, onSelect }]} />);
    expect(order()).toEqual(["Copy link"]);
    expect(drawnSymbol(pressable("Copy link")).name).toBe("link");
    act(() => pressable("Copy link").props.onPress());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["greyed", { disabled: true }],
    ["red", { danger: true }],
  ])("keeps a %s row in its menu, even alone", async (_what, state) => {
    const onSelect = vi.fn();
    await draw(
      <Header title="Calendar" more={[{ ...link, ...state, onSelect }]} />,
    );
    expect(order()).toEqual(["More for Calendar"]);
    act(() =>
      pressable("More for Calendar").props.onPress({
        nativeEvent: { pageX: 360, pageY: 80 },
      }),
    );
    expect(pressable("Copy link").props.accessibilityRole).toBe("menuitem");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    ["beside the name", 402, 1, 1],
    ["not on the narrowest phones", 320, 1, 0],
    ["not where words are set very large", 402, 1.6, 0],
  ])("draws a place's picture %s", async (_, width, fontScale, pictures) => {
    Object.assign(phone, { width, fontScale });
    try {
      await draw(<Header title="Messages" picture="mailbox" />);
      expect(tree!.root.findAllByType(Picture)).toHaveLength(pictures);
      expect(screenText(tree!)).toBe("Messages");
    } finally {
      Object.assign(phone, { width: 402, fontScale: 1 });
    }
  });

  it("puts a status mark in the picture's place, and moves nothing as it comes and goes", async () => {
    const top = () =>
      flatStyle(
        tree!.root
          .findByType(Header)
          .findAll((node) => (node.type as unknown) === "View")[0]!.props.style,
      );
    const pictures = () => tree!.root.findAllByType(Picture).length;
    const photos = <Header title="Photos" picture="camera" />;
    await draw(photos);
    const online = top();
    expect(pictures()).toBe(1);
    await draw(
      <HeaderMarks value={<Text>Offline</Text>}>{photos}</HeaderMarks>,
    );
    expect(pictures()).toBe(0);
    expect(texts()).toContain("Offline");
    expect(top()).toEqual(online);
  });

  it("stands a page's own symbol before its picture, never on it", async () => {
    await draw(
      <Header
        title="Resources"
        picture="library"
        aside={<Text>Drive</Text>}
        more={[link]}
      />,
    );
    expect(tree!.root.findAllByType(Picture)).toHaveLength(1);
    // What is over the picture's corner is the menu alone.
    const over = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        flatStyle(node.props.style).position === "absolute" &&
        node.findAllByProps({ accessibilityLabel: "Copy link" }).length > 0,
    );
    expect(over).toHaveLength(1);
    expect(
      over[0]!.findAll((node) => node.props.children === "Drive"),
    ).toHaveLength(0);
    expect(texts()).toContain("Drive");
  });

  it("keeps the name of a pictured page where it is when its word goes", async () => {
    const top = () =>
      flatStyle(
        tree!.root
          .findByType(Header)
          .findAll((node) => (node.type as unknown) === "View")[0]!.props.style,
      ).justifyContent;
    const word = (
      <ViewWord label="Lists" filter={{ rows: [filterRow("role", "any")] }} />
    );
    await draw(<Header title="Directory" picture="lanyard" view={word} />);
    expect(top()).toBeUndefined();
    await draw(<Header title="Directory" picture="lanyard" />);
    expect(top()).toBeUndefined();
    act(() => tree!.unmount());
    tree = undefined;
    // One that never has a word sits level with its picture.
    await draw(<Header title="Settings" picture="keys" />);
    expect(top()).toBe("center");
  });

  it("makes its title a door when it opens something, named for where it leads", async () => {
    const onTitle = vi.fn();
    await draw(
      <Header
        title="Northfield"
        onTitle={onTitle}
        titleLabel="Northfield, the chapter's page"
      />,
    );
    expect(order()).toEqual(["Northfield, the chapter's page"]);
    act(() => pressable("Northfield, the chapter's page").props.onPress());
    expect(onTitle).toHaveBeenCalledTimes(1);
    expect(texts()).toEqual(["Northfield"]);
    // A title with nothing behind it stays a title, not a button.
    await draw(<Header title="Northfield" />);
    expect(order()).toEqual([]);
  });

  it("points a door's chevron to its page, or down to a pick", async () => {
    const marks = () => drawnSymbols(tree!.root).map((symbol) => symbol.name);
    await draw(<Header title="Messages" onTitle={vi.fn()} />);
    expect(marks()).toEqual(["open"]);
    await draw(
      <Header title="Northfield" onTitle={vi.fn()} titleOpens="pick" />,
    );
    expect(marks()).toEqual(["expand"]);
  });

  it("draws no More for an empty menu, and nothing trailing on a bare header", async () => {
    await draw(<Header title="Notifications" more={[]} />);
    expect(order()).toEqual([]);
    expect(texts()).toEqual(["Notifications"]);
  });

  it("draws nothing with nothing to show, and only its view when it has one", async () => {
    const drawn = () =>
      tree!.root
        .findByType(Header)
        .findAll((node) => typeof node.type === "string");
    await draw(<Header thing="this event" more={[]} />);
    expect(drawn()).toEqual([]);
    await draw(<Header view={<Text>Mine</Text>} />);
    expect(texts()).toEqual(["Mine"]);
    expect(
      drawn().filter(
        (node) => flatStyle(node.props.style).minHeight === size.touch,
      ),
    ).toEqual([]);
  });
});

describe("a menu's size and place", () => {
  it("grows to its longest row, and is pulled back inside the screen by the width it measured", async () => {
    await draw(
      <MoreMenu
        label="More for this file"
        entries={[
          { label: "Pin for the chapter", icon: "pin", onSelect: vi.fn() },
        ]}
      />,
    );
    // Pressed near the right edge of the suite's window (402 wide).
    act(() =>
      pressable("More for this file").props.onPress({
        nativeEvent: { pageX: 380, pageY: 200 },
      }),
    );
    const menu = () =>
      tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menu",
      );
    const style = flatStyle(menu().props.style);
    expect(style.minWidth).toBe(236);
    expect(style.width).toBeUndefined();
    expect(style.maxWidth).toBe(402 - 14 - 14);
    act(() =>
      menu().props.onLayout({
        nativeEvent: { layout: { width: 300, height: 60 } },
      }),
    );
    expect(flatStyle(menu().props.style)).toMatchObject({
      left: 402 - 14 - 300,
      top: 200,
    });
  });

  it("a long press offers the same entries to a screen reader, and skips what can't be done now", async () => {
    const copy = vi.fn();
    await draw(
      <LongPress
        label="A message"
        entries={[
          {
            label: "Forward",
            icon: "forward",
            disabled: true,
            onSelect: vi.fn(),
          },
          { label: "Copy text", icon: "copy", onSelect: copy },
        ]}
      >
        <Text>A message</Text>
      </LongPress>,
    );
    const thing = pressable("A message");
    expect(thing.props.accessibilityActions).toEqual([
      { name: "0", label: "Copy text" },
    ]);
    act(() =>
      thing.props.onAccessibilityAction({ nativeEvent: { actionName: "0" } }),
    );
    expect(copy).toHaveBeenCalledTimes(1);
  });
});

describe("a sheet over the keyboard", () => {
  it("rests on the keyboard: the home indicator's room is not counted twice", async () => {
    const listeners = new Map<string, (event?: object) => void>();
    vi.mocked(Keyboard.addListener).mockImplementation(((
      name: string,
      heard: () => void,
    ) => {
      listeners.set(name, heard);
      return { remove: vi.fn() };
    }) as never);
    await draw(
      <Sheet open onClose={vi.fn()} title="Role">
        <Text>The list</Text>
      </Sheet>,
    );
    /** The room under it: the bar's own foot, or a gap over the keyboard. */
    const under = () =>
      flatStyle(tree!.root.findByProps({ testID: "sheet-dock" }).props.style)
        .paddingBottom as number;
    const resting = under();
    act(() =>
      listeners.get("keyboardDidShow")!({ endCoordinates: { height: 300 } }),
    );
    expect(under()).toBeLessThan(resting);
    act(() => listeners.get("keyboardDidHide")!());
    expect(under()).toBe(resting);
  });
});

describe("the shared words", () => {
  it("a kept draft is marked, with the one way to throw it away", async () => {
    const onDiscard = vi.fn();
    await draw(<DraftRestored onDiscard={onDiscard} />);
    expect(texts()).toEqual([
      UNSAVED_CHANGES_WORDS.draftRestored,
      "·",
      UNSAVED_CHANGES_WORDS.discard,
    ]);
    act(() => pressable(UNSAVED_CHANGES_WORDS.discard).props.onPress());
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});

/**
 * Every floating layer takes its look from `lift` (Paul, 2026-12-18): one
 * step lighter than what it sits on, its edge, and its shadow with the light
 * along its top edge. This checks the kit, not each sheet, so a new sheet,
 * menu or bubble is held to it for free.
 */
describe("the overlay kit's lift", () => {
  const lifted = (fill: string) => (style: Record<string, unknown>) =>
    style.backgroundColor === fill &&
    style.borderColor === lift.onDim.edge &&
    typeof style.boxShadow === "string" &&
    style.boxShadow.startsWith("inset 0px 1px 0px");
  const modal = () =>
    tree!.root
      .findAll((node) => node.props.accessibilityViewIsModal === true)
      .map((node) => drawnStyle(node));

  it("lifts a sheet and a dialog off the dim", async () => {
    await draw(
      <>
        <Sheet open onClose={vi.fn()} title="Sort by">
          <Text>Newest</Text>
        </Sheet>
        <Dialog open title="Delete this?" actions={null} onClose={vi.fn()} />
      </>,
    );
    const styles = modal();
    expect(styles).toHaveLength(2);
    expect(styles.every(lifted(lift.onDim.fill))).toBe(true);
  });

  it("lifts a menu and a bubble off the page", async () => {
    await draw(
      <>
        <Menu
          at={{ x: 20, y: 40 }}
          entries={[{ label: "Message", icon: "message", onSelect: vi.fn() }]}
          onClose={vi.fn()}
        />
        <Beside
          at={{ x: 20, y: 40, width: 80, height: 32 }}
          label="Time"
          onClose={vi.fn()}
        >
          <Text>6:00 PM</Text>
        </Beside>
      </>,
    );
    const styles = modal();
    expect(styles).toHaveLength(2);
    expect(styles.every(lifted(lift.onPage.fill))).toBe(true);
  });
});
