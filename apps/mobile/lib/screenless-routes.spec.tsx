import { act, create, type ReactTestRenderer } from "react-test-renderer";
import * as expoRouter from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PhotosRoute from "@/app/(app)/photos";
import PhotoAlbumRoute from "@/app/(app)/photo-album";

/**
 * The Photos routes registered ahead of their screens (#6263): until a screen
 * fills them in, a cold `frapp://photos` or a stale link must not leave a
 * member on an empty pushed screen, so each pops down to You. `dismissTo`,
 * never `replace`, which would stack a second tab navigator (`tasks.tsx`).
 */
describe("routes registered ahead of their screens", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["photos", PhotosRoute],
    ["photo-album", PhotoAlbumRoute],
  ])("%s pops down to You and draws nothing", (_name, Route) => {
    const router = vi.mocked(expoRouter.useRouter)();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<Route />);
    });
    expect(router.dismissTo).toHaveBeenCalledWith("/you");
    expect(router.replace).not.toHaveBeenCalled();
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  });
});
