/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { RolePreviewBar } from "@/frapp/shell/role-preview-bar";
import { FrappUi } from "@/frapp/ui/provider";
import { rolePreviewStore } from "@/lib/role-preview-store";
import { screenText } from "@/test/screen-text";

const PREVIEW = {
  chapterId: "c1",
  roleId: "r-rec",
  roleName: "Recruitment Chair",
  permissions: ["members:view"],
  returnTo: "/x/settings-page?page=roles&view=role&item=r-rec",
};

/** View as a role's bar on the phone (#7552), web's Role preview bar. */
describe("the phone's Viewing as bar", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePreviewBar />
        </FrappUi>,
      );
    });
    return tree!;
  };
  beforeEach(() => {
    vi.clearAllMocks();
    rolePreviewStore.stop();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    rolePreviewStore.stop();
  });

  it("draws nothing while no preview runs", async () => {
    await draw();
    expect(screenText(tree!)).toBe("");
  });

  it("names the role in web's words, and Exit goes back to the role", async () => {
    rolePreviewStore.start(PREVIEW);
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Viewing as Recruitment Chair");
    expect(said).toContain("Changes are off until you exit");
    const exit = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === "Exit preview" &&
        typeof node.props.onPress === "function",
    );
    await act(async () => exit.props.onPress());
    expect(rolePreviewStore.get()).toBeNull();
    expect(router.push).toHaveBeenCalledWith(PREVIEW.returnTo);
    expect(screenText(tree!)).toBe("");
  });
});
