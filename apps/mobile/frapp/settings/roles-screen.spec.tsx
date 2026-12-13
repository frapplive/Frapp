import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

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
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", () => ({ toast }));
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
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));

vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useIsPermissionHidden: () => () => false,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useChapterRoleColors: () => [],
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

import { PRESIDENCY_CLAIM_WORDS } from "@repo/validation";
import { RolesPageScreen } from "@/frapp/settings/roles-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Chapter › Roles and permissions on the phone (3F5, #7447). */
describe("the phone's Roles and permissions", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    presidency.line = null;
    fixtures.seedRolesSpec(state, {
      groups: [
        fixtures.roleGroupFixture("g-2", "major", "Biology", false, [
          "u-jordan",
        ]),
      ],
    });
    for (const fn of fixtures.rolesSpecMutations(state)) {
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

  it("opens on who can claim a vacant presidency, as web's page does (#7517)", async () => {
    await draw(<RolesPageScreen />);
    expect(screenText(tree!)).not.toContain(PRESIDENCY_CLAIM_WORDS.title);
    act(() => tree!.unmount());

    presidency.line = PRESIDENCY_CLAIM_WORDS.nobody;
    await draw(<RolesPageScreen />);
    let said = screenText(tree!);
    expect(said.indexOf(PRESIDENCY_CLAIM_WORDS.title)).toBe(
      said.indexOf("This chapter"),
    );
    expect(said.indexOf(PRESIDENCY_CLAIM_WORDS.title)).toBeLessThan(
      said.indexOf("Exec board"),
    );
    expect(said).toContain(
      "No eligible officer role was found. Contact Frapp support to resolve this.",
    );
    // The claim is the shell's pill, never a button here.
    expect(named(PRESIDENCY_CLAIM_WORDS.claim)).toHaveLength(0);
    act(() => tree!.unmount());

    presidency.line = PRESIDENCY_CLAIM_WORDS.checkFailed;
    await draw(<RolesPageScreen />);
    said = screenText(tree!);
    expect(said).toContain(
      "Couldn't check who can claim it. Retry in a moment.",
    );
  });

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
