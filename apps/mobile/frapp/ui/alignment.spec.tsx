import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// The picker's list draws its rows here, as a phone does.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});

import { Text } from "react-native";
import { size, space } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { ActiveFilterChips } from "@/frapp/ui/active-filter-chips";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import type { PhoneControlSize } from "@repo/ui/control-size";
import { DateField, TimeField } from "@/frapp/ui/date-field";
import { AtInset } from "@repo/ui/phone/edge";
import { Field, SearchField, TextArea, TextField } from "@/frapp/ui/field";
import { Header } from "@/frapp/ui/header";
import { MoreMenu, type MenuEntry } from "@/frapp/ui/menu";
import { Picker } from "@/frapp/ui/picker";
import { FrappUi } from "@/frapp/ui/provider";
import { Group, Row } from "@/frapp/ui/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Choice } from "@/frapp/ui/segments";
import { Sheet, SHEET_FLUSH } from "@/frapp/ui/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SkeletonRow } from "@repo/ui/phone/skeleton";

/**
 * One left edge, one inset inside a box, and one height per size (Paul,
 * 2026-12-03, #6706; `frapp-ui.md` § Edges and heights). The components
 * hold the rule, so a screen composed from them is aligned without setting
 * anything itself. These read what each one draws.
 */
type Node = { type: unknown; props: Record<string, unknown> };

const drawn = (node: Node) => flatStyle(node.props.style);

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
  return tree!;
};
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const hosts = (type: string) =>
  tree!.root.findAll((node) => (node.type as unknown) === type) as Node[];
const pressable = (label: string) =>
  hosts("Pressable").find((node) => node.props.accessibilityLabel === label)!;
const byRole = (role: string) =>
  hosts("View").find((node) => node.props.accessibilityRole === role)!;
/** Every drawn value of one style key, from the outermost node in. */
const drawnValues = (key: string) =>
  [...hosts("View"), ...hosts("Pressable")]
    .map((node) => drawn(node)[key])
    .filter((value) => value !== undefined);

/** How far in a sheet's head starts what is in it. */
const headInset = () =>
  tree!.root
    .findByProps({ testID: "sheet-head" })
    .findAll((node) => (node.type as unknown) === "View")
    .map((node) => drawn(node as unknown as Node).paddingHorizontal)
    .find((inset) => inset !== undefined);

const ANSWERS = [
  { value: "here", label: "Here" },
  { value: "late", label: "Late" },
] as const;

describe("one left edge", () => {
  it("a button put straight in a screen starts where its group does", async () => {
    await draw(
      <AtInset>
        <Button label="New type" onPress={() => {}} />
        <Group>
          <Row title="Chapter" />
        </Group>
      </AtInset>,
    );
    const stood = hosts("View").filter(
      (node) => drawn(node).paddingHorizontal === size.screenInset,
    );
    expect(stood).toHaveLength(1);
    expect(drawn(byRole("list")).marginHorizontal).toBe(0);
  });

  it("an empty line keeps to the edge alone, and to the rows' inset in a group", async () => {
    const insets = () =>
      hosts("View")
        .map((node) => drawn(node).paddingHorizontal)
        .filter((inset) => inset !== undefined);
    await draw(<EmptyLine line="No one yet" />);
    expect(insets()).toEqual([size.controlInset]);
    await draw(
      <AtInset>
        <EmptyLine line="No one yet" />
      </AtInset>,
    );
    expect(insets()).toEqual([size.screenInset, 0]);
    await draw(
      <AtInset>
        <Group>
          <EmptyLine line="No one yet" />
        </Group>
      </AtInset>,
    );
    expect(insets()).toEqual([size.screenInset, size.controlInset]);
  });

  it("the filters that are on start at it, with nothing drawn while none is", async () => {
    const filter = {
      key: "kind",
      label: "Kind",
      value: "roles",
      anyValue: "any",
      options: [
        { value: "any", label: "Any" },
        { value: "roles", label: "Roles" },
      ],
      onChange: () => {},
    };
    await draw(<ActiveFilterChips filters={[filter]} />);
    expect(drawnValues("paddingHorizontal")[0]).toBe(size.screenInset);
    await draw(<ActiveFilterChips filters={[{ ...filter, value: "any" }]} />);
    expect(hosts("Text")).toHaveLength(0);
  });

  it("a section's heading starts where its group's border does", async () => {
    await draw(
      <>
        <SectionHeader title="People" />
        <Group>
          <Row title="Maya Kim" />
        </Group>
      </>,
    );
    const heading = hosts("View").find(
      (node) => drawn(node).paddingHorizontal !== undefined,
    )!;
    const group = hosts("View").find(
      (node) => drawn(node).marginHorizontal !== undefined,
    )!;
    expect(drawn(heading).paddingHorizontal).toBe(size.screenInset);
    expect(drawn(group).marginHorizontal).toBe(size.screenInset);
  });

  it("a screen's title starts there, and the last button ends there", async () => {
    await draw(<Header title="Calendar" />);
    expect(drawnValues("paddingHorizontal")[0]).toBe(size.screenInset);
    // No second inset on either side of the title.
    expect(drawnValues("paddingLeft")).toEqual([]);
    expect(drawnValues("paddingRight")).toEqual([]);
  });
});

describe("a sheet's one edge", () => {
  const ROLES = Array.from({ length: 9 }, (_, index) => ({
    value: `r${index}`,
    label: `Role ${index}`,
  }));

  it("its title and its rows' words start under each other", async () => {
    await draw(
      <Picker label="Role" value="r0" onChange={() => {}} options={ROLES} />,
    );
    act(() => (pressable("Role, Role 0").props.onPress as () => void)());
    const edge = headInset();
    expect(edge).toBe(space[5]);
    // An option's row stops short of the side by as much as it insets its
    // own words.
    const option = drawn(pressable("Role 1")).paddingHorizontal as number;
    expect(SHEET_FLUSH + option).toBe(edge);
  });
});

describe("a sheet's body", () => {
  it("starts a field, a heading, a group and an error card at the sheet's one edge (#8192)", async () => {
    await draw(
      <Sheet open onClose={() => {}} title="Points adjust" changed={false}>
        <TextField value="" onChangeText={() => {}} accessibilityLabel="Why" />
        <SectionHeader title="Members" />
        <Group>
          <Row title="Maya Kim" />
        </Group>
        <ErrorCard title="The members didn't load" />
      </Sheet>,
    );
    const body = hosts("ScrollView").find(
      (node) => node.props.testID === "sheet-body",
    )!;
    // The body holds the one edge, under the head's title.
    expect(flatStyle(body.props.contentContainerStyle).paddingHorizontal).toBe(
      space[5],
    );
    // And nothing in it adds a second.
    expect(drawnValues("marginHorizontal")).toEqual([0, 0]);
    const heading = tree!.root
      .findAllByType(Text)
      .find((node) => [node.props.children].flat().join("") === "Members")!;
    expect(
      drawn(heading.parent!.parent as unknown as Node).paddingHorizontal,
    ).toBe(0);
  });
});

describe("one inset inside a box", () => {
  it("what is typed starts at it in a field of either size and in a text area", async () => {
    await draw(
      <Field label="Name">
        <TextField />
        <TextField size="small" />
        <TextArea />
      </Field>,
    );
    const insets = hosts("TextInput").map(
      (node) => drawn(node).paddingHorizontal,
    );
    expect(insets).toEqual([
      size.controlInset,
      size.controlInset,
      size.controlInset,
    ]);
  });

  it("one line of typed words is centred by the field, not by a line height (an iPhone sets a tall line's words low)", async () => {
    await draw(
      <>
        <Field label="Name">
          <TextField />
          <TextField size="small" />
        </Field>
        <SearchField value="" onChange={() => {}} />
        <SearchField value="" onChange={() => {}} size="small" />
      </>,
    );
    for (const field of hosts("TextInput")) {
      expect(drawn(field)).not.toHaveProperty("lineHeight");
      expect(drawn(field).paddingVertical).toBe(0);
    }
  });

  it("a text area's words keep their line, with the room an iPhone leaves over them moved under", async () => {
    await draw(
      <Field label="Why">
        <TextArea />
      </Field>,
    );
    const area = drawn(hosts("TextInput")[0]!);
    expect(area.lineHeight).toBe(22);
    expect(area.paddingTop).toBeCloseTo(space[3] - 2);
    expect(area.paddingBottom).toBeCloseTo(space[3] + 2);
    expect(area).not.toHaveProperty("height");
  });

  it("a search box's symbol starts at it at either size", async () => {
    await draw(
      <>
        <SearchField value="" onChange={() => {}} />
        <SearchField value="" onChange={() => {}} size="small" />
      </>,
    );
    expect(drawnValues("paddingLeft")).toEqual([
      size.controlInset,
      size.controlInset,
    ]);
  });

  it("a picker's value starts where a button's label does: a dropdown is drawn as a button (#8315)", async () => {
    await draw(
      <Picker
        label="Sort by"
        value="name"
        onChange={() => {}}
        options={[{ value: "name", label: "Name" }]}
      />,
    );
    expect(drawn(pressable("Sort by, Name")).paddingLeft).toBe(space[5]);
    await draw(<Button label="Save" onPress={() => {}} />);
    expect(drawn(pressable("Save")).paddingLeft).toBe(space[5]);
  });

  it("a row's words start at it, and so do the lines that stand in for rows", async () => {
    await draw(
      <Group>
        <Row title="Maya Kim" />
        <EmptyLine line="No one yet" />
        <SkeletonRow />
      </Group>,
    );
    expect(drawnValues("paddingLeft")).toEqual([size.controlInset]);
    // The empty line and the skeleton row.
    expect(drawnValues("paddingHorizontal")).toEqual([
      size.controlInset,
      size.controlInset,
    ]);
    // The card's own inset is the first drawn; its button's comes after.
    await draw(<ErrorCard onRetry={() => {}} />);
    expect(drawnValues("paddingLeft")[0]).toBe(size.controlInset);
  });
});

describe("one height per size", () => {
  it("a switch is as tall as the button and the field of its size", async () => {
    await draw(
      <>
        <Button label="Save" onPress={() => {}} />
        <Choice
          label="Attendance"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
          size="large"
        />
        <TextField />
      </>,
    );
    expect(drawn(pressable("Save")).height).toBe(size.controlLarge);
    expect(drawn(byRole("radiogroup")).height).toBe(size.controlLarge);
    expect(drawn(hosts("TextInput")[0]!).height).toBe(size.controlLarge);
  });

  it("and the small ones match each other", async () => {
    await draw(
      <>
        <Button label="Save" onPress={() => {}} size="small" />
        <Choice
          label="Attendance"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
          size="small"
        />
        <TextField size="small" />
      </>,
    );
    expect(drawn(pressable("Save")).height).toBe(size.controlSmall);
    expect(drawn(byRole("radiogroup")).height).toBe(size.controlSmall);
    expect(drawn(hosts("TextInput")[0]!).height).toBe(size.controlSmall);
  });

  it("a segment has no height of its own: it fills the track", async () => {
    await draw(
      <Choice
        label="Attendance"
        options={ANSWERS}
        value="here"
        onChange={() => {}}
      />,
    );
    expect(drawn(byRole("radiogroup")).height).toBe(size.controlLarge);
    expect(drawn(pressable("Here")).height).toBeUndefined();
    expect(drawn(pressable("Late")).height).toBeUndefined();
  });
});

/**
 * Two heights on the phone (#8315): the same word is the same height in
 * every component that takes it, every one takes both, and every one is
 * `large`, the touch size, unless a screen asks for `small`
 * (`frapp-ui.md` § Edges and heights).
 */
const HEIGHT: Record<PhoneControlSize, number> = {
  small: size.controlSmall,
  large: size.controlLarge,
};

const OPTIONS = [{ value: "name", label: "Name" }];
const ENTRIES: MenuEntry[] = [
  { label: "Rename", icon: "edit", onSelect: () => {} },
];

/** Every sized control at one word. */
function AtSize({ step }: { step: PhoneControlSize }) {
  return (
    <>
      <Button label="Button" onPress={() => {}} size={step} />
      <IconButton symbol="more" label="Icon" onPress={() => {}} size={step} />
      <MoreMenu label="More" entries={ENTRIES} size={step} />
      <Picker
        label="Picker"
        value="name"
        onChange={() => {}}
        options={OPTIONS}
        size={step}
      />
      <DateField
        label="Date"
        value={null}
        placeholder="Add"
        onChange={() => {}}
        size={step}
      />
      <TimeField
        label="Time"
        value={null}
        placeholder="Add"
        onChange={() => {}}
        size={step}
      />
      <Choice
        label="Choice"
        options={ANSWERS}
        value="here"
        onChange={() => {}}
        size={step}
      />
      <TextField accessibilityLabel="Text" size={step} />
      <SearchField label="Search" value="" onChange={() => {}} size={step} />
    </>
  );
}

/** The height each control is drawn at, whichever were drawn, in one order. */
function heights() {
  const pressables = [
    "Button",
    "Icon",
    "More",
    "Picker, Name",
    "Date, Add",
    "Time, Add",
  ]
    .map((label) =>
      hosts("Pressable").find(
        (node) => node.props.accessibilityLabel === label,
      ),
    )
    .filter((node) => node !== undefined);
  const choices = hosts("View").filter(
    (node) => node.props.accessibilityRole === "radiogroup",
  );
  const inputs = (label: string) =>
    hosts("TextInput").filter(
      (node) => node.props.accessibilityLabel === label,
    );
  // A search field is drawn on the box around what is typed.
  const searches = inputs("Search").map(
    (node) => (node as unknown as { parent: Node }).parent,
  );
  return [...pressables, ...choices, ...inputs("Text"), ...searches].map(
    (node) => drawn(node).height,
  );
}

describe("one size vocabulary", () => {
  it.each(["small", "large"] as const)(
    "`%s` is one height in every component that takes it",
    async (step) => {
      await draw(<AtSize step={step} />);
      const drawnHeights = heights();
      expect(drawnHeights).toHaveLength(9);
      expect(new Set(drawnHeights)).toEqual(new Set([HEIGHT[step]]));
    },
  );

  it("every component's default is `large`, the touch size", async () => {
    await draw(
      <>
        <Button label="Button" onPress={() => {}} />
        <IconButton symbol="more" label="Icon" onPress={() => {}} />
        <MoreMenu label="More" entries={ENTRIES} />
        <Picker
          label="Picker"
          value="name"
          onChange={() => {}}
          options={OPTIONS}
        />
        <DateField
          label="Date"
          value={null}
          placeholder="Add"
          onChange={() => {}}
        />
        <TimeField
          label="Time"
          value={null}
          placeholder="Add"
          onChange={() => {}}
        />
        <Choice
          label="Choice"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
        />
        <TextField accessibilityLabel="Text" />
        <SearchField label="Search" value="" onChange={() => {}} />
      </>,
    );
    expect(heights()).toEqual(Array(9).fill(size.controlLarge));
  });
});

describe("a control in a row", () => {
  it("is centred on the row, with the row's own gap on its right", async () => {
    await draw(
      <Group>
        <Row
          title="Maya Kim"
          trailing={
            <Choice
              label="Attendance"
              options={ANSWERS}
              value="here"
              onChange={() => {}}
            />
          }
        />
      </Group>,
    );
    const trailing = hosts("View").find(
      (node) => drawn(node).paddingRight === size.controlInset,
    )!;
    // A column that centres what it holds: the switch hugs with
    // `alignSelf`, which a row's `alignItems` could not centre.
    expect(drawn(trailing).justifyContent).toBe("center");
    expect(drawn(trailing).flexDirection).toBeUndefined();
    expect(drawnValues("paddingLeft")).toContain(size.controlInset);
  });
});
