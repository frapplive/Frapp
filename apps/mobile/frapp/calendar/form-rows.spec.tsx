import { createRef } from "react";
import type { TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { fieldRowStacks, PickRow, TypeRow } from "./form-rows";
import { whenRowWords } from "./when-row";

// A Sunday afternoon on this device's clock, so it reads the same in any zone.
const sunday = new Date(2026, 11, 13, 15, 0);

describe("a form row's name never gives way (#7976)", () => {
  it("keeps a short value beside its name", () => {
    expect(fieldRowStacks({ row: 320, name: 36, value: 140 })).toBe(false);
  });

  it("moves a value too long to sit beside its name under it, never cutting the name", () => {
    // Paul's "D": Due beside "Friday, December 18" and a time on a phone.
    expect(fieldRowStacks({ row: 300, name: 36, value: 250 })).toBe(true);
  });

  it("stacks nothing before the row is measured", () => {
    expect(fieldRowStacks({ row: 0, name: 36, value: 250 })).toBe(false);
  });
});

describe("a pick row's bubble while its row moves (#8816)", () => {
  it("goes where the row went, and stays put while nothing moved", async () => {
    const box = { x: 0, y: 100, width: 390, height: 50 };
    const measureInWindow = vi.fn(
      (tell: (x: number, y: number, w: number, h: number) => void) =>
        tell(box.x, box.y, box.width, box.height),
    );
    let tree: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <PickRow title="Not invited" value="Alumni">
          {null}
        </PickRow>,
        { createNodeMock: () => ({ measureInWindow }) },
      );
    });
    const at = () =>
      tree.root.find((node) => node.props.wide === true && "at" in node.props)
        .props.at;
    const row = () =>
      tree.root.find(
        (node) =>
          node.props.collapsable === false &&
          typeof node.props.onLayout === "function",
      );
    // Laid out while closed, it opens nothing.
    await act(async () => row().props.onLayout());
    expect(at()).toBeNull();
    await act(async () =>
      tree.root
        .find((node) => node.props.accessibilityLabel === "Not invited, Alumni")
        .props.onPress(),
    );
    const opened = at();
    expect(opened).toMatchObject({ y: 100 });
    await act(async () => row().props.onLayout());
    expect(at()).toBe(opened);
    // Who above it took a second line.
    box.y = 124;
    await act(async () => row().props.onLayout());
    expect(at()).toMatchObject({ y: 124 });
  });
});

describe("a day and a time on a row, written out", () => {
  it("says Today, Tomorrow and the weekday within the week, then the date", () => {
    expect(whenRowWords("2026-12-13", "21:00", sunday)).toBe("Today, 9:00 PM");
    expect(whenRowWords("2026-12-14", null, sunday)).toBe("Tomorrow");
    expect(whenRowWords("2026-12-18", "18:30", sunday)).toBe("Friday, 6:30 PM");
    expect(whenRowWords("2026-12-25", null, sunday)).toBe("December 25");
  });

  it("says a time alone, and nothing while neither is picked", () => {
    expect(whenRowWords(null, "19:00", sunday)).toBe("7:00 PM");
    expect(whenRowWords(null, null, sunday)).toBeNull();
  });
});

describe("a type row's keyboard key", () => {
  const drawn = (row: React.ReactElement, handle: object | null = null) => {
    let tree: ReactTestRenderer | undefined;
    act(() => {
      tree = create(row, {
        createNodeMock: (element) =>
          (element.type as unknown) === "TextInput" ? handle : null,
      });
    });
    return tree!.root.findByType("TextInput" as never);
  };

  it("reads Done and closes the keyboard on a row with nothing after it", () => {
    const field = drawn(<TypeRow title="Where" value="" onChange={vi.fn()} />);
    expect(field.props.returnKeyType).toBe("done");
    expect(field.props.submitBehavior).toBeUndefined();
    expect(field.props.onSubmitEditing).toBeUndefined();
    expect(field.props.autoCapitalize).toBeUndefined();
  });

  it("reads Next, keeps the keyboard up and moves on, on a row that hands the cursor down (#8311)", () => {
    const onNext = vi.fn();
    const handle = { focus: vi.fn() };
    const fieldRef = createRef<TextInput>();
    const field = drawn(
      <TypeRow
        title="Organization"
        value=""
        onChange={vi.fn()}
        names
        fieldRef={fieldRef}
        onNext={onNext}
      />,
      handle,
    );
    expect(field.props.returnKeyType).toBe("next");
    expect(field.props.submitBehavior).toBe("submit");
    expect(field.props.autoCapitalize).toBe("words");
    act(() => field.props.onSubmitEditing());
    expect(onNext).toHaveBeenCalledTimes(1);
    // The form holds the field, to put the cursor in it from the row above.
    expect(fieldRef.current).toBe(handle);
  });

  it("leaves a long row's Return writing a new line", () => {
    const field = drawn(
      <TypeRow title="Details" value="" onChange={vi.fn()} long />,
    );
    expect(field.props.returnKeyType).toBe("default");
    expect(field.props.submitBehavior).toBeUndefined();
    expect(field.props.multiline).toBe(true);
  });
});
