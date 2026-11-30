/** @vitest-environment jsdom */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { FrappThemeProvider } from "@/lib/theme";

/**
 * The name sheet's rename half (#6263): `initialName` opens it on the
 * current name with the commit off until the name changes, and `onClosed`
 * tells the host it closed, so the album screens can mount it again for the
 * next Rename.
 */

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#DDB844" }),
}));
vi.mock("@/lib/haptics", () => ({ successHaptic: vi.fn() }));

import { NameSheet } from "./name-sheet";

function render(props: {
  initialName?: string;
  onClosed?: () => void;
  onSubmit?: (name: string) => Promise<string | null>;
}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <NameSheet
          title="Rename"
          submitLabel="Rename"
          placeholder="Album title"
          fieldLabel="Album title"
          maxLength={80}
          onSubmit={props.onSubmit ?? (async () => null)}
          initialName={props.initialName}
          onClosed={props.onClosed}
        />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const field = (tree: ReactTestRenderer) =>
  tree.root.find(
    (node) =>
      node.props.accessibilityLabel === "Album title" &&
      typeof node.props.onChangeText === "function",
  );
const commit = (tree: ReactTestRenderer) =>
  tree.root.find(
    (node) => node.props.label === "Rename" && typeof node.type === "function",
  );

describe("NameSheet as a rename (#6263)", () => {
  it("opens on the current name with the commit off until it changes", () => {
    const tree = render({ initialName: "Spring formal" });
    expect(field(tree).props.value).toBe("Spring formal");
    expect(commit(tree).props.disabled).toBe(true);
    // Only spaces around it is still the same name.
    act(() => field(tree).props.onChangeText(" Spring formal "));
    expect(commit(tree).props.disabled).toBe(true);
    act(() => field(tree).props.onChangeText("Spring formal 2026"));
    expect(commit(tree).props.disabled).toBe(false);
    act(() => tree.unmount());
  });

  it("sends the new name, never the unchanged one", async () => {
    const onSubmit = vi.fn(async () => null);
    const tree = render({ initialName: "Spring formal", onSubmit });
    await act(async () => commit(tree).props.onPress());
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => field(tree).props.onChangeText("Spring formal 2026"));
    await act(async () => commit(tree).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith("Spring formal 2026");
    act(() => tree.unmount());
  });

  it("tells its host once it has closed", () => {
    const onClosed = vi.fn();
    const tree = render({ initialName: "Spring formal", onClosed });
    expect(onClosed).not.toHaveBeenCalled();
    const modal = tree.root.find(
      (node) => (node.type as unknown) === "BottomSheetModal",
    );
    act(() => modal.props.onDismiss());
    expect(onClosed).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
