/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLASS_MENTION_COPY } from "@repo/validation";

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, PURPLE_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(PURPLE_BRANDING);
});

const h = vi.hoisted(() => ({
  groups: [] as unknown[],
  mutateAsync: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    classMentionLists: actual.classMentionLists,
    pledgeClassGroup: actual.pledgeClassGroup,
    useGroups: () => ({ data: h.groups }),
    useSetGroupMentionable: () => ({
      mutateAsync: h.mutateAsync,
      isPending: false,
    }),
  };
});

import { FrappThemeProvider } from "@/lib/theme";
import { ClassMentionLists, ClassMentionSwitch } from "./class-mention";

/**
 * Who may `@` a pledge class, class year or major (#6317): the switches save
 * on the flip for `roles:manage`, and read greyed for anyone else, as web's
 * do.
 */

function group(
  id: string,
  name: string,
  kind: "pledge_class" | "class_year" | "major",
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    name,
    kind,
    mentionable: true,
    member_ids: ["u1"],
    pledge_class_id: null,
    ...extra,
  };
}

function render(node: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{node}</FrappThemeProvider>);
  });
  return tree;
}

function switchNamed(tree: ReactTestRenderer, label: string) {
  return tree.root.find(
    (node) =>
      (node.type as unknown) === "Switch" &&
      node.props.accessibilityLabel === label,
  );
}

beforeEach(() => {
  h.mutateAsync.mockReset().mockResolvedValue({});
  h.groups = [
    group("gp", "Alpha", "pledge_class", { pledge_class_id: "pc-1" }),
    group("gy", "Class of 2027", "class_year"),
    group("gm", "Economics", "major"),
  ];
});

describe("ClassMentionSwitch", () => {
  it("flips a pledge class's switch for roles:manage", () => {
    const tree = render(<ClassMentionSwitch pledgeClassId="pc-1" canManage />);
    const toggle = switchNamed(tree, CLASS_MENTION_COPY.pledgeClass);
    expect(toggle.props.disabled).toBe(false);
    act(() => toggle.props.onValueChange(false));
    expect(h.mutateAsync).toHaveBeenCalledWith({
      id: "gp",
      mentionable: false,
    });
  });

  it("greys it out without roles:manage", () => {
    const tree = render(
      <ClassMentionSwitch pledgeClassId="pc-1" canManage={false} />,
    );
    expect(
      switchNamed(tree, CLASS_MENTION_COPY.pledgeClass).props.disabled,
    ).toBe(true);
  });
});

describe("ClassMentionLists", () => {
  it("greys every class year's and major's switch without roles:manage", () => {
    const tree = render(<ClassMentionLists canManage={false} />);
    for (const name of ["Class of 2027", "Economics"]) {
      expect(
        switchNamed(tree, CLASS_MENTION_COPY.switchLabel(name)).props.disabled,
      ).toBe(true);
    }
  });

  it("lets roles:manage flip them", () => {
    const tree = render(<ClassMentionLists canManage />);
    const toggle = switchNamed(
      tree,
      CLASS_MENTION_COPY.switchLabel("Economics"),
    );
    expect(toggle.props.disabled).toBe(false);
    act(() => toggle.props.onValueChange(false));
    expect(h.mutateAsync).toHaveBeenCalledWith({
      id: "gm",
      mentionable: false,
    });
  });
});
