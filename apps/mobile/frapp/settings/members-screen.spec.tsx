import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  offline: false,
  permissions: [] as string[],
  config: undefined as Record<string, unknown> | undefined,
  configFailed: false,
  refetchConfig: vi.fn(),
  patch: vi.fn(),
  joinOn: true as boolean | null,
  turn: vi.fn(),
  fields: undefined as Record<string, unknown>[] | undefined,
  fieldsFailed: false,
  updateField: vi.fn(),
  createField: vi.fn(),
  deleteField: vi.fn(),
  classes: undefined as { id: string; name: string }[] | undefined,
  members: undefined as Record<string, unknown>[] | undefined,
  assign: vi.fn(),
  createClass: vi.fn(),
  groups: [] as Record<string, unknown>[],
  setMentionable: vi.fn(),
  invited: undefined as { waiting: { id: string }[] } | undefined,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async () => {
  const actual =
    await vi.importActual<typeof import("@/frapp/ui/toast")>(
      "@/frapp/ui/toast",
    );
  return { ...actual, toast };
});
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const members = await vi.importActual<
    typeof import("@repo/hooks/members-settings")
  >("@repo/hooks/members-settings");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const editor = await vi.importActual<
    typeof import("@repo/hooks/pledge-class-editor")
  >("@repo/hooks/pledge-class-editor");
  const groups = await vi.importActual<typeof import("@repo/hooks/use-groups")>(
    "@repo/hooks/use-groups",
  );
  const invites = await vi.importActual<
    typeof import("@repo/hooks/use-invites")
  >("@repo/hooks/use-invites");
  const roles = await vi.importActual<
    typeof import("@repo/hooks/invite-role-choices")
  >("@repo/hooks/invite-role-choices");
  const mutation = (fn: ReturnType<typeof vi.fn>) => ({
    mutateAsync: fn,
    isPending: false,
  });
  return {
    ...editor,
    MEMBERS_PAGE_WORDS: members.MEMBERS_PAGE_WORDS,
    membersPageRows: members.membersPageRows,
    newestPledgeClass: members.newestPledgeClass,
    movedList: members.movedList,
    SETTINGS_WINDOW_WORDS: pages.SETTINGS_WINDOW_WORDS,
    classMentionLists: groups.classMentionLists,
    pledgeClassGroup: groups.pledgeClassGroup,
    chapterLinkExpiryLabel: invites.chapterLinkExpiryLabel,
    inviteRoleLabel: roles.inviteRoleLabel,
    useChapterAccent: () => null,
    useSettingsPages: () => ({
      pages: [],
      ready: true,
      context: { permissions: state.permissions, platform: "phone" },
    }),
    useOrgConfig: () => ({
      data: state.configFailed ? undefined : state.config,
      isError: state.configFailed,
      error: { status: 500 },
      refetch: state.refetchConfig,
    }),
    usePatchOrgConfig: () => mutation(state.patch),
    usePendingConfigKeys: () => new Set(),
    useInvitedList: () => ({
      data: state.invited ? { ...state.invited, recent: [] } : undefined,
    }),
    useJoinLink: () => ({
      read: { isError: false, refetch: vi.fn() },
      links: [],
      on: state.joinOn,
      canMake: true,
      pending: false,
      turn: state.turn,
    }),
    useInviteRoleChoices: () => ({ choices: [], defaultRole: undefined }),
    useDefaultInviteRole: (configuredId: string | null) => ({
      options: [{ id: "r-new", name: "New Member" }],
      selectedId: configuredId,
      dangling: false,
      loading: false,
      failed: false,
    }),
    useCustomFields: () => ({ data: state.fields }),
    useMemberFieldOrder: () => ({
      read: {
        data: state.fields,
        isError: state.fieldsFailed,
        error: { status: 500 },
        refetch: vi.fn(),
      },
      fields: state.fields ?? [],
      saving: false,
      move: vi.fn(),
    }),
    useUpdateCustomField: () => mutation(state.updateField),
    useCreateCustomField: () => mutation(state.createField),
    useDeleteCustomField: () => mutation(state.deleteField),
    useClassWords: () => ({
      classTerm: "Pledge class",
      orderTerm: "Fraternal order",
    }),
    usePledgeClasses: () => ({ data: state.classes }),
    usePledgeClassOrder: () => ({
      read: { data: state.classes, isError: false, refetch: vi.fn() },
      classes: state.classes ?? [],
      saving: false,
      move: vi.fn(),
    }),
    useMembers: () => ({
      data: state.members,
      isError: false,
      refetch: vi.fn(),
    }),
    useAssignPledgeClasses: () => mutation(state.assign),
    useCreatePledgeClass: () => mutation(state.createClass),
    useDeletePledgeClass: () => mutation(vi.fn()),
    useRenamePledgeClass: () => mutation(vi.fn()),
    useGroups: () => ({ data: state.groups }),
    useSetGroupMentionable: () => mutation(state.setMentionable),
  };
});

import { MembersPageScreen } from "@/frapp/settings/members-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const OFFICER = [
  "chapter-config:view",
  "chapter-config:manage",
  "members:invite",
  "members:view",
  // Seeded wherever roles:manage is (#6529); the class page opens on it.
  "members:order",
  "roles:manage",
];

const field = (id: string, label: string, sort: number) => ({
  id,
  key: label.toLowerCase(),
  label,
  type: "text",
  required: false,
  sensitive: false,
  visibility: "chapter",
  sort,
  options: null,
});

const member = (
  id: string,
  name: string,
  pledge_class_id: string | null,
  order_number: number | null,
) => ({
  id,
  user_id: `u-${id}`,
  display_name: name,
  pledge_class_id,
  order_number,
});

/** Members and invites on the phone (3F6, #7448; R15Settings). */
describe("the phone's Members and invites", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.offline = false;
    state.permissions = OFFICER;
    state.config = {
      members_can_change_name: true,
      default_invite_role_id: null,
    };
    state.configFailed = false;
    state.joinOn = true;
    state.invited = { waiting: [{ id: "a" }, { id: "b" }, { id: "c" }] };
    state.fields = [field("f1", "Hometown", 0), field("f2", "Shirt size", 1)];
    state.fieldsFailed = false;
    state.groups = [];
    state.classes = [
      { id: "c1", name: "Spring 2026" },
      { id: "c2", name: "Fall 2026" },
    ];
    state.members = [
      member("m1", "Alex Rivera", "c2", 41),
      member("m2", "Sam Ortiz", null, null),
    ];
    for (const fn of [
      state.patch,
      state.turn,
      state.updateField,
      state.createField,
      state.deleteField,
      state.assign,
      state.createClass,
      state.setMentionable,
    ]) {
      fn.mockResolvedValue(undefined);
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
  const press = async (label: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) => {
        const name = each.props.accessibilityLabel as string | undefined;
        return name === label || name?.startsWith(`${label}, `);
      });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const toggle = (label: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onValueChange === "function",
    );

  it("draws web's groups and rows in web's order, each with its value", async () => {
    await draw(<MembersPageScreen />);
    const said = screenText(tree!);
    const order = [
      "Invites",
      "Invited, not joined yet",
      "3",
      "Join link",
      "On",
      "Role for new invites",
      // The group's title, not the screen's "Members and invites".
      "\nMembers\n",
      "Member fields",
      "2",
      "Pledge class",
      "Fall 2026",
      "Members can change their own name",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("draws only the rows the viewer can change", async () => {
    state.permissions = ["members:invite"];
    await draw(<MembersPageScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Invited, not joined yet");
    expect(said).not.toContain("Member fields");
    expect(said).not.toContain("Role for new invites");
  });

  it("opens the Directory on Invited for the Invited row, as web's does", async () => {
    await draw(<MembersPageScreen />);
    await press("Invited, not joined yet");
    expect(router.push).toHaveBeenCalledWith("/x/directory?list=invited");
  });

  it("counts an empty Invited list as 0, and counts nothing before it is read", async () => {
    state.invited = { waiting: [] };
    await draw(<MembersPageScreen />);
    const invitedRow = () =>
      tree!.root
        .findAll((each) => (each.type as unknown) === "Pressable")
        .find((each) =>
          String(each.props.accessibilityLabel).startsWith(
            "Invited, not joined yet",
          ),
        )!;
    expect(screenText({ root: invitedRow() } as never)).toContain("0");
    act(() => tree!.unmount());
    state.invited = undefined;
    await draw(<MembersPageScreen />);
    expect(screenText({ root: invitedRow() } as never)).not.toMatch(/\d/);
  });

  it("says so when the viewer can change nothing here", async () => {
    state.permissions = [];
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain(
      "Your role can't change anything on this page.",
    );
  });

  it("backs to Chapter settings, or, opened in its list's place, names no list", async () => {
    const backs = () =>
      tree!.root
        .findAll((each) => (each.type as unknown) === "Pressable")
        .map((each) => each.props.accessibilityLabel as string);
    await draw(<MembersPageScreen />);
    expect(backs()).toContain("Back to Chapter settings");
    act(() => tree!.unmount());
    await draw(<MembersPageScreen straight />);
    expect(backs()).not.toContain("Back to Chapter settings");
  });

  it("opens Member fields and Pledge class as screens of their own", async () => {
    await draw(<MembersPageScreen />);
    await press("Member fields");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=members&view=fields",
    );
  });

  it("saves the name switch at once, and says a failed save", async () => {
    state.patch.mockRejectedValueOnce(new Error("nope"));
    await draw(<MembersPageScreen />);
    await act(async () =>
      toggle("Members can change their own name").props.onValueChange(false),
    );
    expect(state.patch).toHaveBeenCalledWith({
      members_can_change_name: false,
    });
    expect(toast).toHaveBeenCalledWith({
      line: "Couldn't save that. Try again.",
    });
  });

  it("holds the switch while offline", async () => {
    state.offline = true;
    await draw(<MembersPageScreen />);
    expect(toggle("Members can change their own name").props.disabled).toBe(
      true,
    );
  });

  it("says a failed config read with Try again", async () => {
    state.configFailed = true;
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain("Couldn't load these settings");
    await press("Try again");
    expect(state.refetchConfig).toHaveBeenCalled();
  });

  it("turns the join link off from its sheet", async () => {
    await draw(<MembersPageScreen />);
    await press("Join link");
    await act(async () => toggle("Join link").props.onValueChange(false));
    expect(state.turn).toHaveBeenCalledWith(false);
  });

  it("lists the fields with their facts and opens one", async () => {
    await draw(<MembersPageScreen view="fields" />);
    expect(screenText(tree!)).toContain("Text · Whole chapter");
    await press("Hometown");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=members&view=fields&item=f1",
    );
  });

  it("says a field list that didn't load", async () => {
    state.fields = undefined;
    state.fieldsFailed = true;
    await draw(<MembersPageScreen view="fields" />);
    expect(screenText(tree!)).toContain("Couldn't load member fields");
  });

  it("tells a viewer who can't change the fields so", async () => {
    state.permissions = ["members:invite"];
    await draw(<MembersPageScreen view="fields" />);
    expect(screenText(tree!)).toContain(
      "Your role can't change anything on this page.",
    );
  });

  it("saves a field's switch at once", async () => {
    await draw(<MembersPageScreen view="fields" item="f1" />);
    await act(async () => toggle("Sensitive").props.onValueChange(true));
    expect(state.updateField).toHaveBeenCalledWith({
      id: "f1",
      body: { sensitive: true },
    });
  });

  it("makes a new field and opens it in its place", async () => {
    state.createField.mockResolvedValue({ id: "f3" });
    await draw(<MembersPageScreen view="fields" item="new" />);
    const name = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Name" &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => name.props.onChangeText("Major"));
    await press("Add field");
    expect(state.createField).toHaveBeenCalledWith(
      expect.objectContaining({ label: "Major" }),
    );
    expect(router.replace).toHaveBeenCalledWith(
      "/x/settings-page?page=members&view=fields&item=f3",
    );
  });

  it("lists the classes with their counts and @mention switches", async () => {
    state.groups = [
      {
        id: "g1",
        kind: "pledge_class",
        pledge_class_id: "c2",
        mentionable: true,
        member_ids: ["u-m1"],
      },
    ];
    await draw(<MembersPageScreen view="classes" />);
    const said = screenText(tree!);
    expect(said).toContain("Spring 2026");
    expect(said).toContain("1 member");
    await act(async () =>
      toggle("Anyone can @mention Fall 2026").props.onValueChange(false),
    );
    expect(state.setMentionable).toHaveBeenCalledWith({
      id: "g1",
      mentionable: false,
    });
  });

  it("orders nothing itself: its first row opens the Directory's order", async () => {
    await draw(<MembersPageScreen view="classes" />);
    const said = screenText(tree!);
    expect(said).not.toContain("Add Pledge class");
    expect(said).not.toContain("Add a member");
    await press("Order and classes are in the Directory");
    expect(router.push).toHaveBeenCalledWith("/x/directory?sort=order%3Aasc");
  });

  it("opens an old link to one class on the list", async () => {
    await draw(<MembersPageScreen view="classes" item="c2" />);
    expect(screenText(tree!)).toContain(
      "Order and classes are in the Directory",
    );
  });
});
