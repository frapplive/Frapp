import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Forward's picker on the phone (#7028), as web's `forward-picker.spec`
 * (#6524): it asks only where. Which conversations it may offer and how the
 * search narrows them is `forward-destinations.spec.ts`'s; here, that it
 * lists them, that a pick is the commit, and that there is nothing to write
 * a note in.
 */
const page = vi.hoisted(() => ({
  channels: [] as unknown[],
  pending: false,
  failed: false,
  refetch: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
}));
// The list's reads, where the shared hook makes them
// (`@repo/hooks/use-forward-destinations`, #7062): the barrel's names don't
// reach a hook that imports its siblings by path.
vi.mock("@repo/hooks/use-chat", () => ({
  useChannels: () => ({
    data: page.failed ? undefined : page.channels,
    isPending: page.pending,
    isError: page.failed,
    error: page.failed
      ? Object.assign(new Error("no answer"), { status: 503 })
      : null,
    isFetching: false,
    refetch: page.refetch,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
} from "@repo/hooks/forward-destinations";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { ForwardPicker } from "./forward-picker";

describe("Forward to on the phone (#7028)", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    page.pending = false;
    page.failed = false;
    page.refetch = vi.fn();
    page.channels = [
      { id: "c1", name: "general", type: "PUBLIC" },
      { id: "c2", name: "rides", type: "PUBLIC" },
      { id: "c3", name: "announcements", type: "PUBLIC", can_post: false },
      { id: "c4", name: "chapter-audit", type: "PUBLIC", is_audit_log: true },
      { id: "d1", name: "", type: "DM", member_ids: ["u1", "u2"] },
      {
        id: "d2",
        name: "",
        type: "DM",
        member_ids: ["u1", "u3"],
        hidden: true,
      },
    ];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const open = async (shown = true) => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    await act(async () => {
      tree = create(
        <FrappUi>
          <ForwardPicker
            open={shown}
            viewerId="u1"
            onPick={onPick}
            onClose={onClose}
          />
        </FrappUi>,
      );
    });
    return { onPick, onClose };
  };
  const hosts = (match: (props: Record<string, unknown>) => boolean) =>
    tree!.root.findAll(
      (node) => typeof node.type === "string" && match(node.props),
    );
  /** The conversations offered, in order, as a screen reader names them. */
  const offered = () =>
    hosts(
      (props) =>
        props.accessibilityRole === "button" &&
        typeof props.accessibilityLabel === "string" &&
        typeof props.onPress === "function" &&
        (String(props.accessibilityLabel).startsWith("#") ||
          props.accessibilityLabel === "Maya Kim"),
    ).map((node) => node.props.accessibilityLabel as string);
  const fields = () =>
    hosts((props) => typeof props.onChangeText === "function");
  const type = async (words: string) =>
    act(async () => fields()[0]!.props.onChangeText(words));

  it("draws nothing while closed", async () => {
    await open(false);
    expect(screenText(tree!)).toBe("");
  });

  it("lists where the member can post, channels then people, and asks for nothing else", async () => {
    await open();
    expect(offered()).toEqual(["#general", "#rides", "Maya Kim"]);
    expect(screenText(tree!)).toContain(FORWARD_SHEET_TITLE);
    // A channel is drawn by its name beside its hash, as in the list.
    expect(screenText(tree!).split("\n")).toContain("rides");
    // Only the search to type in: the note is written in the composer.
    expect(fields()).toHaveLength(1);
    expect(fields()[0]!.props.accessibilityLabel).toBe(
      FORWARD_SEARCH_PLACEHOLDER,
    );
  });

  it("narrows as it is typed in by the shared rule, and says when nothing matches", async () => {
    await open();
    // A match inside a word, and a leading hash, as web's picker finds them.
    await type("ide");
    expect(offered()).toEqual(["#rides"]);
    await type("#gen");
    expect(offered()).toEqual(["#general"]);
    await type("zz");
    expect(offered()).toEqual([]);
    expect(screenText(tree!)).toContain(FORWARD_NO_MATCHES);
  });

  it("a pick is the commit: it closes and hands the conversation on", async () => {
    const { onPick, onClose } = await open();
    const [row] = hosts((props) => props.accessibilityLabel === "#rides");
    await act(async () => (row!.props.onPress as () => void)());
    expect(onClose).toHaveBeenCalledOnce();
    expect(onPick).toHaveBeenCalledWith({
      id: "c2",
      label: "#rides",
      direct: false,
    });
  });

  it("says so where there is nowhere to post", async () => {
    page.channels = [
      { id: "c3", name: "announcements", type: "PUBLIC", can_post: false },
    ];
    await open();
    expect(screenText(tree!)).toContain(FORWARD_NO_DESTINATIONS);
  });

  it("says nothing yet while the list is still being read", async () => {
    page.pending = true;
    page.channels = [];
    await open();
    expect(screenText(tree!)).not.toContain(FORWARD_NO_DESTINATIONS);
  });

  it("says the list couldn't be read, with a way to read it again, never that there is nowhere to post", async () => {
    page.failed = true;
    await open();
    expect(screenText(tree!)).not.toContain(FORWARD_NO_DESTINATIONS);
    const [retry] = hosts(
      (props) =>
        props.accessibilityLabel === ERROR_CARD_WORDS.retry &&
        typeof props.onPress === "function",
    );
    await act(async () => (retry!.props.onPress as () => void)());
    expect(page.refetch).toHaveBeenCalledOnce();
  });
});
