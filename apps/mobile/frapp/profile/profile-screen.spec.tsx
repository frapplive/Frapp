import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Profile tab is your page (#9149): who you are on a name card, with your
 * photo's own menu, your status and your roles behind presses, then only the
 * facts you have, with Edit in the bar; and Edit profile sends only what
 * changed, asks before the X throws a change away, and keeps a draft when
 * left. What your settings' rows do is `own-settings.spec.tsx`'s.
 */
const state = vi.hoisted(() => ({
  me: undefined as Record<string, unknown> | undefined,
  member: undefined as Record<string, unknown> | undefined,
  save: vi.fn(),
  saving: false,
  settings: vi.fn(),
  settingsData: { status: "online" } as Record<string, unknown> | undefined,
  /** Your settings are on their way for the first time. */
  settingsOut: false,
  meFailed: false,
  pickable: [] as Record<string, unknown>[],
  pick: vi.fn(),
  giveRole: false,
  updateRoles: vi.fn(),
  give: vi.fn(),
  fields: undefined as Record<string, unknown>[] | undefined,
  saveFields: vi.fn(),
  nickname: { shown: false, value: null as string | null },
  saveNickname: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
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
vi.mock("@/frapp/settings/own-settings", async () => {
  const { Pressable, Text } = await import("react-native");
  return {
    OwnSettings: () => <Text>your settings</Text>,
    ProfileFoot: ({ onPickRoles }: { onPickRoles?: () => void }) => (
      <>
        <Text>the foot, with Sign out</Text>
        {onPickRoles ? (
          <Pressable
            accessibilityLabel="Pick your roles"
            onPress={onPickRoles}
          />
        ) : null}
      </>
    ),
  };
});
vi.mock("@/lib/more/profile-photo", () => ({
  pickAndSetProfilePhoto: vi.fn(() => Promise.resolve({ status: "updated" })),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentUser: () => ({ data: state.me, isError: state.meFailed }),
  useMemberByUserId: () => ({ data: state.member }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useDirectory: () => ({
    classWord: "Pledge class",
    classNameOf: (id: string | null) => (id === "c1" ? "Fall 2025" : null),
    heldRolesOf: (ids: readonly string[]) =>
      ids.map((id) => ({ id, name: `Role ${id}`, color: null })),
    can: { giveRole: state.giveRole },
    roles: [
      { id: "rec", name: "Role rec" },
      { id: "social", name: "Social Chair" },
    ],
    givableRolesFor: () => [
      { id: "rec", name: "Role rec" },
      { id: "social", name: "Social Chair" },
    ],
    takeableRolesFor: () => [
      { id: "rec", name: "Role rec" },
      { id: "social", name: "Social Chair" },
    ],
  }),
  usePickableRoles: () => ({
    roles: state.pickable,
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetPickedRole: () => ({ mutate: state.pick, isPending: false }),
  useUserSettings: () => ({
    data: state.settingsData,
    failureCount: 0,
    errorUpdateCount: 0,
    fetchStatus: state.settingsOut ? "fetching" : "idle",
  }),
  useUpdateUserSettings: () => ({
    mutate: state.settings,
    mutateAsync: state.settings,
    isPending: false,
  }),
  useActiveChapterId: () => "chapter-1",
  useRequestAvatarUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmAvatar: () => ({ mutateAsync: vi.fn() }),
  useRemoveAvatar: () => ({ mutate: vi.fn() }),
}));

// Edit profile's save and what you may read, mocked where the shared
// `useOwnProfileForm` and `useOwnDetails` read them.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePermissionList: () => ["members:view"],
  useUpdateUser: () => ({ mutateAsync: state.save, isPending: state.saving }),
}));

// Your nickname's row (#8231), off unless a test turns the chapter's on.
vi.mock("@repo/hooks/use-nickname", () => ({
  useOwnNicknameRow: () => ({
    ...state.nickname,
    label: "Nickname",
    pending: false,
    save: state.saveNickname,
  }),
}));

// Your More details (#7898 row 3) and the Roles list you give yourself from.
vi.mock("@repo/hooks/own-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnCustomFields: () => ({ data: state.fields }),
  useUpdateOwnCustomFields: () => ({
    mutateAsync: async (values: unknown) => state.saveFields(values),
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGiveRole: () => ({ mutateAsync: state.give, isPending: false }),
  useUpdateMemberRoles: () => ({
    mutateAsync: state.updateRoles,
    isPending: false,
  }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { nameCardColour } from "@repo/hooks/name-card";
import { person } from "@repo/theme/paper";
import { size } from "@repo/theme/phone";
import {
  birthdayDraftProblem,
  GRADUATION_YEAR_MESSAGE,
  PHONE_INVALID_MESSAGE,
  REAL_NAME_COPY,
} from "@repo/validation";
import { EditProfileScreen } from "@/frapp/profile/edit-profile-screen";
import { ProfileScreen } from "@/frapp/profile/profile-screen";
import { OwnNotifications } from "@/frapp/shell/own-notifications";
import { FrappUi } from "@/frapp/ui/provider";
import { Toaster } from "@repo/ui/phone/toast";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";

const MAYA = {
  id: "u-maya",
  display_name: "Maya Kim",
  first_name: "Maya",
  last_name: "Kim",
  phone: "+15185550117",
  major: "Computer Science",
  bio: "Sophomore from Rochester.",
  graduation_year: 2028,
  birthday_month: 3,
  birthday_day: 4,
  birthday_visibility: "nobody",
};

let tree: ReactTestRenderer | undefined;
/** The providers the Profile tab draws under, as the app gives them. */
const provided = (node: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{} as never}>
      <FrappUi>{node}</FrappUi>
    </FrappClientProvider>
  </QueryClientProvider>
);
const draw = async (node: React.ReactNode) => {
  await act(async () => {
    tree = create(provided(node));
  });
};
const text = () => screenText(tree!);
const pressables = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string",
  );
const press = async (label: string) => {
  const node = pressables().find(
    (each) => each.props.accessibilityLabel === label,
  );
  if (!node)
    throw new Error(
      `No "${label}" in ${JSON.stringify(pressables().map((n) => n.props.accessibilityLabel))}`,
    );
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
const pressStarting = async (start: string) => {
  const node = pressables().find((each) =>
    (each.props.accessibilityLabel as string).startsWith(start),
  );
  if (!node) throw new Error(`Nothing starts "${start}"`);
  await act(async () => node.props.onPress());
};
const labels = () =>
  pressables().map((node) => node.props.accessibilityLabel as string);
const menuLabels = () =>
  tree!.root
    .findAll((node) => node.props.accessibilityRole === "menuitem")
    .filter((node) => (node.type as unknown) === "Pressable")
    .map((node) => node.props.accessibilityLabel as string);
const field = (label: string) =>
  tree!.root.find(
    (node) =>
      typeof node.props.onChangeText === "function" &&
      (node.props.accessibilityLabel === label ||
        node.props.placeholder === label),
  );
const type = async (label: string, value: string) => {
  await act(async () => field(label).props.onChangeText(value));
};

beforeEach(() => {
  vi.clearAllMocks();
  state.me = { ...MAYA };
  state.member = {
    id: "m-maya",
    user_id: MAYA.id,
    role_ids: ["rec", "intra", "a", "b", "c"],
    pledge_class_id: "c1",
    order_number: 4,
    is_alumni: false,
  };
  state.settingsData = { status: "online" };
  state.settingsOut = false;
  state.meFailed = false;
  state.pickable = [];
  state.giveRole = false;
  state.fields = undefined;
  state.nickname = { shown: false, value: null };
  state.save.mockResolvedValue({});
  state.saving = false;
  state.settings.mockResolvedValue({});
  dropAllKeptDrafts();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("your Profile tab", () => {
  it("goes quiet once drawn (#8114)", () =>
    expectSettles(provided(<ProfileScreen />)));

  it("says who you are on your card: what you study, your status, your bio, and your roles cut at three", async () => {
    await draw(<ProfileScreen />);
    const shown = text();
    expect(shown).toContain("Maya Kim");
    expect(shown).toContain("Computer Science, 2028");
    expect(shown).toContain("Online");
    expect(shown).toContain("Sophomore from Rochester.");
    expect(shown).toContain("Role rec");
    expect(shown).toContain("Role a");
    expect(shown).not.toContain("Role b");
    // The card's roles are one press, to all of them.
    await press("Roles, Role rec, Role intra, Role a, Role b, Role c");
    expect(text()).toContain("Role c");
  });

  it("cuts your card from the color behind your letters", async () => {
    await draw(<ProfileScreen />);
    const card = tree!.root.findAll(
      ({ props: { testID } }) => testID === "name-card.frame",
    )[0]!;
    expect(card.props.style).toContainEqual(
      expect.objectContaining({
        backgroundColor: person[nameCardColour(MAYA.id)].near,
      }),
    );
  });

  it("has your notifications, your settings and the way out, whether your profile loaded or not", async () => {
    const all = () => {
      expect(tree!.root.findAllByType(OwnNotifications)).toHaveLength(1);
      expect(text()).toContain("your settings");
      expect(text()).toContain("Sign out");
    };
    await draw(<ProfileScreen />);
    all();
    act(() => tree!.unmount());
    state.me = undefined;
    state.meFailed = true;
    await draw(<ProfileScreen />);
    all();
  });

  it("holds the whole card until your status is known, so nothing under it moves", async () => {
    state.settingsData = undefined;
    state.settingsOut = true;
    await draw(<ProfileScreen />);
    expect(text()).not.toContain("Maya Kim");
    expect(text()).toContain("your settings");
  });

  it("lists the facts you have, under About you", async () => {
    await draw(<ProfileScreen />);
    const shown = text();
    expect(shown).toContain("About you");
    expect(shown).toContain("(518) 555-0117");
    // Your class is a fact, said once, not again under your name (#7898 row 10).
    expect(shown.split("Fall 2025")).toHaveLength(2);
    // "Only you" is the closed eye's word, not text after the birthday.
    expect(shown).not.toContain("Only you");
    expect(labels()).toContain("Only you");
    // Your class is a plain fact: no lock, no pencil (Paul, 2026-12-14).
    expect(labels()).not.toContain("Set by your chapter");
    expect(labels().some((label) => label.startsWith("Pledge class"))).toBe(
      false,
    );
  });

  it("makes each fact you can change a row that opens Edit profile on it (#7898 row 9)", async () => {
    await draw(<ProfileScreen />);
    await press("Major, Computer Science");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith(
      "/edit-profile?focus=major",
    );
  });

  it("a new member's missing facts are left out, not drawn as Add rows (Paul, 2026-12-14)", async () => {
    state.me = { id: MAYA.id, display_name: "Dylan Frost" };
    await draw(<ProfileScreen />);
    expect(labels().filter((label) => label.endsWith(", Add"))).toHaveLength(0);
    expect(text()).not.toContain("Major");
    expect(text()).not.toContain("Bio");
    // Edit in the bar still reaches every field.
    await press("Edit");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith("/edit-profile");
  });

  it("offers Pick your roles while there is one to pick, and joins or leaves it (#7898 row 2)", async () => {
    state.pickable = [
      { id: "intra", name: "Intramurals", held: true, joinable: true },
      { id: "games", name: "Video games", held: false, joinable: true },
    ];
    await draw(<ProfileScreen />);
    await press("Pick your roles");
    await press("Video games");
    expect(state.pick).toHaveBeenCalledWith(
      { id: "games", join: true },
      expect.anything(),
    );
    await press("Intramurals");
    expect(state.pick).toHaveBeenLastCalledWith(
      { id: "intra", join: false },
      expect.anything(),
    );
  });

  it("gives an officer Add role, the Roles list for themselves (#7898 row 2)", async () => {
    state.giveRole = true;
    state.give.mockResolvedValue([
      { member_id: "m-maya", outcome: "given", message: "Given" },
    ]);
    await draw(<ProfileScreen />);
    await pressStarting("Roles, ");
    await press("Add role");
    await press("Social Chair");
    // A give adds the one role on the server, never a whole list.
    expect(state.give).toHaveBeenCalledWith({
      role_id: "social",
      member_ids: ["m-maya"],
    });
    expect(state.updateRoles).not.toHaveBeenCalled();
  });

  it("shows no Add role to a member who can't give one", async () => {
    await draw(<ProfileScreen />);
    await pressStarting("Roles, ");
    expect(labels()).not.toContain("Add role");
  });

  it("sets your nickname from its row, while the chapter shows them (#8231)", async () => {
    state.nickname = { shown: true, value: null };
    state.saveNickname.mockResolvedValue({ problem: null, saved: true });
    await draw(<ProfileScreen />);
    await press("Nickname, Add");
    await type("Nickname", "Mayk");
    await press("Save");
    expect(state.saveNickname).toHaveBeenCalledWith("Mayk");
  });

  it("keeps the nickname dialog open with the line a refused one gets", async () => {
    state.nickname = { shown: true, value: "Mayk" };
    state.saveNickname.mockResolvedValue({ problem: "No links", saved: false });
    await draw(<ProfileScreen />);
    await press("Nickname, Mayk");
    await press("Save");
    expect(text()).toContain("No links");
  });

  it("has no nickname row while the chapter shows none", async () => {
    state.nickname = { shown: false, value: "Mayk" };
    await draw(<ProfileScreen />);
    expect(text()).not.toContain("Nickname");
  });

  it("shows your More details as facts you change in place (#7898 row 3)", async () => {
    state.fields = [
      {
        field_id: "f-size",
        key: "size",
        label: "T-shirt size",
        type: "select",
        visibility: "chapter",
        required: false,
        choices: ["S", "M", "L"],
        max_length: null,
        value: "M",
      },
      {
        field_id: "f-allergy",
        key: "allergy",
        label: "Allergies",
        type: "text",
        visibility: "exec",
        required: false,
        choices: null,
        max_length: null,
        value: null,
      },
      {
        field_id: "f-drive",
        key: "drive",
        label: "Can drive",
        type: "boolean",
        visibility: "chapter",
        required: false,
        choices: null,
        max_length: null,
        value: "false",
      },
    ];
    await draw(<ProfileScreen />);
    // Your chapter's fields sit in the one card, with no heading of their own.
    expect(text()).not.toContain("More details");
    // A pick opens its choices and saves on the pick.
    await press("T-shirt size, M");
    const large = tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          node.props.accessibilityLabel === "L" &&
          typeof node.props.onPress === "function",
      )
      .at(0)!;
    await act(async () => large.props.onPress());
    expect(state.saveFields).toHaveBeenLastCalledWith([
      { field_id: "f-size", value: "L" },
    ]);
    // Nothing set reads Add; typed opens a short dialog, saved on Save.
    await press("Allergies, Add");
    await type("Allergies", "Peanuts");
    await press("Save");
    expect(state.saveFields).toHaveBeenLastCalledWith([
      { field_id: "f-allergy", value: "Peanuts" },
    ]);
    // Yes or no is a switch in its row.
    const drive = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        node.props.accessibilityLabel === "Can drive" &&
        typeof node.props.onValueChange === "function",
    );
    await act(async () => drive.props.onValueChange(true));
    expect(state.saveFields).toHaveBeenLastCalledWith([
      { field_id: "f-drive", value: "true" },
    ]);
  });

  const only = (over: Record<string, unknown>) => {
    state.fields = [
      {
        field_id: "f-one",
        key: "one",
        label: "Can drive",
        type: "boolean",
        visibility: "exec",
        required: false,
        choices: null,
        max_length: null,
        value: "false",
        ...over,
      },
    ];
  };

  it("says who sees a yes-or-no too, when that isn't the whole chapter", async () => {
    only({});
    await draw(<ProfileScreen />);
    expect(labels()).toContain("Officers see this");
    act(() => tree!.unmount());
    only({ visibility: "chapter" });
    await draw(<ProfileScreen />);
    expect(labels()).not.toContain("Officers see this");
  });

  it("says why the API refused a typed one under its field, and keeps it open", async () => {
    only({ label: "Allergies", type: "text", value: null });
    state.saveFields.mockRejectedValueOnce({
      statusCode: 400,
      message: "Keep it under 20 characters",
    });
    await draw(<ProfileScreen />);
    await press("Allergies, Add");
    await type("Allergies", "Peanuts");
    await press("Save");
    expect(text()).toContain("Keep it under 20 characters");
    expect(
      tree!.root
        .findAll(({ props }) => typeof props.onChangeText === "function")
        .at(-1)!.props.value,
    ).toBe("Peanuts");
  });

  it("can't be left while a typed one is saving", async () => {
    only({ label: "Allergies", type: "text", value: null });
    state.saveFields.mockReturnValueOnce(new Promise(() => {}));
    await draw(<ProfileScreen />);
    await press("Allergies, Add");
    await type("Allergies", "Peanuts");
    await press("Save");
    await press("Cancel");
    const leave = tree!.root.findAll(
      ({ props }) => typeof props.onBack === "function",
    )[0]!;
    await act(async () => leave.props.onBack());
    expect(text()).toContain("Save");
  });

  it("takes a photo with the camera, or chooses one from the library (R15Profile)", async () => {
    const { pickAndSetProfilePhoto } = await import("@/lib/more/profile-photo");
    await draw(<ProfileScreen />);
    await press("Change photo");
    await press("Take a photo");
    expect(vi.mocked(pickAndSetProfilePhoto).mock.calls.at(-1)?.[1]).toBe(
      "camera",
    );
    await press("Change photo");
    await press("Choose from your photos");
    expect(vi.mocked(pickAndSetProfilePhoto).mock.calls.at(-1)?.[1]).toBe(
      "library",
    );
  });

  it("a photo adds Remove photo, last and red", async () => {
    state.me = { ...MAYA, avatar_url: "https://example.com/a.jpg" };
    await draw(<ProfileScreen />);
    await press("Change photo");
    expect(menuLabels()).toEqual([
      "Take a photo",
      "Choose from your photos",
      "Remove photo",
    ]);
  });

  it("the status under your name opens the four choices and sets one", async () => {
    await draw(<ProfileScreen />);
    const { top, bottom } = pressables().find(
      ({ props }) => props.accessibilityLabel === "Status, Online",
    )!.props.hitSlop;
    expect(size.chip + top + bottom).toBeGreaterThanOrEqual(size.touch);
    await press("Status, Online");
    expect(text()).toContain("Do Not Disturb");
    await press("Idle");
    expect(state.settings).toHaveBeenCalledWith({
      status: "idle",
      status_expires_at: null,
    });
  });
});

describe("a status with an end on the phone (R15Profile)", () => {
  it("Do Not Disturb lists how long, and sends when it ends", async () => {
    state.settingsData = { status: "dnd" };
    await draw(<ProfileScreen />);
    await press("Status, Do Not Disturb");
    expect(text()).toContain("How long");
    await press("How long, Until I turn it off");
    expect(text()).toContain("Until tomorrow");
    const before = Date.now();
    await press("For 8 hours");
    const [body] = state.settings.mock.calls.at(-1)!;
    expect(body.status).toBe("dnd");
    const ends = Date.parse(body.status_expires_at);
    expect(ends - before).toBeGreaterThanOrEqual(8 * 3_600_000 - 1000);
    expect(ends - before).toBeLessThan(8 * 3_600_000 + 60_000);
  });

  it("How long says when Do Not Disturb ends, not when your line clears", async () => {
    const dndEnds = new Date(Date.now() + 8 * 3_600_000);
    const lineEnds = new Date(Date.now() + 30 * 60_000);
    state.settingsData = {
      status: "dnd",
      status_expires_at: dndEnds.toISOString(),
      custom_status: "At practice",
      custom_status_expires_at: lineEnds.toISOString(),
    };
    await draw(<ProfileScreen />);
    const { untilLabel } = await import("@repo/hooks/member-status");
    const now = new Date();
    await press(
      `Status, Do Not Disturb · At practice · ${untilLabel(lineEnds.getTime(), now)}`,
    );
    expect(
      pressables().map((node) => node.props.accessibilityLabel as string),
    ).toContain(`How long, ${untilLabel(dndEnds.getTime(), now)}`);
  });

  it("the status under your name says when it ends", async () => {
    state.settingsData = {
      status: "online",
      custom_status: "At practice",
      custom_status_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    };
    await draw(<ProfileScreen />);
    expect(text()).toMatch(/At practice · Until /);
  });
});

describe("a custom status's Clear after on the phone", () => {
  // The status sheet's own Done, after the sheet header's.
  const pressDone = async () => {
    const done = pressables()
      .filter((node) => node.props.accessibilityLabel === "Done")
      .at(-1)!;
    await act(async () => done.props.onPress());
  };
  const NEVER_CLEARS = {
    status: "online",
    custom_status: "At practice",
    custom_status_expires_at: null,
  };

  it("an unchanged Done just closes, keeping a line that doesn't clear", async () => {
    state.settingsData = NEVER_CLEARS;
    await draw(<ProfileScreen />);
    await press("Status, At practice");
    expect(
      pressables().some(
        (node) => node.props.accessibilityLabel === "Clear after, Don't clear",
      ),
    ).toBe(true);
    await pressDone();
    expect(state.settings).not.toHaveBeenCalled();
  });

  it("a line that didn't save stays open, and Try again sends it again", async () => {
    state.settingsData = { status: "online" };
    state.settings.mockRejectedValueOnce(
      new TypeError("Network request failed"),
    );
    await draw(
      <>
        <ProfileScreen />
        <Toaster />
      </>,
    );
    await press("Status, Online");
    await act(async () =>
      field("Set a custom status").props.onChangeText("At the library"),
    );
    await pressDone();
    expect(text()).toContain("Your status didn't change. No connection.");
    await press("Try again");
    expect(state.settings).toHaveBeenCalledTimes(2);
    expect(state.settings.mock.calls[1]).toEqual(state.settings.mock.calls[0]);
    expect(text()).not.toContain("Your status didn't change");
    expect(() => field("Set a custom status")).toThrow();
  });

  it("holds the sheet while a line saves, and sends it once", async () => {
    state.settingsData = { status: "online" };
    let saved!: () => void;
    state.settings.mockReturnValueOnce(
      new Promise<void>((resolve) => (saved = resolve)),
    );
    await draw(<ProfileScreen />);
    await press("Status, Online");
    await act(async () =>
      field("Set a custom status").props.onChangeText("At the library"),
    );
    await pressDone();
    await pressDone();
    await press("Cancel");
    expect(text()).not.toContain("Discard your changes?");
    expect(field("Set a custom status").props.value).toBe("At the library");
    expect(state.settings).toHaveBeenCalledTimes(1);
    await act(async () => saved());
    expect(() => field("Set a custom status")).toThrow();
  });

  it("a changed Clear after alone is written", async () => {
    state.settingsData = NEVER_CLEARS;
    await draw(<ProfileScreen />);
    await press("Status, At practice");
    await press("Clear after, Don't clear");
    const hour = tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          typeof node.props.onPress === "function" &&
          node.props.accessibilityLabel === "1 hour",
      )
      .at(0)!;
    await act(async () => hour.props.onPress());
    await pressDone();
    expect(state.settings).toHaveBeenCalledWith({
      custom_status: "At practice",
      custom_status_expires_at: expect.any(String),
    });
  });
});

describe("Edit profile on the phone", () => {
  beforeEach(() => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
  });
  afterEach(() => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(false);
  });

  it("draws a name the chapter set as a fact with a lock, not a greyed field (#7898 row 11)", async () => {
    state.me = { ...MAYA, display_name_locked: true };
    await draw(<EditProfileScreen focus={null} />);
    expect(text()).toContain("Maya Kim");
    expect(labels()).toContain("Set by your chapter");
    expect(() => field("First name")).toThrow();
    expect(text()).not.toContain("Ask an officer");
  });

  it("changes your photo from here as from your page", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await press("Change photo");
    expect(menuLabels()).toEqual(["Take a photo", "Choose from your photos"]);
  });

  it("sends only what changed", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Major", "Economics");
    await press("Save");
    expect(state.save).toHaveBeenCalledWith({ major: "Economics" });
    // Back at once, without waiting for the save.
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("says it saved, and shows Save busy meanwhile", async () => {
    await draw(
      <>
        <EditProfileScreen focus={null} />
        <Toaster />
      </>,
    );
    expect(text()).not.toContain("Draft restored");
    await type("Major", "Economics");
    await press("Save");
    expect(text()).toContain(OWN_PROFILE_WORDS.saved);
    act(() => tree!.unmount());
    state.saving = true;
    await draw(<EditProfileScreen focus={null} />);
    const save = pressables().find(
      (node) => node.props.accessibilityLabel === "Save",
    )!;
    expect(save.props.accessibilityState.busy).toBe(true);
  });

  it("saves and goes back once for two presses in the same moment", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Major", "Economics");
    const save = pressables().find(
      (node) => node.props.accessibilityLabel === "Save",
    )!;
    await act(async () => {
      save.props.onPress();
      save.props.onPress();
    });
    expect(state.save).toHaveBeenCalledTimes(1);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("goes nowhere when there is nothing to go back to", async () => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(false);
    await draw(<EditProfileScreen focus={null} />);
    await press("Save");
    expect(useRouter().back).not.toHaveBeenCalled();
  });

  it("sends each field as itself", async () => {
    state.me = { ...MAYA, graduation_year: 2020, birthday_year: 2002 };
    await draw(<EditProfileScreen focus={null} />);
    await type("First name", "May");
    await type("Last name", "Kimura");
    await type("Phone", "5185550199");
    // Written the way it reads as it is typed.
    expect(field("Phone").props.value).toBe("(518) 555-0199");
    await type("Major", "Economics");
    await type("Graduating", "2021");
    await type("Day", "9");
    await type("Year, optional", "2001");
    const share = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === OWN_PROFILE_WORDS.shareBirthday &&
        typeof node.props.onValueChange === "function",
    )[0]!;
    await act(async () => share.props.onValueChange(true));
    await type("Bio", "Hello.");
    await type("Pronouns", "she/her");
    await type("City", "Troy");
    await type("Company", "Acme");
    await press("Save");
    expect(state.save).toHaveBeenCalledWith({
      first_name: "May",
      last_name: "Kimura",
      phone: "+15185550199",
      major: "Economics",
      graduation_year: 2021,
      birthday_month: 3,
      birthday_day: 9,
      birthday_year: 2001,
      birthday_visibility: "chapter",
      bio: "Hello.",
      pronouns: "she/her",
      current_city: "Troy",
      current_company: "Acme",
    });
  });

  it("says a wrong birthday under Birthday once Save is pressed", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Day", "45");
    const problem = birthdayDraftProblem(3, 45, null);
    expect(text()).not.toContain(problem!.message);
    await press("Save");
    expect(state.save).not.toHaveBeenCalled();
    expect(text()).toContain(problem!.message);
  });

  it.each([
    ["Phone", "555", PHONE_INVALID_MESSAGE],
    ["Graduating", "28", GRADUATION_YEAR_MESSAGE],
  ])("says what is wrong with %s under it", async (name, value, message) => {
    await draw(<EditProfileScreen focus={null} />);
    await type(name, value);
    await press("Save");
    expect(state.save).not.toHaveBeenCalled();
    expect(text().split("\n")).toContain(message);
    // Its field is read with it, and no other is.
    expect(field(`${name}, ${message}`)).toBeTruthy();
  });

  it.each(["First name", "Last name"])(
    "says what is wrong with %s over the bio",
    async (name) => {
      await draw(<EditProfileScreen focus={null} />);
      await type(name, "123");
      await press("Save");
      const [first] = tree!.root.findAll(
        ({ type, props }) =>
          typeof type === "string" &&
          (props.accessibilityRole === "alert" ||
            props.accessibilityLabel === OWN_PROFILE_WORDS.bio),
      );
      expect(first!.props.accessibilityRole).toBe("alert");
      expect(text()).toContain(REAL_NAME_COPY.notAName);
    },
  );

  it("Save with nothing changed just goes back", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await press("Save");
    expect(state.save).not.toHaveBeenCalled();
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("a failed save says so, and Try again sends it again", async () => {
    state.save.mockRejectedValueOnce(new TypeError("Network request failed"));
    await draw(
      <>
        <EditProfileScreen focus={null} />
        <Toaster />
      </>,
    );
    await type("Major", "Economics");
    await press("Save");
    expect(text()).toContain(OWN_PROFILE_WORDS.saveFailed);
    await press("Try again");
    expect(state.save).toHaveBeenCalledTimes(2);
    expect(state.save).toHaveBeenLastCalledWith({ major: "Economics" });
    expect(text()).not.toContain(OWN_PROFILE_WORDS.saveFailed);
  });

  it("a new save takes the last one's failure down at once", async () => {
    state.save.mockRejectedValueOnce(new TypeError("Network request failed"));
    state.save.mockReturnValueOnce(new Promise(() => {}));
    await draw(
      <>
        <EditProfileScreen focus={null} />
        <Toaster />
      </>,
    );
    await type("Major", "Economics");
    await press("Save");
    expect(text()).toContain(OWN_PROFILE_WORDS.saveFailed);
    await press("Save");
    expect(text()).not.toContain(OWN_PROFILE_WORDS.saveFailed);
  });

  it("offers no Try again for a save that can't win", async () => {
    state.save.mockRejectedValueOnce({ statusCode: 403, message: "No" });
    await draw(
      <>
        <EditProfileScreen focus={null} />
        <Toaster />
      </>,
    );
    await type("Major", "Economics");
    await press("Save");
    expect(text()).toContain(OWN_PROFILE_WORDS.saveFailed);
    expect(labels()).not.toContain("Try again");
  });

  it("writes a local phone number the way it reads once the field is left", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Phone", "5550142");
    await act(async () => field("Phone").props.onBlur());
    expect(field("Phone").props.value).toBe("555-0142");
  });

  it("Cancel with a change asks first and names it", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Major", "Computer Science and Economics");
    await press("Cancel");
    expect(text()).toContain("Discard your changes?");
    expect(text()).toContain("You changed your major and have not saved it.");
    await press("Keep editing");
    expect(field("Major").props.value).toBe("Computer Science and Economics");
    await press("Cancel");
    await press("Discard");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    // Thrown away, not kept.
    await draw(<EditProfileScreen focus={null} />);
    expect(text()).not.toContain("Draft restored");
    expect(field("Major").props.value).toBe("Computer Science");
  });

  it("leaving keeps the draft, and opening again restores it", async () => {
    await draw(<EditProfileScreen focus={null} />);
    await type("Major", "Computer Science and Economics");
    act(() => tree!.unmount());
    await draw(<EditProfileScreen focus={null} />);
    expect(text()).toContain("Draft restored");
    expect(field("Major").props.value).toBe("Computer Science and Economics");
    await press("Discard");
    expect(text()).not.toContain("Draft restored");
    expect(field("Major").props.value).toBe("Computer Science");
  });

  it("a kept draft follows a field another device changed, keeping only real edits", async () => {
    await draw(<EditProfileScreen focus={null} />);
    // A stray space is no edit; a new line in the bio is one.
    await type("Major", "Computer Science ");
    await type("Bio", "Sophomore from Rochester. Go Frapp.");
    act(() => tree!.unmount());
    state.me = {
      ...MAYA,
      major: "Economics",
      bio: "Junior from Rochester.",
    };
    await draw(<EditProfileScreen focus={null} />);
    // Without the rebase the old "Computer Science " would stay and a Save
    // would write it back over the other device's change.
    expect(field("Major").props.value).toBe("Economics");
    expect(field("Bio").props.value).toBe(
      "Sophomore from Rochester. Go Frapp.",
    );
  });

  it("No birthday clears month, day and year together", async () => {
    state.me = { ...MAYA, birthday_year: 2006 };
    await draw(<EditProfileScreen focus={null} />);
    await press("Month, March");
    const none = tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          typeof node.props.onPress === "function" &&
          node.props.accessibilityLabel === "No birthday",
      )
      .at(0)!;
    await act(async () => none.props.onPress());
    expect(() => field("Day")).toThrow();
    expect(() => field("Year, optional")).toThrow();
    await press("Save");
    expect(state.save).toHaveBeenCalledWith({
      birthday_month: null,
      birthday_day: null,
      birthday_year: null,
    });
  });

  it("City and Company show from the graduation year on, and stay while cleared", async () => {
    await draw(<EditProfileScreen focus={null} />);
    // Graduating 2028: not yet.
    expect(() => field("City")).toThrow();
    await type("Graduating", "2024");
    expect(field("City")).toBeTruthy();
    act(() => tree!.unmount());
    dropAllKeptDrafts();
    state.me = { ...MAYA, current_city: "Boston" };
    await draw(<EditProfileScreen focus={null} />);
    await type("City", "");
    expect(field("City")).toBeTruthy();
  });
});
