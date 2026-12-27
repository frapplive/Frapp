import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Roles as one list of ticks (#8284), which a member's Roles sheet and
 * Profile's Pick your roles both draw: the find line past eight, a lock on
 * a role out of reach, and a tick handed back with the row.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { MEMBER_ROLES_WORDS } from "@repo/hooks/member-roles";
import { RoleTicks, type RoleTick } from "@/frapp/directory/role-ticks";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { SearchField } from "@repo/ui/phone/field";
import { FrappUi } from "@/frapp/ui/provider";

let tree: ReactTestRenderer | undefined;
const roles = (count: number): RoleTick[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `r${index}`,
    name: index === 0 ? "Philanthropy chair" : `Committee ${index}`,
    held: index === 1,
    disabled: false,
  }));
const draw = async (
  rows: RoleTick[],
  onToggle: (row: RoleTick, next: boolean) => void = vi.fn(),
) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <RoleTicks rows={rows} onToggle={onToggle} />
      </FrappUi>,
    );
  });
};
const names = () =>
  tree!.root.findAllByType(Checkbox).map((box) => box.props.children as string);

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a list of role ticks", () => {
  it("shows eight roles with no find line", async () => {
    await draw(roles(8));
    expect(tree!.root.findAllByType(SearchField)).toHaveLength(0);
    expect(names()).toHaveLength(8);
  });

  it("narrows past eight roles by what is typed", async () => {
    await draw(roles(12));
    const find = tree!.root.findByType(SearchField);
    expect(find.props.placeholder).toBe(MEMBER_ROLES_WORDS.find);
    await act(async () => find.props.onChange("phil"));
    expect(names()).toEqual(["Philanthropy chair"]);
  });

  it("draws a held role out of reach with a lock, not a tick", async () => {
    await draw([
      { id: "p", name: "President", held: true, locked: true, disabled: false },
      ...roles(2),
    ]);
    expect(
      tree!.root.findAll((node) => node.props.testID === "role-locked"),
    ).toHaveLength(1);
    expect(names()).not.toContain("President");
  });

  it("hands back the row and its new tick", async () => {
    const onToggle = vi.fn();
    const rows = roles(3);
    await draw(rows, onToggle);
    await act(async () =>
      tree!.root.findAllByType(Checkbox)[2]!.props.onCheckedChange(true),
    );
    expect(onToggle).toHaveBeenCalledWith(rows[2], true);
  });
});
