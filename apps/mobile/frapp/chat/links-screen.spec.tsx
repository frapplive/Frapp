import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINKS_PANE_WORDS } from "@repo/validation";

/**
 * A channel's Links on the phone (#7871), web's `links-pane.tsx`: the rows
 * are `@repo/hooks/chat-lists`', so these pin what the screen draws and
 * what a press does.
 */
const state = vi.hoisted(() => ({
  links: undefined as unknown[] | undefined,
  markDone: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => {
  const read = (data: unknown) => ({
    data,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  });
  return {
    useChannelLinks: () => read(state.links),
    useSetActivityLinkState: () => ({ mutate: state.markDone }),
    useClearActivityLinkState: () => ({ mutate: state.clear }),
    useChapterAccent: () => null,
  };
});

import { LinksScreen } from "@/frapp/chat/links-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

describe("a channel's Links on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.links = undefined;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
  };
  const press = async (label: string) => {
    const target = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    )[0];
    if (!target) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => target.props.onPress());
  };

  it("lists a channel's Links and marks one done", async () => {
    state.links = [
      {
        id: "l1",
        url: "https://forms.example/rush",
        title: "Rush sign-up",
        host: "forms.example",
        posted_by_name: "Jordan Hale",
        posted_at: "2026-11-21T18:00:00Z",
        state: null,
      },
    ];
    await draw(<LinksScreen channelId="c1" />);
    expect(screenText(tree!)).toContain("Rush sign-up");
    await press(LINKS_PANE_WORDS.markDone);
    expect(state.markDone).toHaveBeenCalledWith("l1");
  });
});
