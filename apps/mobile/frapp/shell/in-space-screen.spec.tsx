import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  activeId: "c1" as string | null,
  select: vi.fn(),
  toast: vi.fn(),
  router: { replace: vi.fn(), push: vi.fn(), dismissTo: vi.fn() },
}));
vi.mock("expo-router", () => ({ useRouter: () => state.router }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useActiveChapterId: () => state.activeId,
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  errorToast: state.toast,
}));
vi.mock("../ui/screen", () => ({ Screen: () => null }));

import { InSpaceScreen } from "./in-space-screen";
import { HOME_PATH } from "./places";

describe("a link for one chapter, on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.activeId = "c1";
  });
  afterEach(() => act(() => tree?.unmount()));
  const open = (spaceId: string | null, to = "/task?id=t1") =>
    act(async () => {
      const screen = <InSpaceScreen spaceId={spaceId} to={to} />;
      if (tree) tree.update(screen);
      else tree = create(screen);
    });

  it.each([["c1"], [null]])(
    "opens at once in the chapter open: %s",
    async (id) => {
      tree = undefined;
      await open(id);
      expect(state.select).not.toHaveBeenCalled();
      expect(state.router.replace).toHaveBeenCalledWith("/task?id=t1");
    },
  );

  it("goes down to a tab, never a second set of tabs", async () => {
    tree = undefined;
    await open("c1", "/calendar");
    expect(state.router.dismissTo).toHaveBeenCalledWith("/calendar");
    expect(state.router.replace).not.toHaveBeenCalled();
  });

  it("switches, then opens over Home once the chapter is the open one", async () => {
    tree = undefined;
    state.select.mockResolvedValue(true);
    await open("c2");
    expect(state.select).toHaveBeenCalledWith("c2", expect.anything());
    // The token still names the chapter before.
    expect(state.router.push).not.toHaveBeenCalled();
    state.activeId = "c2";
    await open("c2");
    expect(state.router.dismissTo).toHaveBeenCalledWith(HOME_PATH);
    expect(state.router.push).toHaveBeenCalledWith("/task?id=t1");
    expect(state.router.replace).not.toHaveBeenCalled();
  });

  it.each([
    ["a chapter they left", true, 0],
    ["a switch that failed", false, 1],
  ])("stays in the chapter open for %s", async (_, refused, told) => {
    tree = undefined;
    state.select.mockImplementation(
      async (_id: string, options: { onRefused: () => void }) => {
        if (refused) options.onRefused();
        return false;
      },
    );
    await open("c2");
    expect(state.router.replace).toHaveBeenCalledWith("/task?id=t1");
    expect(state.toast).toHaveBeenCalledTimes(told);
  });
});
