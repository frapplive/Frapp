import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { size } from "@/frapp/theme";
import { Button } from "@/frapp/ui/button";
import { Field, SearchField, TextArea, TextField } from "@/frapp/ui/field";
import { Header } from "@/frapp/ui/header";
import { Picker } from "@/frapp/ui/picker";
import { FrappUi } from "@/frapp/ui/provider";
import { Group, Row } from "@/frapp/ui/row";
import { SectionHeader } from "@/frapp/ui/section-header";
import { Choice, ViewSwitch } from "@/frapp/ui/segments";
import { EmptyLine, ErrorCard, SkeletonRow } from "@/frapp/ui/states";

/**
 * One left edge, one inset inside a box, and one height per size (Paul,
 * 2026-12-03, #6706; `frapp-ui.md` § Edges and heights). The components
 * hold the rule, so a screen composed from them is aligned without setting
 * anything itself. These read what each one draws.
 */
type Node = { type: unknown; props: Record<string, unknown> };

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const drawn = (node: Node) => {
  const style = node.props.style;
  return flat(
    typeof style === "function"
      ? (style as (state: { pressed: boolean }) => unknown)({ pressed: false })
      : style,
  );
};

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

const ANSWERS = [
  { value: "here", label: "Here" },
  { value: "late", label: "Late" },
] as const;

describe("one left edge", () => {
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

  it("a screen's title and its back button start there, and its last button ends there", async () => {
    await draw(<Header title="Calendar" />);
    expect(drawnValues("paddingHorizontal")[0]).toBe(size.screenInset);
    await draw(<Header title="Formal" lead="back" onLead={() => {}} />);
    expect(drawnValues("paddingHorizontal")[0]).toBe(size.screenInset);
    // No second inset for a header that leads with a button.
    expect(drawnValues("paddingLeft")).toEqual([]);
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

  it("a picker's value starts at it", async () => {
    await draw(
      <Picker
        label="Sort by"
        value="name"
        onChange={() => {}}
        options={[{ value: "name", label: "Name" }]}
      />,
    );
    expect(drawn(pressable("Sort by, Name")).paddingLeft).toBe(
      size.controlInset,
    );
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
    expect(drawnValues("paddingHorizontal")[0]).toBe(size.controlInset);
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
          size="base"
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
        />
        <TextField size="small" />
      </>,
    );
    expect(drawn(pressable("Save")).height).toBe(size.control);
    expect(drawn(byRole("radiogroup")).height).toBe(size.control);
    expect(drawn(hosts("TextInput")[0]!).height).toBe(size.control);
  });

  it("a segment has no height of its own: it fills the track", async () => {
    await draw(
      <ViewSwitch
        label="Calendar views"
        views={ANSWERS}
        value="here"
        onChange={() => {}}
      />,
    );
    expect(drawn(byRole("tablist")).height).toBe(size.controlLarge);
    expect(drawn(pressable("Here")).height).toBeUndefined();
    expect(drawn(pressable("Late")).height).toBeUndefined();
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
