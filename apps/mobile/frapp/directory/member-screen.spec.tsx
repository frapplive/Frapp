import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A member's page on the phone (#6454 step 3D3; R8Phones, R15Directory),
 * web's `member-pane.spec.tsx` as a screen: it reads like a contact
 * (Message, Call and Text, the facts with Copy, roles three then "N more",
 * Points with a place), an alumnus has Email and no points, and the "..."
 * lists only what the viewer may do, Remove last and asked first.
 */
const state = vi.hoisted(() => ({
  dir: {} as Record<string, unknown>,
  profile: undefined as Record<string, unknown> | undefined,
  remove: vi.fn(),
  dm: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: vi.fn(() => Promise.resolve()) },
  };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: () => true,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/gone-after-recheck", () => ({
  useGoneAfterRecheck: () => false,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useDirectory: () => state.dir,
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// The page's Message reads these at their own paths (`useMemberMessage`).
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useBlockedUserIds: () => ({
    status: "ready",
    ids: new Set(),
    isPaused: false,
    isRetrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useGetOrCreateDm: () => ({ mutate: state.dm, isPending: false }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberByUserId: () => ({ data: state.profile, isError: false }),
  useCorrectMemberProfile: () => ({ mutate: vi.fn(), isPending: false }),
  useGiveRole: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveMember: () => ({ mutate: state.remove, isPending: false }),
}));
vi.mock("@repo/hooks/standings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/standings")>()),
  useStandings: (metric: string | null) => ({
    windowOptions: [],
    window: "semester",
    totalOf: () => 212,
    rankOf: () => (metric ? 3 : null),
    tiedOf: () => 1,
    figure: (total: number) => `${total}`,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { Linking } from "react-native";
import { useRouter } from "expo-router";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { MemberScreen } from "@/frapp/directory/member-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const ROLES = ["r1", "r2", "r3", "r4", "r5"].map((id, index) => ({
  id,
  name: `Role ${index + 1}`,
}));

function directory(overrides: Record<string, unknown> = {}) {
  return {
    status: "ready",
    read: { data: [] },
    chapterName: "Northfield",
    classWord: "Pledge class",
    classNameOf: (id: string | null) => (id ? "Fall 2024" : null),
    placeOf: () => 7,
    viewerId: "me",
    counts: { actives: 47, alumni: 212, invited: 0 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: true },
    roles: ROLES,
    givableRoles: ROLES,
    givableRolesFor: () => ROLES,
    reachOf: () => undefined,
    titleOf: () => "Recruitment Chair",
    heldRolesOf: () => ROLES,
    rowFor: () => null,
    invited: { status: "ready", waiting: [], recent: [] },
    ...overrides,
  };
}

const COLE = {
  id: "m-u1",
  user_id: "u1",
  display_name: "Cole Hartman",
  role_ids: ["r1", "r2", "r3", "r4", "r5"],
  is_alumni: false,
  has_completed_onboarding: true,
  created_at: "2026-09-01T00:00:00Z",
  pledge_class_id: "c1",
  order_number: 7,
  graduation_year: 2027,
  major: "Finance",
  phone: "+15185550142",
  email: "cole@example.edu",
  viewer_can_remove: false,
  viewer_can_edit_profile: false,
};

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <MemberScreen userId="u1" />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const labels = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        typeof node.props.accessibilityLabel === "string",
    )
    .map((node) => node.props.accessibilityLabel as string);
const press = async (label: string | RegExp) => {
  const node = tree!.root.find(
    (each) =>
      typeof each.props.onPress === "function" &&
      typeof each.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? each.props.accessibilityLabel === label
        : label.test(each.props.accessibilityLabel)),
  );
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  state.dir = directory();
  state.profile = { ...COLE };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a member's page on the phone", () => {
  it("reads like a contact: their title, Message, Call and Text, the facts, roles and points", async () => {
    await draw();
    const shown = text();
    expect(shown).toContain("Cole Hartman");
    expect(shown).toContain("Recruitment Chair");
    expect(labels()).toEqual(
      expect.arrayContaining([WORDS.message, WORDS.call, WORDS.text]),
    );
    expect(shown).toContain("Fall 2024, number 7");
    expect(shown).toContain("(518) 555-0142");
    expect(shown).toContain("Role 3");
    expect(shown).not.toContain("Role 4");
    expect(shown).toContain(WORDS.pointsLine("212", WORDS.placeOf(3, 47)));
  });

  it("calls and texts the number, and copies the email and the number", async () => {
    await draw();
    await press(WORDS.call);
    expect(Linking.openURL).toHaveBeenCalledWith("tel:+15185550142");
    await press(WORDS.text);
    expect(Linking.openURL).toHaveBeenCalledWith("sms:+15185550142");
    expect(labels()).toEqual(
      expect.arrayContaining([
        MEMBER_CONTACT_COPY.copyEmail,
        MEMBER_CONTACT_COPY.copyPhone,
      ]),
    );
  });

  it("shows the rest of the roles behind N more", async () => {
    await draw();
    await press(WORDS.moreRoles(2));
    expect(text()).toContain("Role 5");
  });

  it("opens the conversation from Message", async () => {
    await draw();
    await press(WORDS.message);
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: "u1" },
      expect.anything(),
    );
    const done = state.dm.mock.calls[0]![1] as {
      onSuccess: (data: unknown) => void;
    };
    await act(async () => done.onSuccess({ id: "dm1" }));
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/x/channel?channel=dm1",
    );
  });

  it("gives an alumnus Email instead of Call and Text, and no points", async () => {
    state.profile = {
      ...COLE,
      is_alumni: true,
      current_company: "Halden Partners",
      current_city: "Chicago",
    };
    await draw();
    expect(labels()).toContain(WORDS.email);
    expect(labels()).not.toContain(WORDS.call);
    expect(text()).toContain("Halden Partners");
    expect(text()).not.toContain(WORDS.points);
  });

  it("has no ... for a member who may do nothing rare", async () => {
    await draw();
    expect(labels().some((label) => label.startsWith("More for"))).toBe(false);
  });

  it("lists an officer's rare actions with Remove last, and asks before removing", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
    });
    state.profile = {
      ...COLE,
      viewer_can_remove: true,
      viewer_can_edit_profile: true,
    };
    await draw();
    await press(/^More for/);
    const rows = labels();
    const edit = rows.indexOf(WORDS.editNameAndYear);
    const give = rows.indexOf(WORDS.giveRole);
    const remove = rows.indexOf(WORDS.removeFrom("Northfield"));
    expect(edit).toBeGreaterThan(-1);
    expect(give).toBeGreaterThan(edit);
    expect(remove).toBeGreaterThan(give);
    await press(WORDS.removeFrom("Northfield"));
    expect(text()).toContain(WORDS.removeTitle("Cole Hartman", "Northfield"));
    expect(text()).toContain(REMOVE_CONFIRM_BODY);
    expect(state.remove).not.toHaveBeenCalled();
    await press(WORDS.remove);
    expect(state.remove).toHaveBeenCalledWith("m-u1", expect.anything());
  });

  it("shows an officer a member with no base role yet, with Add role", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      roles: [...ROLES, { id: "base", name: "Actives", system_key: "MEMBER" }],
    });
    await draw();
    expect(text()).toContain(WORDS.noBaseRoleYet);
    expect(labels()).toContain(WORDS.addRole);
  });
});
