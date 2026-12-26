import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ExpoRouter from "expo-router";
import { SHELL_PATHS, TABS } from "./places";
import { useBarNav, useShellNav } from "./use-shell-nav";

const { __refocus } = ExpoRouter as unknown as { __refocus: () => void };

describe("how the shell opens a path", () => {
  let tree: ReactTestRenderer | undefined;
  let open: (path: string) => void = () => {};
  const router = vi.mocked(ExpoRouter.useRouter)();
  const pushed = () => vi.mocked(router.push).mock.calls.map(([to]) => to);

  function FromScreen() {
    open = useShellNav();
    return null;
  }
  function FromBar({ screen }: { screen: string | null }) {
    open = useBarNav(screen);
    return null;
  }
  const draw = (ui: React.ReactElement) =>
    act(() => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    vi.useRealTimers();
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("goes down to a tab, with or without the view it opens on, and pushes the rest", () => {
    draw(<FromScreen />);
    open(TABS.calendar.path);
    open(`${TABS.calendar.path}?view=tasks`);
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([
      [TABS.calendar.path],
      [`${TABS.calendar.path}?view=tasks`],
    ]);
    expect(router.push).not.toHaveBeenCalled();
    open(SHELL_PATHS.suggestions);
    expect(pushed()).toEqual([SHELL_PATHS.suggestions]);
  });

  it("pushes one screen for a double tap, and again once the screen is back", () => {
    draw(<FromScreen />);
    open(SHELL_PATHS.suggestions);
    open(SHELL_PATHS.suggestions);
    expect(pushed()).toHaveLength(1);
    act(() => __refocus());
    open(SHELL_PATHS.suggestions);
    expect(pushed()).toHaveLength(2);
  });

  it("pushes one screen for a double tap in the bar, and again over the page it opened", () => {
    draw(<FromBar screen="chat" />);
    open(SHELL_PATHS.suggestions);
    draw(<FromBar screen="chat" />);
    open(SHELL_PATHS.suggestions);
    expect(pushed()).toHaveLength(1);
    draw(<FromBar screen="suggestions" />);
    open(SHELL_PATHS.whatsNew);
    expect(pushed()).toEqual([SHELL_PATHS.suggestions, SHELL_PATHS.whatsNew]);
  });

  it("opens again once the bar is back from a screen without it", () => {
    draw(<FromBar screen="chat" />);
    open("/channel?id=1");
    draw(<FromBar screen={null} />);
    open("/channel?id=2");
    expect(pushed()).toEqual(["/channel?id=1"]);
    draw(<FromBar screen="chat" />);
    open("/channel?id=2");
    expect(pushed()).toEqual(["/channel?id=1", "/channel?id=2"]);
  });

  // Resources keeps one screen a folder (`getId`), so opening Resources from
  // the bar while on it brings no new screen, and the bar must not go dead.
  it("still opens the next page after the one pressed was already in front", () => {
    vi.useFakeTimers();
    draw(<FromBar screen="resources" />);
    open("/resources");
    act(() => void vi.advanceTimersByTime(5000));
    open(SHELL_PATHS.suggestions);
    expect(pushed()).toEqual(["/resources", SHELL_PATHS.suggestions]);
  });
});
