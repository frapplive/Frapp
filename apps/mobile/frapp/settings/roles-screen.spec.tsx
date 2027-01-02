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
const memberRoles = vi.hoisted(() => ({ update: vi.fn(), get: vi.fn() }));
// The emails roles keep (#6598), through the real hooks.
const roleEmails = vi.hoisted(() => ({
  offered: false,
  emails: [] as Record<string, unknown>[],
  /** Nobody has read them yet, and what reading them comes to. */
  reading: null as Promise<unknown> | null,
  post: vi.fn(),
  remove: vi.fn(),
}));
/** The client every read and write not mocked above goes through. */
const api = {
  GET: (path: string, ...options: unknown[]): unknown =>
    path === "/v1/roles/emails"
      ? roleEmails.reading
      : memberRoles.get(path, ...options),
  POST: roleEmails.post,
  DELETE: roleEmails.remove,
};
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateMemberRoles: () => ({
    mutateAsync: memberRoles.update,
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
import {
  CONTROL_WORDS,
  EVERYONE_ROLE_SYSTEM_KEY,
  PRESIDENCY_CLAIM_WORDS,
} from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";
import { menuEntries } from "@/frapp/settings/roles-parts";
import { RolesPageScreen } from "@/frapp/settings/roles-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { roleEmailKeys } from "@repo/hooks/use-role-emails";
import { screenText } from "@/test/screen-text";

/** Settings › Chapter › Roles and permissions on the phone (3F5, #7447). */
describe("the phone's Roles and permissions", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    presidency.line = null;
    roleEmails.offered = false;
    roleEmails.emails = [];
    roleEmails.reading = null;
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
    rolePreviewStore.stop();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    const cache = new QueryClient();
    if (!roleEmails.reading) {
      const { offered, emails } = roleEmails;
      cache.setQueryData(roleEmailKeys.list("c1"), { offered, emails });
    }
    await act(async () => {
      tree = create(
        <QueryClientProvider client={cache}>
          <FrappClientProvider client={api as never} chapterId="c1">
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

  /** The line a role or a tier is typed on. */
  const lineNamed = (label: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onSubmitEditing === "function",
    );
  const type = async (label: string, words: string) => {
    await act(async () => lineNamed(label).props.onChangeText(words));
    await act(async () => lineNamed(label).props.onSubmitEditing());
  };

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
      "2 permissions",
      "President",
      "Alex Rivera",
      "Chairs",
      "1 permission",
      "Recruitment Chair",
      "Philanthropy Chair",
      "Groups",
      "Transfer presidency",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(lineNamed("Add a role to Chairs")).toBeDefined();
    expect(lineNamed("Add a tier")).toBeDefined();
  });

  it("folds a tier of more than six under N more, and opens it", async () => {
    state.roles = [
      ...state.roles,
      ...["Song Leader", "House Manager", "Historian"].map((name, index) =>
        fixtures.roleFixture(`r-more-${index}`, name, "t-chairs", 4 + index),
      ),
    ];
    await draw(<RolesPageScreen />);
    expect(screenText(tree!)).toContain("Song Leader");
    expect(screenText(tree!)).not.toContain("House Manager");
    await press("2 more");
    expect(screenText(tree!)).toContain("House Manager");
  });

  describe("a role's menu, on a long press", () => {
    const held = (name: string) =>
      named(name).find((node) => typeof node.props.onLongPress === "function");
    const hold = async (name: string) => {
      const row = held(name);
      if (!row) throw new Error("no long press on the row");
      await act(async () =>
        row.props.onLongPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
      );
    };

    it("moves a role to another tier through Move to", async () => {
      await draw(<RolesPageScreen />);
      await hold("Recruitment Chair");
      expect(named("Move up")).toHaveLength(0);
      await press("Move to");
      await press("Exec board");
      expect(state.updateRole).toHaveBeenCalledWith({
        id: "r-rec",
        body: { tier_id: "t-exec" },
      });
    });

    it("deletes a role only after asking", async () => {
      await draw(<RolesPageScreen />);
      await hold("Recruitment Chair");
      await press("Delete role");
      expect(state.deleteRole).not.toHaveBeenCalled();
      await press("Delete role");
      expect(state.deleteRole).toHaveBeenCalledWith("r-rec");
    });

    it("has none for a member, or on the President's role", async () => {
      await draw(<RolesPageScreen />);
      expect(held("President")).toBeUndefined();
      act(() => tree!.unmount());
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      await draw(<RolesPageScreen />);
      expect(held("Recruitment Chair")).toBeUndefined();
    });

    it("draws no ⋯ on a row: the role's own page has it", async () => {
      await draw(<RolesPageScreen />);
      expect(named("More for Recruitment Chair")).toHaveLength(0);
    });
  });

  it("opens a tier and a role as screens of their own", async () => {
    await draw(<RolesPageScreen />);
    await press("Recruitment Chair");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=roles&view=role&item=r-rec",
    );
    await draw(<RolesPageScreen />);
    await press("1 permission");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=roles&view=tier&item=t-chairs",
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
    expect(
      tree!.root.findAll(
        (node) => typeof node.props.onSubmitEditing === "function",
      ),
    ).toHaveLength(0);
    expect(said).not.toContain("Transfer presidency");
  });

  it("types a role into its tier, and opens it", async () => {
    state.createRole.mockResolvedValue({ id: "r-new" });
    await draw(<RolesPageScreen />);
    await type("Add a role to Chairs", " Song Leader ");
    expect(state.createRole).toHaveBeenCalledWith({
      name: "Song Leader",
      permissions: [],
      tier_id: "t-chairs",
    });
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=roles&view=role&item=r-new",
    );
  });

  it("keeps what was typed when it can't be added, and says so", async () => {
    state.createRole.mockRejectedValue(new Error("nope"));
    await draw(<RolesPageScreen />);
    await type("Add a role to Chairs", "Song Leader");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't add the role\./),
      }),
    );
    expect(lineNamed("Add a role to Chairs").props.value).toBe("Song Leader");
  });

  it("makes one typed under Non-chapter business one members can pick", async () => {
    await draw(<RolesPageScreen />);
    await type("Add a role to Non-chapter business", "Intramural soccer");
    expect(state.createRole).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Intramural soccer",
        self_assignable: true,
      }),
    );
  });

  it("types a tier", async () => {
    await draw(<RolesPageScreen />);
    await type("Add a tier", "Committees");
    expect(state.createTier).toHaveBeenCalledWith({
      name: "Committees",
      permissions: [],
    });
    expect(lineNamed("Add a tier").props.value).toBe("");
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

    it("unfolds its roles under the row, and says so", async () => {
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      const row = () => named("Roles in this tier")[0]!;
      expect(row().props.accessibilityState.expanded).toBe(false);
      await press("Roles in this tier");
      expect(row().props.accessibilityState.expanded).toBe(true);
      expect(screenText(tree!)).toContain("Recruitment Chair");
    });

    it("says a failed save and snaps back", async () => {
      state.updateTier.mockRejectedValue(new Error("nope"));
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      await flip("Manage roles for Chairs", true);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't update Chairs\./),
        }),
      );
      expect(switchOf("Manage roles for Chairs").props.value).toBe(false);
    });

    it("draws a switch the viewer's role doesn't have as a fact with a lock", async () => {
      state.permissions = ["members:view", "roles:manage", "events:create"];
      state.viewer = "u-jordan";
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      // No greyed switch and no "Locked ·" line: its value, and a lock
      // whose word says why.
      expect(
        tree!.root.findAll(
          (each) =>
            each.props.accessibilityLabel ===
              "See chapter settings for Chairs" &&
            typeof each.props.onValueChange === "function",
        ),
      ).toHaveLength(0);
      expect(screenText(tree!)).not.toContain("Locked ·");
      expect(named("Not in your role").length).toBeGreaterThan(0);
      expect(switchOf("Create events for Chairs").props.disabled).toBe(false);
    });

    it("holds every switch offline", async () => {
      state.offline = true;
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      expect(switchOf("Create events for Chairs").props.disabled).toBe(true);
    });

    it("renames the tier on Done", async () => {
      await draw(<RolesPageScreen view="tier" item="t-chairs" />);
      const name = () =>
        tree!.root.find(
          (node) =>
            typeof node.props.onChangeText === "function" &&
            node.props.accessibilityLabel === "Name",
        );
      await act(async () => name().props.onChangeText("Leads"));
      await act(async () => name().props.onSubmitEditing());
      expect(state.updateTier).toHaveBeenCalledWith({
        id: "t-chairs",
        body: { name: "Leads" },
      });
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
        "Held by",
        "Tier",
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
      expect(screenText(tree!)).toContain("Not in your role");
      await press("See chapter settings for Stewardship Chair");
      expect(named("Off").length).toBeGreaterThan(0);
      expect(named("On")).toEqual([]);
    });

    it("locks the President's role, which only moves by transfer", async () => {
      await draw(<RolesPageScreen view="role" item="r-pres" />);
      // Each part is a fact with a lock whose word is the reason: no greyed
      // switch, and no picker for its color.
      expect(screenText(tree!)).toContain("No color");
      const locks = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.accessibilityLabel === "string" &&
          /Changes with Transfer presidency/.test(
            node.props.accessibilityLabel,
          ),
      );
      expect(locks.length).toBeGreaterThan(3);
      expect(named("Create events for President")).toHaveLength(0);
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

    it("says a failed rename in web's words, Couldn't rename (#7595)", async () => {
      state.updateRole.mockRejectedValue(new Error("nope"));
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      const name = () =>
        tree!.root.find(
          (node) =>
            typeof node.props.onChangeText === "function" &&
            node.props.accessibilityLabel === "Name",
        );
      await act(async () => name().props.onChangeText("Rush Chair"));
      await act(async () => name().props.onSubmitEditing());
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringMatching(/Couldn't rename /),
        }),
      );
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
      await press("Held by, 2");
      const said = screenText(tree!);
      expect(said).toContain("Casey Park");
      expect(said).toContain("Jordan Lee");
    });

    it("names the one who holds it, and opens nothing where nobody does", async () => {
      await draw(<RolesPageScreen view="role" item="r-vp" />);
      expect(named("Held by, Jordan Lee")).not.toHaveLength(0);
      act(() => tree!.unmount());
      await draw(<RolesPageScreen view="role" item="r-stew" />);
      expect(screenText(tree!)).toContain("Held by");
      expect(named("Held by")).toHaveLength(0);
    });

    it("says when who holds it couldn't be read, with a retry", async () => {
      state.membersFailed = true;
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      const said = screenText(tree!);
      expect(said).toContain("—");
      expect(said).toContain("Couldn't load members");
      await press("Try again");
      expect(state.refetch).toHaveBeenCalled();
    });

    it("takes the role from one holder at once, and says so (#7898)", async () => {
      memberRoles.update.mockResolvedValue({});
      // A fresh read holds a role given since the list was read: it stays.
      memberRoles.get.mockResolvedValue({
        data: { role_ids: ["r-vp", "r-rec", "r-new"] },
        error: undefined,
      });
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Held by, 2");
      await press("Remove Jordan Lee from Recruitment Chair");
      expect(memberRoles.get).toHaveBeenCalledWith(
        "/v1/members/by-user/{userId}",
        { params: { path: { userId: "u-jordan" } } },
      );
      expect(memberRoles.update).toHaveBeenCalledWith({
        id: "m-u-jordan",
        role_ids: ["r-vp", "r-new"],
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Jordan Lee no longer holds Recruitment Chair",
        }),
      );
    });

    it("offers no Remove to someone who can't change the role", async () => {
      state.permissions = ["members:view"];
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Held by, 2");
      expect(named("Remove Jordan Lee from Recruitment Chair")).toHaveLength(0);
    });

    it("moves up and down with arrows, not the pin glyphs", () => {
      const entries = menuEntries([
        {
          kind: "moveUp",
          label: "Move up",
          onSelect: () => {},
          disabled: false,
        },
        {
          kind: "moveDown",
          label: "Move down",
          onSelect: () => {},
          disabled: false,
        },
      ]);
      expect(
        entries.map((entry) => entry !== "separator" && entry.icon),
      ).toEqual(["arrowUp", "arrowDown"]);
    });

    const hexField = () =>
      tree!.root.find(
        (node) =>
          typeof node.props.onChangeText === "function" &&
          node.props.accessibilityLabel?.startsWith("Hex"),
      );
    const customRow = () =>
      tree!.root.find(
        (node) =>
          node.props.title === "Custom color" &&
          typeof node.props.current === "boolean",
      );

    it("saves a custom colour once, when the sheet closes, and says what it changed", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Color");
      expect(customRow().props.current).toBe(false);
      await press("Custom color");
      await act(async () => hexField().props.onChangeText("#1A237E"));
      await act(async () => hexField().props.onSubmitEditing());
      expect(screenText(tree!)).toContain(
        "Made lighter so names stay readable.",
      );
      expect(customRow().props.current).toBe(true);
      expect(state.updateRole).not.toHaveBeenCalled();
      await press(CONTROL_WORDS.close);
      expect(state.updateRole).toHaveBeenCalledTimes(1);
      const saved = vi.mocked(state.updateRole).mock.calls[0]![0] as {
        body: { color: string };
      };
      expect(saved.body.color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(saved.body.color.toUpperCase()).not.toBe("#1A237E");
    });

    it("moves red to the nearest allowed hue, and says a hex that isn't one", async () => {
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Color");
      await press("Custom color");
      await act(async () => hexField().props.onChangeText("#FF0000"));
      await act(async () => hexField().props.onSubmitEditing());
      expect(screenText(tree!)).toMatch(
        /This is the nearest color you can use\./,
      );
      await act(async () => hexField().props.onChangeText("teal"));
      await act(async () => hexField().props.onSubmitEditing());
      expect(screenText(tree!)).toContain("Enter a hex color, like #4A90E2.");
    });

    it("opens Custom pressed on a saved custom colour", async () => {
      state.roles = state.roles.map((role) =>
        role.id === "r-rec" ? { ...role, color: "#7FDBCB" } : role,
      );
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("Color");
      expect(customRow().props.current).toBe(true);
      expect(hexField().props.value).toBe("#7FDBCB");
    });

    it("views the app as the role, from Chat", async () => {
      // A member holding the role also holds Everyone: the preview is both.
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-all", "Everyone", null, 9, {
          permissions: ["chat:read"],
          is_system: true,
          system_key: "EVERYONE",
        }),
      ];
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      await press("View as Recruitment Chair");
      expect(rolePreviewStore.get()).toMatchObject({
        chapterId: "c1",
        roleId: "r-rec",
        roleName: "Recruitment Chair",
        returnTo: "/settings-page?page=roles&view=role&item=r-rec",
      });
      expect([...rolePreviewStore.get()!.permissions].sort()).toEqual([
        "chat:read",
        "events:create",
        "members:view",
      ]);
      expect(router.dismissTo).toHaveBeenCalledWith("/chat");
    });

    it("offers no View as on the President's role, nor to who can't manage roles", async () => {
      await draw(<RolesPageScreen view="role" item="r-pres" />);
      expect(screenText(tree!)).not.toContain("View as");
      act(() => tree!.unmount());
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      await draw(<RolesPageScreen view="role" item="r-rec" />);
      expect(screenText(tree!)).not.toContain("View as");
    });

    it("says a role that was deleted", async () => {
      await draw(<RolesPageScreen view="role" item="r-gone" />);
      expect(screenText(tree!)).toContain("This role was deleted");
    });
  });

  describe("a role's email (#6598)", () => {
    const EMAIL = "recruitment@example.com";
    const keeps = (role_id: string, over: Record<string, unknown> = {}) => ({
      role_id,
      email: EMAIL,
      refused: false,
      ...over,
    });
    const settle = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve));
      });
    const openRole = async (item: string) => {
      await draw(<RolesPageScreen view="role" item={item} />);
      await settle();
    };
    /** Somebody in Exec board, who reaches the chairs and not the President. */
    const asExec = () => {
      state.permissions = ["members:view", "events:create", "roles:manage"];
      state.viewer = "u-jordan";
    };
    const field = (label: string) =>
      tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === label &&
          typeof node.props.onChangeText === "function",
      );
    const lockedFor = (reason: string) =>
      tree!.root
        .findAll(
          (node) =>
            typeof node.type === "string" &&
            typeof node.props.accessibilityLabel === "string",
        )
        .filter((node) => node.props.accessibilityLabel.includes(reason));
    const more = async () => {
      const button = named(`More for ${EMAIL}`)[0];
      await act(async () =>
        button!.props.onPress({ nativeEvent: { pageX: 300, pageY: 200 } }),
      );
    };

    beforeEach(() => {
      roleEmails.offered = true;
    });

    it("lands with the rest of the card, or says it couldn't be read", async () => {
      let answer: ((given: unknown) => void) | undefined;
      roleEmails.reading = new Promise((resolve) => {
        answer = resolve;
      });
      await openRole("r-rec");
      expect(screenText(tree!)).not.toContain("Held by");
      answer!({ data: { offered: true, emails: [] } });
      await vi.waitFor(() => expect(screenText(tree!)).toContain("Held by"));
      expect(named("Email, Add")).not.toHaveLength(0);
      act(() => tree!.unmount());

      roleEmails.reading = Promise.resolve({ error: { statusCode: 403 } });
      await openRole("r-rec");
      await vi.waitFor(() =>
        expect(screenText(tree!)).toContain("Couldn't load its email"),
      );
      expect(screenText(tree!)).toContain("Held by");
    });

    it("can only be taken off once the chapter has no Drive folder", async () => {
      roleEmails.offered = false;
      roleEmails.emails = [keeps("r-rec")];
      await openRole("r-rec");
      await more();
      expect(screenText(tree!)).toContain("Remove");
      expect(screenText(tree!)).not.toContain("Change email");
    });

    it("isn't there before a Drive folder is connected, nor on Everyone", async () => {
      roleEmails.offered = false;
      await openRole("r-rec");
      expect(named("Email, Add")).toHaveLength(0);
      act(() => tree!.unmount());
      roleEmails.offered = true;
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-all", "Everyone", null, 9, {
          is_system: true,
          system_key: EVERYONE_ROLE_SYSTEM_KEY,
        }),
      ];
      await openRole("r-all");
      expect(screenText(tree!)).toContain("Everyone");
      expect(named("Email, Add")).toHaveLength(0);
    });

    it("adds one with the code sent to it, under Held by", async () => {
      roleEmails.post.mockImplementation((path: string) =>
        Promise.resolve({
          data: path.endsWith("/confirm")
            ? keeps("r-rec")
            : { email: EMAIL, resend_after_seconds: 30 },
        }),
      );
      await openRole("r-rec");
      const said = screenText(tree!);
      expect(said.indexOf("Held by")).toBeLessThan(said.indexOf("Email"));
      expect(said.indexOf("Email")).toBeLessThan(
        said.indexOf("Can be @mentioned"),
      );
      await press("Email, Add");
      expect(screenText(tree!)).toContain("Add an email to Recruitment Chair");
      expect(screenText(tree!)).toContain(
        "For this role's folders in Google Drive.",
      );
      await act(async () => field("Email").props.onChangeText(EMAIL));
      await press("Send code");
      await settle();
      expect(named("Confirm")).not.toHaveLength(0);
      // The last digit sends it, as Confirm does.
      await act(async () => field("6-digit code").props.onChangeText("123456"));
      await settle();
      expect(roleEmails.post).toHaveBeenLastCalledWith(
        "/v1/roles/{id}/email/confirm",
        { params: { path: { id: "r-rec" } }, body: { code: "123456" } },
      );
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Email added" }),
      );
      expect(screenText(tree!)).toContain(EMAIL);
      expect(screenText(tree!)).not.toContain("Add an email");
    });

    it("can't be pressed offline", async () => {
      state.offline = true;
      await openRole("r-rec");
      const [row] = named("Email, Add");
      expect(row!.props.disabled).toBe(true);
    });

    it("says when Google won't share with it, and changes it", async () => {
      roleEmails.emails = [keeps("r-rec", { refused: true })];
      await openRole("r-rec");
      expect(screenText(tree!)).toContain(EMAIL);
      expect(screenText(tree!)).toContain("Google won't share with this email");
      await more();
      await press("Change email");
      expect(screenText(tree!)).toContain("Change Recruitment Chair's email");
      expect(field("Email").props.value).toBe("");
    });

    it("removes it after asking, and says a failure", async () => {
      roleEmails.emails = [keeps("r-rec")];
      roleEmails.remove.mockResolvedValueOnce({ error: { status: 503 } });
      await openRole("r-rec");
      expect(screenText(tree!)).not.toContain("Google won't share");
      const removeIt = async () => {
        await more();
        await press("Remove");
        expect(screenText(tree!)).toContain("Remove this email?");
        await press("Remove");
        await settle();
      };
      await removeIt();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Couldn't remove the email"),
        }),
      );
      expect(screenText(tree!)).toContain(EMAIL);

      roleEmails.remove.mockResolvedValue({ data: undefined });
      await removeIt();
      expect(roleEmails.remove).toHaveBeenLastCalledWith(
        "/v1/roles/{id}/email",
        { params: { path: { id: "r-rec" } } },
      );
      expect(named("Email, Add")).not.toHaveLength(0);
    });

    it("lets the President set the President's, whose card is locked", async () => {
      await openRole("r-pres");
      expect(lockedFor("Changes with Transfer presidency")).not.toHaveLength(0);
      await press("Email, Add");
      expect(screenText(tree!)).toContain("Add an email to President");
    });

    it("is set only by an officer who holds what the role carries, and removed by any who may edit it", async () => {
      asExec();
      state.roles = state.roles.map((role) =>
        role.id === "r-rec"
          ? { ...role, permissions: ["finances:manage"] }
          : role,
      );
      await openRole("r-rec");
      expect(screenText(tree!)).toMatch(/Email\nNot set/);
      expect(lockedFor("Locked for your role")).not.toHaveLength(0);
      act(() => tree!.unmount());

      roleEmails.emails = [keeps("r-rec")];
      await openRole("r-rec");
      await more();
      expect(screenText(tree!)).toContain("Remove");
      expect(screenText(tree!)).not.toContain("Change email");
    });

    it("is a fact with its lock for an officer who can't reach the role", async () => {
      asExec();
      roleEmails.emails = [keeps("r-pres")];
      await openRole("r-pres");
      expect(screenText(tree!)).toContain(EMAIL);
      expect(named(`More for ${EMAIL}`)).toHaveLength(0);
      act(() => tree!.unmount());

      await openRole("r-vp");
      expect(screenText(tree!)).toMatch(/Email\nNot set/);
      expect(named("Email, Add")).toHaveLength(0);
      act(() => tree!.unmount());

      await openRole("r-rec");
      expect(named("Email, Add")).not.toHaveLength(0);
    });
  });

  describe("a role's Included in (#8816), as web's", () => {
    const TITLES = [
      "Events for everyone",
      "Tasks for everyone",
      "Study hours",
      "Points",
    ];
    /** A role outside the tiers, opened, with `extra` fields on its row. */
    const open = async (extra: Record<string, unknown> = {}) => {
      state.roles = [
        ...state.roles,
        fixtures.roleFixture("r-abroad", "Studying abroad", null, 8, extra),
      ];
      await draw(<RolesPageScreen view="role" item="r-abroad" />);
    };

    it("draws the four in web's order, between the first group and View as, on for a new role", async () => {
      await open();
      const said = screenText(tree!);
      const order = [
        "Can be @mentioned",
        "Non-chapter business",
        "Included in",
        ...TITLES,
        "View as Studying abroad",
      ].map((word) => said.indexOf(word));
      expect(order.every((at) => at >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(
        TITLES.map((title) => switchOf(`Included in ${title}`).props.value),
      ).toEqual([true, true, true, true]);
    });

    it.each([
      ["Events for everyone", "included_in_events"],
      ["Tasks for everyone", "included_in_tasks"],
      ["Study hours", "included_in_study_hours"],
      ["Points", "included_in_points"],
    ])("saves %s on the flip, and only it", async (title, field) => {
      await open();
      await flip(`Included in ${title}`, false);
      expect(state.updateRole).toHaveBeenCalledExactlyOnceWith({
        id: "r-abroad",
        body: { [field]: false },
      });
    });

    it("says a failed save in a toast and goes back", async () => {
      state.updateRole.mockRejectedValue(new Error("nope"));
      await open();
      await flip("Included in Points", false);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't update Studying abroad\./),
        }),
      );
      // A pick is cleared a tick after its save settles (`usePicks`).
      await act(() => new Promise<void>((next) => setTimeout(next)));
      expect(switchOf("Included in Points").props.value).toBe(true);
    });

    it("holds offline", async () => {
      state.offline = true;
      await open();
      for (const title of TITLES) {
        expect(switchOf(`Included in ${title}`).props.disabled).toBe(true);
      }
    });

    it("reads On or Off with a lock for a viewer who can't change the role", async () => {
      state.permissions = ["members:view"];
      state.viewer = "u-casey";
      await open({ included_in_events: false, included_in_study_hours: false });
      for (const title of TITLES) {
        expect(named(`Included in ${title}`)).toHaveLength(0);
      }
      expect(screenText(tree!).replace(/\s+/g, " ")).toMatch(
        /Events for everyone Off Tasks for everyone On Study hours Off Points On/,
      );
    });

    it("isn't on the Everyone role, or on one members pick themselves", async () => {
      await open({ system_key: "EVERYONE", is_system: true });
      // Its name and its tier stay as they are, each with its lock.
      expect(named("Built-in role").length).toBeGreaterThan(0);
      expect(screenText(tree!)).not.toContain("Included in");
      act(() => tree!.unmount());
      state.roles = state.roles.filter((role) => role.id !== "r-abroad");
      await open({ self_assignable: true });
      expect(screenText(tree!)).toContain("Non-chapter business");
      expect(screenText(tree!)).not.toContain("Included in");
    });

    it("locks Non-chapter business, its lock saying why, while one is off", async () => {
      await open({ included_in_points: false });
      expect(named("Non-chapter business")).toHaveLength(0);
      expect(named("Only when fully included").length).toBeGreaterThan(0);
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
