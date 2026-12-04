import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ back: vi.fn() }) }));

import type { Insets } from "react-native";
import { size, text } from "@/frapp/theme";
import { flatStyle } from "@/test/flat-style";
import { Button, IconButton } from "@/frapp/ui/button";
import { Chip } from "@/frapp/ui/chip";
import { Header } from "@/frapp/ui/header";
import { PickerPill } from "@/frapp/ui/picker";
import { FrappUi } from "@/frapp/ui/provider";
import { LinkButton, SectionHeader } from "@/frapp/ui/section-header";

/**
 * Every control answers a touch across at least 44 points, by its size or
 * its `hitSlop`, without growing what is drawn (review checklist P7.5,
 * #6674). These add what each one draws to the reach its press is given.
 */
type Node = { type: unknown; props: Record<string, unknown> };

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
};
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const press = (label: string) =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  ) as Node;

function slop(node: Node): Required<Insets> {
  const given = node.props.hitSlop as Insets | number | undefined;
  const all = typeof given === "number" ? given : 0;
  const sides = typeof given === "object" && given ? given : {};
  return {
    top: sides.top ?? all,
    bottom: sides.bottom ?? all,
    left: sides.left ?? all,
    right: sides.right ?? all,
  };
}

/** How tall a touch it answers: its drawn height and the reach above and below. */
function reachDown(node: Node, drawn?: number): number {
  const height = drawn ?? (flatStyle(node.props.style).height as number);
  const { top, bottom } = slop(node);
  return height + top + bottom;
}

/** How wide, for a control drawn narrower than a fingertip. */
function reachAcross(node: Node, drawn?: number): number {
  const width = drawn ?? (flatStyle(node.props.style).width as number);
  const { left, right } = slop(node);
  return width + left + right;
}

const lineOf = (role: "label" | "meta") => text(role).lineHeight as number;

describe("every control answers a touch across 44 points", () => {
  it("a small button, worded or a symbol", async () => {
    await draw(
      <>
        <Button label="Discard" size="small" onPress={() => {}} />
        <IconButton
          symbol="more"
          label="More"
          size="small"
          onPress={() => {}}
        />
      </>,
    );
    expect(reachDown(press("Discard"))).toBeGreaterThanOrEqual(size.touch);
    expect(reachDown(press("More"))).toBeGreaterThanOrEqual(size.touch);
    expect(reachAcross(press("More"))).toBeGreaterThanOrEqual(size.touch);
  });

  it("a picker's pill, at either size", async () => {
    await draw(
      <>
        <PickerPill shown="Newest" label="Sort by" onPress={() => {}} />
        <PickerPill
          shown={null}
          placeholder="Add a time"
          label="Starts"
          size="small"
          onPress={() => {}}
        />
      </>,
    );
    expect(reachDown(press("Sort by, Newest"))).toBeGreaterThanOrEqual(
      size.touch,
    );
    expect(reachDown(press("Starts, Add a time"))).toBeGreaterThanOrEqual(
      size.touch,
    );
  });

  it("a chip that toggles, and a picked chip's remove symbol", async () => {
    await draw(
      <>
        <Chip label="Unread" onPress={() => {}} />
        <Chip
          label="Maya Kim"
          onRemove={() => {}}
          removeLabel="Remove Maya Kim"
        />
      </>,
    );
    expect(reachDown(press("Unread"), size.chip)).toBeGreaterThanOrEqual(
      size.touch,
    );
    const remove = press("Remove Maya Kim");
    expect(reachDown(remove)).toBeGreaterThanOrEqual(size.touch);
    expect(reachAcross(remove)).toBeGreaterThanOrEqual(size.touch);
  });

  it("a section's fold is a button that says whether it is open", async () => {
    await draw(<SectionHeader title="Done" folded onFoldedChange={() => {}} />);
    const fold = press("Done");
    expect(fold.props.accessibilityRole).toBe("button");
    expect(fold.props.accessibilityState).toEqual({ expanded: false });
    expect(reachDown(fold, lineOf("label"))).toBeGreaterThanOrEqual(size.touch);
  });

  it("a link in a section header, in either type role", async () => {
    await draw(
      <>
        <LinkButton label="Add people" onPress={() => {}} />
        <LinkButton label="Mark all read" size="meta" onPress={() => {}} />
      </>,
    );
    expect(
      reachDown(press("Add people"), lineOf("label")),
    ).toBeGreaterThanOrEqual(size.touch);
    expect(
      reachDown(press("Mark all read"), lineOf("meta")),
    ).toBeGreaterThanOrEqual(size.touch);
  });

  it("the header title's chevron", async () => {
    await draw(
      <Header
        title="Spring formal"
        titleLabel="Change event"
        onTitle={() => {}}
      />,
    );
    const chevron = press("Change event");
    expect(reachDown(chevron, size.iconSmall)).toBeGreaterThanOrEqual(
      size.touch,
    );
    expect(reachAcross(chevron, size.iconSmall)).toBeGreaterThanOrEqual(
      size.touch,
    );
  });
});
