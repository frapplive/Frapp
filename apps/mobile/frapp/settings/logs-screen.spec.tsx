import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Entry = Record<string, unknown>;

const state = vi.hoisted(() => ({
  permissions: ["chapter-config:view", "members:view"] as string[],
  pages: [[]] as Entry[][] | undefined,
  failed: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  filters: [] as unknown[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/chapter-logs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterLogs: (filters: unknown) => {
    state.filters.push(filters);
    return {
      data: state.pages ? { pages: state.pages } : undefined,
      isError: state.failed,
      error: state.failed ? new TypeError("Failed to fetch") : null,
      isRefetching: false,
      hasNextPage: state.hasNextPage,
      isFetchingNextPage: false,
      fetchNextPage: state.fetchNextPage,
      refetch: state.refetch,
    };
  },
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterRoster: () => ({
    data: [
      { user_id: "u1", display_name: "Alex Kim" },
      { user_id: "u2", display_name: "Sam Rivera" },
    ],
  }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Alex Kim" : null),
  }),
}));

import { LogsScreen } from "@/frapp/settings/logs-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const entry = (id: string, at: Date): Entry => ({
  id,
  action: "role.created",
  actor_user_id: "u1",
  target_label: "Treasurer",
  diff: {},
  created_at: at.toISOString(),
});

/** Settings › Chapter › Logs on the phone (3F10, #7452). */
describe("the phone's Chapter › Logs", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["chapter-config:view", "members:view"];
    state.pages = [[entry("e1", new Date())]];
    state.failed = false;
    state.hasNextPage = false;
    state.filters = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <LogsScreen />
        </FrappUi>,
      );
    });
  };
  const pressable = (label: string) =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) =>
        String(node.props.accessibilityLabel ?? "").startsWith(label),
      );

  it("draws the change under its day, who first", async () => {
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Today");
    expect(said).toMatch(/Alex Kim .*Treasurer/);
  });

  it("filters by a person and shows it as a chip", async () => {
    await draw();
    await act(async () => pressable("Filter")!.props.onPress());
    await act(async () => pressable("Person")!.props.onPress());
    await act(async () => pressable("Sam Rivera")!.props.onPress());
    expect(state.filters.at(-1)).toMatchObject({ person: "u2" });
    expect(screenText(tree!)).toContain("Person: Sam Rivera");
  });

  it("shows older entries on asking", async () => {
    state.hasNextPage = true;
    await draw();
    await act(async () => pressable("Show older")!.props.onPress());
    expect(state.fetchNextPage).toHaveBeenCalled();
  });

  it("says when nothing is logged, and when it fails", async () => {
    state.pages = [[]];
    await draw();
    expect(screenText(tree!)).toContain("Nothing has been logged yet.");
    act(() => tree?.unmount());
    state.pages = undefined;
    state.failed = true;
    await draw();
    expect(screenText(tree!)).toContain("Couldn't load the logs.");
  });

  it("is closed to a role without the route's two permissions", async () => {
    state.permissions = ["members:view"];
    await draw();
    expect(screenText(tree!)).toContain(
      "Your role can't read the chapter's logs.",
    );
  });
});
