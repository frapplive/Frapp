import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state, toast, hooks, fixtures } = await vi.hoisted(async () => {
  const fixtures = await import("@repo/hooks/roles-page-fixtures");
  const state = fixtures.rolesSpecState(() => vi.fn());
  const hooks = fixtures.rolesHookMocks(state, () => vi.fn());
  return { state, toast: vi.fn(), hooks, fixtures };
});

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
// The claim's own rules are `@repo/hooks/presidency-claim.spec.tsx`'s.
const presidency = vi.hoisted(() => ({ line: null as string | null }));
vi.mock("@repo/hooks/presidency-claim", () => ({
  usePresidencyClaim: () => ({
    needsPresident: presidency.line !== null,
    eligible: false,
    line: presidency.line,
    pending: false,
    claim: vi.fn(),
  }),
}));
// Taking a role from one holder (#7898 row 1) writes through this.
// It reads the member again first (`useTakeRole`), through `get`.
const memberRoles = vi.hoisted(() => ({
  update: vi.fn(),
  get: vi.fn(),
  /** Every other read, with no role email offered. */
  api: (path: string, ...options: unknown[]): unknown =>
    path === "/v1/roles/emails"
      ? Promise.resolve({ data: { offered: false, emails: [] } })
      : memberRoles.get(path, ...options),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateMemberRoles: () => ({
    mutateAsync: memberRoles.update,
    isPending: false,
  }),
}));
// The section reads and writes channels through these, at their own path;
// each write reads the channel again first, through `memberRoles.get`.
const channelApi = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  update: vi.fn(),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => ({ data: channelApi.rows }),
  useUpdateChannel: () => ({
    mutateAsync: channelApi.update,
    isPending: false,
  }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));

vi.mock("@repo/hooks", async () => ({
  FrappClientProvider: (
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")
  ).FrappClientProvider,
  useActiveChapterId: () => "c1",
  useChapterAccent: () => null,
  useIsPermissionHidden: () => () => false,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useChapterRoleColors: () => [],
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useViewerDisplayName: () => "Alex Rivera",
  useGroups: hooks["use-groups"].useGroups,
}));

// The shared roles hooks (`@repo/hooks/use-role-view` and the rest) import
// these modules directly, so the barrel's mock doesn't reach them.
vi.mock("@repo/hooks/use-groups", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-groups"],
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-roles"],
}));
vi.mock("@repo/hooks/use-role-tiers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...hooks["use-role-tiers"],
}));
vi.mock("@repo/hooks/roles-page", async (importOriginal) => {
  const { useRolesDataFrom } = await vi.importActual<
    typeof import("@repo/hooks/use-roles-data")
  >("@repo/hooks/use-roles-data");
  return fixtures.rolesPageMock(
    state,
    () => vi.fn(),
    await importOriginal(),
    useRolesDataFrom,
  );
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import { rolePreviewStore } from "@/lib/role-preview-store";
import { RolesPageScreen } from "@/frapp/settings/roles-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const channel = (
  id: string,
  name: string,
  who_can_see: string[] | null,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  type: who_can_see ? "ROLE_GATED" : "PUBLIC",
  who_can_see,
  ...extra,
});

/** A role's Channels on the phone (#5764), as web's. */
describe("the phone's role Channels", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    presidency.line = null;
    fixtures.seedRolesSpec(state, { groups: [] });
    for (const fn of fixtures.rolesSpecMutations(state)) {
      fn.mockResolvedValue({});
    }
    rolePreviewStore.stop();
    channelApi.rows = [
      channel("c-general", "general", null),
      channel("c-recruit", "recruitment", ["role:r-rec", "tier:t-exec"]),
      channel("c-rush", "rush-week", ["role:r-rec"]),
      channel("c-exec", "exec", ["tier:t-exec"]),
      channel("c-side", "side-project", null, { type: "PRIVATE" }),
    ];
    channelApi.update.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(
        <QueryClientProvider client={new QueryClient()}>
          <FrappClientProvider
            client={{ GET: memberRoles.api } as never}
            chapterId="c1"
          >
            <FrappUi>{screen}</FrappUi>
          </FrappClientProvider>
        </QueryClientProvider>,
      );
    });
    return tree!;
  };
  const named = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel === label,
    );
  const press = async (label: string) => {
    const node = named(label).find(
      (each) => typeof each.props.onPress === "function",
    );
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  /** The Add picker, by its placeholder: the shared `Picker`, used as-is. */
  const addPicker = () =>
    tree!.root.findAll(
      (node) =>
        node.props.placeholder === "Add a channel" &&
        typeof node.props.onChange === "function" &&
        Array.isArray(node.props.options),
    )[0];

  it("sits under Included in (#8816), as web's", async () => {
    await draw(<RolesPageScreen view="role" item="r-rec" />);
    const said = screenText(tree!);
    const order = ["Included in", "Points", "Channels", "rush-week"].map(
      (word) => said.indexOf(word),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("lists the channels the role sees in web's order and words", async () => {
    await draw(<RolesPageScreen view="role" item="r-rec" />);
    const said = screenText(tree!);
    const order = [
      "Can be @mentioned",
      "Channels",
      "recruitment",
      "rush-week",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).not.toContain("general");
    // rush-week names only this role: a lock, never Remove.
    expect(named("Remove Recruitment Chair from #rush-week")).toHaveLength(0);
    expect(
      named("Remove Recruitment Chair from #recruitment").length,
    ).toBeGreaterThan(0);
  });

  it("adds the role to a restricted channel from a fresh read", async () => {
    memberRoles.get.mockResolvedValue({
      data: { who_can_see: ["tier:t-exec", "group:g-fall"] },
      error: undefined,
    });
    await draw(<RolesPageScreen view="role" item="r-rec" />);
    const picker = addPicker();
    expect(
      (picker!.props.options as { label: string }[]).map((each) => each.label),
    ).toEqual(["exec"]);
    await act(async () => picker!.props.onChange("c-exec"));
    expect(memberRoles.get).toHaveBeenCalledWith("/v1/channels/{id}", {
      params: { path: { id: "c-exec" } },
    });
    expect(channelApi.update).toHaveBeenCalledWith({
      id: "c-exec",
      body: { who_can_see: ["tier:t-exec", "group:g-fall", "role:r-rec"] },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Recruitment Chair can see #exec",
      }),
    );
  });

  it("removes the role, keeping the rest of the list", async () => {
    memberRoles.get.mockResolvedValue({
      data: { who_can_see: ["role:r-rec", "tier:t-exec"] },
      error: undefined,
    });
    await draw(<RolesPageScreen view="role" item="r-rec" />);
    await press("Remove Recruitment Chair from #recruitment");
    expect(channelApi.update).toHaveBeenCalledWith({
      id: "c-recruit",
      body: { who_can_see: ["tier:t-exec"] },
    });
  });

  it("without channels:manage, the channels are facts under View only", async () => {
    state.permissions = ["members:view", "roles:manage"];
    await draw(<RolesPageScreen view="role" item="r-rec" />);
    const said = screenText(tree!);
    expect(said).toContain("recruitment");
    expect(said).toContain("View only");
    expect(named("Remove Recruitment Chair from #recruitment")).toHaveLength(0);
    expect(addPicker()).toBeUndefined();
  });

  it("lists the channels a role sees through its tier as facts", async () => {
    await draw(<RolesPageScreen view="role" item="r-vp" />);
    expect(screenText(tree!)).toContain("exec");
    expect(screenText(tree!)).toContain("Through its tier");
    expect(screenText(tree!)).not.toContain("Remove Vice President");
  });
});
