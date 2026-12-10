import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  offline: false,
  permissions: ["*"] as string[],
  viewer: "u-alex",
  rolesFailed: false,
  rolesPending: false,
  roles: [] as Record<string, unknown>[],
  tiers: [] as Record<string, unknown>[],
  members: [] as Record<string, unknown>[],
  groups: [] as Record<string, unknown>[],
  updateRole: vi.fn(),
  updateTier: vi.fn(),
  deleteRole: vi.fn(),
  deleteTier: vi.fn(),
  createRole: vi.fn(),
  createTier: vi.fn(),
  setGroup: vi.fn(),
  transfer: vi.fn(),
  refetch: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", () => ({ toast }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));

const mutation = (fn: ReturnType<typeof vi.fn>) => ({
  mutateAsync: fn,
  isPending: false,
});

vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useIsPermissionHidden: () => () => false,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useUpdateRole: () => mutation(state.updateRole),
  useUpdateRoleTier: () => mutation(state.updateTier),
  useReorderRoleTiers: () => mutation(vi.fn()),
  useDeleteRole: () => mutation(state.deleteRole),
  useDeleteRoleTier: () => mutation(state.deleteTier),
  useCreateRole: () => mutation(state.createRole),
  useCreateRoleTier: () => mutation(state.createTier),
  useSetGroupMentionable: () => mutation(state.setGroup),
  useTransferPresidency: () => mutation(state.transfer),
  useChapterRoleColors: () => [],
  useViewerDisplayName: () => "Alex Rivera",
  useGroups: () => ({ data: state.groups, isPending: false, refetch: vi.fn() }),
}));

// The tier and role pages' toggles (`@repo/hooks/use-who-can`) import these
// modules directly, so mocking the barrel doesn't reach them.
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useUpdateRole: () => mutation(state.updateRole),
}));
vi.mock("@repo/hooks/use-role-tiers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-role-tiers")>()),
  useUpdateRoleTier: () => mutation(state.updateTier),
}));

vi.mock("@repo/hooks/roles-page", async () => {
  const actual = await vi.importActual<typeof import("@repo/hooks/roles-page")>(
    "@repo/hooks/roles-page",
  );
  const { useRolesDataFrom } = await vi.importActual<
    typeof import("@repo/hooks/use-roles-data")
  >("@repo/hooks/use-roles-data");
  const query = (data: unknown, failed = false) => ({
    data: failed || state.rolesPending ? undefined : data,
    isPending: state.rolesPending,
    isError: failed,
    isSuccess: !failed && !state.rolesPending,
    error: failed ? { status: 503 } : null,
    refetch: state.refetch,
  });
  return {
    ...actual,
    useStepRole: () => ({
      canStep: () => false,
      step: vi.fn(),
      pending: false,
    }),
    useRolesPageData: () => {
      const membersQuery = query(state.members);
      const data = useRolesDataFrom({
        rolesQuery: query(state.roles, state.rolesFailed) as never,
        tiersQuery: query(state.tiers) as never,
        membersQuery: membersQuery as never,
        permissionsQuery: query({ permissions: state.permissions }) as never,
        viewerUserId: state.viewer,
        vocabulary: undefined,
      });
      return {
        ...data,
        membersQuery,
        holders: actual.roleHolderNames(state.members as never),
      };
    },
  };
});

import { RolesPageScreen } from "@/frapp/settings/roles-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const role = (
  id: string,
  name: string,
  tier: string | null,
  order: number,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  tier_id: tier,
  display_order: order,
  permissions: [],
  permission_overrides: {},
  color: null,
  is_system: false,
  system_key: null,
  mentionable: true,
  self_assignable: false,
  ...extra,
});

const member = (id: string, name: string, roles: string[]) => ({
  id: `m-${id}`,
  user_id: id,
  display_name: name,
  role_ids: roles,
});

/** Settings › Chapter › Roles and permissions on the phone (3F5, #7447). */
describe("the phone's Roles and permissions", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    state.offline = false;
    state.permissions = ["*"];
    state.viewer = "u-alex";
    state.rolesFailed = false;
    state.rolesPending = false;
    state.tiers = [
      {
        id: "t-exec",
        name: "Exec board",
        position: 1,
        permissions: ["events:create", "roles:manage"],
        mentionable: true,
      },
      {
        id: "t-chairs",
        name: "Chairs",
        position: 2,
        permissions: ["events:create"],
        mentionable: true,
      },
    ];
    state.roles = [
      role("r-pres", "President", "t-exec", 0, {
        permissions: ["*"],
        is_system: true,
        system_key: "PRESIDENT",
      }),
      role("r-vp", "Vice President", "t-exec", 1),
      role("r-rec", "Recruitment Chair", "t-chairs", 0, {
        permissions: ["events:create", "members:view"],
        permission_overrides: { "members:view": true },
      }),
      role("r-stew", "Stewardship Chair", "t-chairs", 1),
      role("r-soc", "Social Chair", "t-chairs", 2),
      role("r-phil", "Philanthropy Chair", "t-chairs", 3),
    ];
    state.members = [
      member("u-alex", "Alex Rivera", ["r-pres"]),
      member("u-jordan", "Jordan Lee", ["r-vp", "r-rec"]),
      member("u-casey", "Casey Park", ["r-rec"]),
    ];
    state.groups = [
      {
        id: "g-2",
        kind: "major",
        name: "Biology",
        mentionable: false,
        member_ids: ["u-jordan"],
      },
    ];
    for (const fn of [
      state.updateRole,
      state.updateTier,
      state.deleteRole,
      state.deleteTier,
      state.createRole,
      state.createTier,
      state.setGroup,
      state.transfer,
    ]) {
      fn.mockResolvedValue({});
    }
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const named = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.accessibilityLabel === "string" &&
        (node.props.accessibilityLabel === label ||
          node.props.accessibilityLabel.startsWith(`${label}, `)),
    );
  const press = async (label: string) => {
    const node = named(label).find(
      (each) => typeof each.props.onPress === "function",
    );
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const flip = async (label: string, next: boolean) => {
    const node = tree!.root.find(
      (each) =>
        each.props.accessibilityLabel === label &&
        typeof each.props.onValueChange === "function",
    );
    await act(async () => node.props.onValueChange(next));
  };
  const switchOf = (label: string) =>
    tree!.root.find(
      (each) =>
        each.props.accessibilityLabel === label &&
        typeof each.props.onValueChange === "function",
    );

  it("draws web's groups in web's order, with counts and holders", async () => {
    await draw(<RolesPageScreen />);
    const said = screenText(tree!);
    const order = [
      "Exec board",
      "Add role",
      "Permissions",
      "2 on",
      "President",
      "Alex Rivera",
      "Chairs",
      "Recruitment Chair",
      "2 more",
      "Add a tier",
      "Groups",
      "Transfer presidency",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said).not.toContain("Social Chair");
    await press("2 more");
    expect(screenText(tree!)).toContain("Social Chair");
  });

  it("opens a tier and a role as screens of their own", async () => {
    await draw(<RolesPageScreen />);
    await press("Recruitment Chair");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=roles&view=role&item=r-rec",
    );
    await draw(<RolesPageScreen />);
    const permissionRows = named("Permissions").filter(
      (each) => typeof each.props.onPress === "function",
    );
    await act(async () => permissionRows[1]!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=roles&view=tier&item=t-chairs",
    );
  });

  it("draws loading in the list's shape, and a failed read with Try again", async () => {
    state.rolesPending = true;
    await draw(<RolesPageScreen />);
    expect(screenText(tree!)).not.toContain("Exec board");
    state.rolesPending = false;
    state.rolesFailed = true;
    await draw(<RolesPageScreen />);
    expect(screenText(tree!)).toContain("Couldn't load roles");
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
  });

  it("reads only for a viewer who can't manage roles", async () => {
    state.permissions = ["members:view"];
    state.viewer = "u-casey";
    await draw(<RolesPageScreen />);
    const said = screenText(tree!);
    expect(said).not.toContain("Add role");
    expect(said).not.toContain("Transfer presidency");
  });

  it("adds a role and opens it", async () => {
    state.createRole.mockResolvedValue({ id: "r-new" });
    await draw(<RolesPageScreen />);
    const links = named("Add role");
    await act(async () => links[1]!.props.onPress());
    const field = tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.autoFocus === true,
    );
    await act(async () => field.props.onChangeText("Rush Chair"));
    await press("Add");
    expect(state.createRole).toHaveBeenCalledWith({
      name: "Rush Chair",
      permissions: [],
      tier_id: "t-chairs",
    });
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=roles&view=role&item=r-new",
    );
  });

  describe("a tier", () => {
    it("draws web's rows and switches a permission for the whole tier", async () => {
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      const said = screenText(tree!);
      const order = ["Name", "Can be @mentioned", "Roles in this tier"].map(
        (word) => said.indexOf(word),
      );
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      await flip("Manage roles for Chairs", true);
      expect(state.updateTier).toHaveBeenCalledWith({
        id: "t-chairs",
        body: { permissions: ["events:create", "roles:manage"] },
      });
    });

    it("says a failed save and snaps back", async () => {
      state.updateTier.mockRejectedValue(new Error("nope"));
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      await flip("Manage roles for Chairs", true);
      expect(toast).toHaveBeenCalledWith({
        line: expect.stringMatching(/^Couldn't update Chairs\./),
      });
      expect(switchOf("Manage roles for Chairs").props.value).toBe(false);
    });

    it("greys a switch the viewer's role doesn't have, and says why", async () => {
      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      expect(switchOf("See chapter settings for Chairs").props.disabled).toBe(
        true,
      );
      expect(screenText(tree!)).toContain(
        "Locked · Your own role does not have this",
      );
    });

    it("holds every switch offline", async () => {
      state.offline = true;
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      expect(switchOf("Create events for Chairs").props.disabled).toBe(true);
    });

    it("says a tier that was deleted", async () => {
      await draw(<RolesPageScreen view="tier" item="t-gone" />);
      expect(screenText(tree!)).toContain("This tier was deleted");
    });
  });

  describe("a role", () => {
    it("draws web's rows and marks a permission set apart from its tier", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      const said = screenText(tree!);
      const order = [
        "Name",
        "Tier",
        "Color",
        "Members",
        "2",
        "Can be @mentioned",
        "Set for this role",
      ].map((word) => said.indexOf(word));
      expect(order.every((at) => at >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it("sets a permission apart from the tier", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Manage roles for Recruitment Chair");
      await press("On");
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { permission_overrides: { "roles:manage": true } },
      });
    });

    it("puts a permission back to the tier's answer", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("See the full directory for Recruitment Chair");
      const same = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.onPress === "function" &&
          String(node.props.accessibilityLabel).startsWith("Same as the tier"),
      )[0];
      if (!same) throw new Error("No Same as the tier to press");
      await act(async () => same.props.onPress());
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { permission_overrides: { "members:view": null } },
      });
    });

    it("says why On isn't offered for what the viewer's own role doesn't have", async () => {
      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      await draw(<RolesPageScreen view="role" item="r-stew" />);
      expect(screenText(tree!)).toContain("Your own role does not have this");
      await press("See chapter settings for Stewardship Chair");
      expect(named("Off").length).toBeGreaterThan(0);
      expect(named("On")).toEqual([]);
    });

    it("locks the President's role, which only moves by transfer", async () => {
      await draw(<RolesPageScreen view="role" item="r-pres" />);
      expect(screenText(tree!)).toMatch(
        /only moves through Transfer presidency/,
      );
      const control = named("Create events for President")[0];
      expect(control).toBeDefined();
      expect(
        control!.props.disabled ?? control!.props.accessibilityState?.disabled,
      ).toBe(true);
    });

    it("renames once on Done, not again on leaving, with a quiet check", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      const name = () =>
        tree!.root.find(
          (node) =>
            typeof node.props.onChangeText === "function" &&
            node.props.accessibilityLabel === "Name",
        );
      await act(async () => name().props.onChangeText("Rush Chair"));
      await act(async () => {
        name().props.onSubmitEditing();
        name().props.onBlur();
      });
      expect(state.updateRole).toHaveBeenCalledTimes(1);
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { name: "Rush Chair" },
      });
      expect(named("Saved").length).toBeGreaterThan(0);
    });

    it("saves the @mention switch at once", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await flip("Can be @mentioned", false);
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { mentionable: false },
      });
    });

    it("lists who holds it", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Members");
      const said = screenText(tree!);
      expect(said).toContain("Casey Park");
      expect(said).toContain("Jordan Lee");
    });

    it("says a role that was deleted", async () => {
      await draw(<RolesPageScreen view="role" item="r-gone" />);
      expect(screenText(tree!)).toContain("This role was deleted");
    });
  });

  it("switches who can @mention a group", async () => {
    await draw(<RolesPageScreen view="groups" />);
    expect(screenText(tree!)).toContain("Biology");
    await flip("Anyone can @mention Biology", true);
    expect(state.setGroup).toHaveBeenCalledWith({
      id: "g-2",
      mentionable: true,
    });
  });

  it("hands on the presidency after asking", async () => {
    await draw(<RolesPageScreen view="transfer" />);
    await press("Pick the new President");
    await press("Casey Park");
    expect(state.transfer).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Transfer presidency to Casey Park?");
    const confirms = named("Transfer presidency").filter(
      (node) => typeof node.props.onPress === "function",
    );
    await act(async () => confirms[confirms.length - 1]!.props.onPress());
    expect(state.transfer).toHaveBeenCalledWith({
      target_member_id: "m-u-casey",
    });
  });

  it("keeps Transfer presidency the President's", async () => {
    state.permissions = ["members:view", "roles:manage"];
    await draw(<RolesPageScreen view="transfer" />);
    expect(screenText(tree!)).toContain(
      "Only the President can hand on the presidency.",
    );
  });
});
