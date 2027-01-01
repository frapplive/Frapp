import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { SavedField } from "@/frapp/settings/saved-field";
import { size } from "@repo/theme/phone";
import { EdgeTaken } from "@repo/ui/phone/edge";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";

/** A promise this spec settles when it chooses. */
function held<T>() {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe("the phone's SavedField", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (field: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{field}</FrappUi>);
    });
  };
  const input = () =>
    tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        (node.props.accessibilityLabel === "Name" ||
          node.props.accessibilityLabel.startsWith("Name, ")),
    );
  const type = async (next: string) =>
    act(async () => input().props.onChangeText(next));
  const saidSaved = () =>
    tree!.root.findAll((node) => node.props.accessibilityLabel === "Saved")
      .length > 0;

  it("saves once when Done is pressed and the field then blurs, and says Saved", async () => {
    const onSave = vi.fn(async () => true as const);
    await draw(<SavedField label="Name" value="Alpha" onSave={onSave} />);
    await type("Beta");
    await act(async () => {
      input().props.onSubmitEditing();
      input().props.onBlur();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("Beta", "Alpha");
    expect(saidSaved()).toBe(true);
    // Until the stored value catches up, the field keeps what it stored.
    expect(input().props.value).toBe("Beta");
  });

  it.each([false, true])(
    "stands at the screen's inset as a group does, and at a sheet's own edge (locked: %s)",
    async (locked) => {
      const field = (
        <SavedField
          label="Name"
          value="Alpha"
          locked={locked}
          onSave={async () => true as const}
        />
      );
      const insets = () =>
        tree!.root
          .findAll((node) => typeof node.type === "string")
          .map((node) => flatStyle(node.props.style))
          .filter((style) => style?.paddingHorizontal === size.screenInset);
      await draw(field);
      expect(insets()).not.toHaveLength(0);
      const alone = insets().length;
      act(() => tree?.unmount());
      await draw(<EdgeTaken.Provider value>{field}</EdgeTaken.Provider>);
      expect(insets()).toHaveLength(alone - 1);
    },
  );

  it("puts the stored text back and says why when a save fails", async () => {
    const onSave = vi.fn(async () => "Couldn't save.");
    await draw(<SavedField label="Name" value="Alpha" onSave={onSave} />);
    await type("Beta");
    await act(async () => input().props.onBlur());
    expect(input().props.value).toBe("Alpha");
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't save.",
      }),
    );
    expect(saidSaved()).toBe(false);
  });

  it("says why a save failed though the field has closed since", async () => {
    const out = held<true | string>();
    await draw(
      <SavedField label="Name" value="Alpha" onSave={() => out.promise} />,
    );
    await type("Beta");
    await act(async () => input().props.onBlur());
    act(() => tree?.unmount());
    tree = undefined;
    await act(async () => out.settle("Couldn't save."));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: "Couldn't save." }),
    );
  });

  it("says what was wrong when it closes on something it couldn't send", async () => {
    said.toast.mockClear();
    await draw(
      <SavedField
        label="Name"
        value="Alpha"
        check={() => "At least 3"}
        onSave={async () => true as const}
      />,
    );
    await type("A");
    await act(async () => input().props.onBlur());
    expect(said.toast).not.toHaveBeenCalled();
    act(() => tree?.unmount());
    tree = undefined;
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: "At least 3" }),
    );
  });

  it("keeps what is typed while a save is out, and sends it once that lands", async () => {
    const first = held<true>();
    const onSave = vi
      .fn<(next: string) => Promise<true | string>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(true);
    await draw(<SavedField label="Name" value="Alpha" onSave={onSave} />);
    await type("Beta");
    await act(async () => input().props.onSubmitEditing());
    await type("Beta Two");
    await act(async () => input().props.onBlur());
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => first.settle(true));
    expect(input().props.value).toBe("Beta Two");
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith("Beta Two", "Beta");
  });

  it("puts a required name back when it is left blank, sending nothing", async () => {
    const onSave = vi.fn(async () => true as const);
    await draw(
      <SavedField label="Name" value="Alpha" required onSave={onSave} />,
    );
    await type("   ");
    await act(async () => input().props.onBlur());
    expect(onSave).not.toHaveBeenCalled();
    expect(input().props.value).toBe("Alpha");
  });

  it("says what check finds before sending, and keeps what was typed", async () => {
    const onSave = vi.fn(async () => true as const);
    await draw(
      <SavedField
        label="Name"
        value="10"
        accept={(next) => /^\d*$/.test(next)}
        check={(next) => (next === "0" ? "At least 1" : null)}
        onSave={onSave}
      />,
    );
    await type("4a");
    expect(input().props.value).toBe("10");
    await type("0");
    await act(async () => input().props.onBlur());
    expect(onSave).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("At least 1");
    expect(input().props.value).toBe("0");
  });
});
