import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import {
  MEMBERS_OFFICER_PERMISSIONS,
  classMemberFixture,
  membersSeedFixture,
} from "@repo/hooks/members-settings-fixtures";

const state = vi.hoisted(() => ({
  /** What the Role for new invites row asked for: may it read who it can invite. */
  mayInvite: [] as boolean[],
  offline: false,
  permissions: [] as string[],
  config: undefined as Record<string, unknown> | undefined,
  configFailed: false,
  refetchConfig: vi.fn(),
  patch: vi.fn(),
  joinOn: true as boolean | null,
  joinFailed: false,
  refetchLinks: vi.fn(),
  joinLinks: [] as Record<string, unknown>[],
  turn: vi.fn(),
  fields: undefined as Record<string, unknown>[] | undefined,
  fieldsFailed: false,
  updateField: vi.fn(),
  createField: vi.fn(),
  deleteField: vi.fn(),
  moveField: vi.fn(),
  classes: undefined as { id: string; name: string }[] | undefined,
  members: undefined as Record<string, unknown>[] | undefined,
  assign: vi.fn(),
  createClass: vi.fn(),
  groups: [] as Record<string, unknown>[],
  setMentionable: vi.fn(),
  invited: undefined as { waiting: { id: string }[] } | undefined,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async () => {
  const actual = await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  );
  return {
    ...actual,
    toast,
    errorToast: (said: object) => toast({ ...said, tone: "error" }),
  };
});
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/members-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberFieldOrder: () => ({
    read: {
      data: state.fields,
      isError: state.fieldsFailed,
      error: { status: 500 },
      refetch: vi.fn(),
    },
    fields: state.fields ?? [],
    saving: false,
    move: state.moveField,
  }),
}));
vi.mock("@repo/hooks/use-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/members-settings-fixtures")
  ).memberFieldWriteMocks(state),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const { membersHookMocks } =
    await import("@repo/hooks/members-settings-fixtures");
  const members = await vi.importActual<
    typeof import("@repo/hooks/members-settings")
  >("@repo/hooks/members-settings");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const editor = await vi.importActual<
    typeof import("@repo/hooks/pledge-class-roster")
  >("@repo/hooks/pledge-class-roster");
  const groups = await vi.importActual<typeof import("@repo/hooks/use-groups")>(
    "@repo/hooks/use-groups",
  );
  const invites = await vi.importActual<
    typeof import("@repo/hooks/use-invites")
  >("@repo/hooks/use-invites");
  const roles = await vi.importActual<
    typeof import("@repo/hooks/invite-role-choices")
  >("@repo/hooks/invite-role-choices");
  return {
    ...editor,
    ...membersHookMocks(state, vi.fn),
    useChatOnly: () => false,
    MEMBERS_PAGE_WORDS: members.MEMBERS_PAGE_WORDS,
    membersPageRows: members.membersPageRows,
    newestPledgeClass: members.newestPledgeClass,
    movedList: members.movedList,
    SETTINGS_WINDOW_WORDS: pages.SETTINGS_WINDOW_WORDS,
    pledgeClassGroup: groups.pledgeClassGroup,
    chapterLinkExpiryLabel: invites.chapterLinkExpiryLabel,
    inviteRoleLabel: roles.inviteRoleLabel,
    useChapterAccent: () => null,
    useSettingsPages: () => ({
      pages: [],
      ready: true,
      context: {
        permissions: state.permissions,
        platform: "phone",
        newSettings: true,
      },
    }),
    useInvitedList: () => ({
      data: state.invited ? { ...state.invited, recent: [] } : undefined,
    }),
    useDefaultInviteRole: (configuredId: string | null, mayInvite: boolean) => (
      state.mayInvite.push(mayInvite),
      {
        options: [{ id: "r-new", name: "New Member" }],
        selectedId: configuredId,
        dangling: false,
        loading: false,
        failed: false,
      }
    ),
  };
});

import { MembersPageScreen } from "@/frapp/settings/members-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const OFFICER = MEMBERS_OFFICER_PERMISSIONS;

const member = classMemberFixture;

/** Members and invites on the phone (3F6, #7448; R15Settings). */
describe("the phone's Members and invites", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.offline = false;
    state.permissions = OFFICER;
    state.config = {
      default_invite_role_id: null,
    };
    state.configFailed = false;
    state.joinOn = true;
    state.joinFailed = false;
    state.joinLinks = [
      {
        id: "l1",
        role: "Alumni",
        extraRoles: [],
        token: "tok-alumni",
        status: "pending",
        expires_at: "2026-12-28T17:00:00",
      },
    ];
    state.invited = { waiting: [{ id: "a" }, { id: "b" }, { id: "c" }] };
    ({ fields: state.fields, classes: state.classes } = membersSeedFixture());
    state.fieldsFailed = false;
    state.groups = [];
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
      "Join link",
      "/join?token=tok-alumni",
      "Works until Monday, December 28",
      "They join as",
      "Alumni",
      "\nInvited\n",
      "3",
      "Role for new invites",
      // The group's title, not the screen's "Members and invites".
      "\nMembers\n",
      "Member fields",
      "\n2\n",
      "Pledge class",
      "Fall 2026",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("draws only the rows the viewer can change", async () => {
    state.permissions = ["members:invite"];
    await draw(<MembersPageScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Invited");
    expect(said).not.toContain("Member fields");
    expect(said).not.toContain("Role for new invites");
  });

  it("reads who the default role may be only with members:invite (#7637)", async () => {
    state.mayInvite = [];
    state.permissions = ["chapter-config:view", "chapter-config:manage"];
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain("Role for new invites");
    expect(state.mayInvite.length).toBeGreaterThan(0);
    expect(state.mayInvite.every((asked) => asked === false)).toBe(true);
    act(() => tree?.unmount());
    state.mayInvite = [];
    state.permissions = [
      "chapter-config:view",
      "chapter-config:manage",
      "members:invite",
    ];
    await draw(<MembersPageScreen />);
    expect(state.mayInvite.length).toBeGreaterThan(0);
    expect(state.mayInvite.every((asked) => asked === true)).toBe(true);
  });

  it("opens the Directory on Invited for the Invited row, as web's does", async () => {
    await draw(<MembersPageScreen />);
    await press("Invited");
    expect(router.push).toHaveBeenCalledWith("/directory?list=invited");
  });

  it("counts an empty Invited list as 0, and counts nothing before it is read", async () => {
    state.invited = { waiting: [] };
    await draw(<MembersPageScreen />);
    const invitedRow = () =>
      tree!.root
        .findAll((each) => (each.type as unknown) === "Pressable")
        .map((each) => String(each.props.accessibilityLabel))
        .find((name) => name.startsWith("Invited"));
    expect(invitedRow()).toBe("Invited, 0");
    act(() => tree!.unmount());
    state.invited = undefined;
    await draw(<MembersPageScreen />);
    expect(invitedRow()).toBe("Invited");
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
      "/settings-page?page=members&view=fields",
    );
  });

  it("says a failed config read with Try again", async () => {
    state.configFailed = true;
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain("Couldn't load these settings");
    await press("Try again");
    expect(state.refetchConfig).toHaveBeenCalled();
  });

  it("copies a link, and its own button says how it went (#8554)", async () => {
    await draw(<MembersPageScreen />);
    vi.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false);
    await press("Copy link");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Couldn't copy the link",
      }),
    );
    await press("Copy link");
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/join\?token=tok-alumni$/),
    );
    expect(
      tree!.root.findAll((node) => node.props.accessibilityLabel === "Copied")
        .length,
    ).toBeGreaterThan(0);
  });

  it("draws the join link as a switch while none works, and turns it on", async () => {
    state.joinOn = false;
    state.joinLinks = [];
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).not.toContain("They join as");
    await act(async () => toggle("Join link").props.onValueChange(true));
    expect(state.turn).toHaveBeenCalledWith(true);
  });

  it("turns the join link off from its card, only after asking", async () => {
    await draw(<MembersPageScreen />);
    await act(async () => toggle("Join link").props.onValueChange(false));
    expect(screenText(tree!)).toContain("Turn off the join link?");
    await press("Cancel");
    expect(state.turn).not.toHaveBeenCalled();
    await act(async () => toggle("Join link").props.onValueChange(false));
    await press("Turn off");
    expect(state.turn).toHaveBeenCalledWith(false);
  });

  it("holds the join link's place until it is read, and says when it couldn't be", async () => {
    state.joinOn = null;
    state.joinLinks = [];
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).not.toContain("Join link");
    expect(screenText(tree!)).not.toContain("Couldn't load the join link");
    act(() => tree?.unmount());
    state.joinFailed = true;
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain("Couldn't load the join link");
    await press("Try again");
    expect(state.refetchLinks).toHaveBeenCalled();
  });

  it("turns nicknames off for the chapter from their switch (#8231)", async () => {
    await draw(<MembersPageScreen />);
    expect(screenText(tree!)).toContain("Members can pick nicknames");
    await act(async () =>
      toggle("Members can pick nicknames").props.onValueChange(false),
    );
    expect(state.patch).toHaveBeenCalledWith({ nicknames_enabled: false });
  });

  it("lists the fields with their facts and opens one", async () => {
    await draw(<MembersPageScreen view="fields" />);
    expect(screenText(tree!)).toContain("Text · Whole chapter");
    await press("Hometown");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=members&view=fields&item=f1",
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

  /** What a drawn control was handed, found by its label and handler. */
  const control = (label: string, handler: string) =>
    tree!.root.findAll(
      (node) =>
        (node.props.label === label ||
          node.props.accessibilityLabel === label) &&
        typeof node.props[handler] === "function",
    )[0]!.props;
  const type = async (label: string, words: string) => {
    await act(async () => control(label, "onChangeText").onChangeText(words));
    await act(async () => control(label, "onSubmitEditing").onSubmitEditing());
  };

  it("saves each of a field's rows as its own change", async () => {
    await draw(<MembersPageScreen view="fields" item="f1" />);
    await type("Name", "Home town");
    await type("Longest answer", "40");
    await act(async () => control("Permissions", "onChange").onChange("exec"));
    await act(async () => toggle("Required").props.onValueChange(true));
    expect(state.updateField.mock.calls.map(([sent]) => sent)).toEqual([
      { id: "f1", body: { label: "Home town" } },
      { id: "f1", body: { options: { max_length: 40 } } },
      { id: "f1", body: { visibility: "exec" } },
      { id: "f1", body: { required: true } },
    ]);
  });

  it("adds, removes and moves a pick-one field's options", async () => {
    state.fields![1] = {
      ...state.fields![1],
      type: "select",
      options: { choices: ["S", "M"] },
    };
    await draw(<MembersPageScreen view="fields" item="f2" />);
    await type("Add an option", "L");
    await press("Remove S");
    await act(async () => void control("Options", "onMove").onMove(0, 1));
    expect(
      state.updateField.mock.calls.map(([sent]) => sent.body.options.choices),
    ).toEqual([["S", "M", "L"], ["M"], ["M", "S"]]);
  });

  it("deletes a field after asking, then goes back", async () => {
    await draw(<MembersPageScreen view="fields" item="f2" />);
    await press("Delete field");
    expect(state.deleteField).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Delete Shirt size?");
    // The box's own button, drawn after the header's.
    const red = tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .filter((node) => node.props.accessibilityLabel === "Delete field")
      .at(-1)!;
    await act(async () => red.props.onPress());
    expect(state.deleteField).toHaveBeenCalledWith("f2");
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("moves a field in the list", async () => {
    await draw(<MembersPageScreen view="fields" />);
    await act(async () => void control("Member fields", "onMove").onMove(0, 1));
    expect(state.moveField).toHaveBeenCalledWith(0, 1);
  });

  it("drops what only the old type used, and goes back from an unnamed answer", async () => {
    await draw(<MembersPageScreen view="fields" item="new" />);
    await act(async () => control("Name", "onChangeText").onChangeText("Size"));
    await act(async () =>
      control("Longest answer", "onChangeText").onChangeText("9"),
    );
    await act(async () => control("Type", "onChange").onChange("select"));
    expect(screenText(tree!)).not.toContain("Longest answer");
    await act(async () => control("Type", "onChange").onChange("text"));
    expect(control("Longest answer", "onChangeText").value).toBe("");
    await act(async () => control("Type", "onChange").onChange("select"));
    await type("Add an option", "S");
    await press("Add field");
    expect(state.createField).toHaveBeenCalledWith(
      expect.objectContaining({ type: "select", options: { choices: ["S"] } }),
    );
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("asks before Cancel lets a new field go, and keeps one left by going back", async () => {
    const typed = (words: string) =>
      act(async () => control("Name", "onChangeText").onChangeText(words));
    await draw(<MembersPageScreen view="fields" item="new" />);
    await typed("Major");
    await act(async () => tree!.unmount());
    await draw(<MembersPageScreen view="fields" item="new" />);
    expect(control("Name", "onChangeText").value).toBe("Major");
    expect(screenText(tree!)).toContain("Draft restored");
    await press("Cancel");
    expect(router.back).not.toHaveBeenCalled();
    await press("Keep editing");
    await typed("Major and year");
    await press("Cancel");
    await act(async () =>
      tree!.root
        .findAll((node) => (node.type as unknown) === "Pressable")
        .filter((node) => node.props.accessibilityLabel === "Discard")
        .at(-1)!
        .props.onPress(),
    );
    expect(router.back).toHaveBeenCalledTimes(1);
    await act(async () => tree!.unmount());
    await draw(<MembersPageScreen view="fields" item="new" />);
    expect(control("Name", "onChangeText").value).toBe("");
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
      "/settings-page?page=members&view=fields&item=f3",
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
    await press("Pledge class and order are in the Directory");
    expect(router.push).toHaveBeenCalledWith("/directory?sort=order%3Aasc");
  });

  it("opens an old link to one class on the list", async () => {
    await draw(<MembersPageScreen view="classes" item="c2" />);
    expect(screenText(tree!)).toContain(
      "Pledge class and order are in the Directory",
    );
  });
});
