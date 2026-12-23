import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Inviting and who hasn't joined yet, on the phone (#6454 step 3D4;
 * R15Directory), web's `invite-dialog.spec.tsx` and `invited-list.spec.tsx`
 * as a sheet and a list: addresses become chips and a wrong one holds
 * Send; Joins as picks a base role and other roles (#8315); the link that
 * grants those roles is copied, never shown; the Invited rows say what
 * happened, and Take it back asks first.
 */
const state = vi.hoisted(() => ({
  send: vi.fn(),
  revoke: vi.fn(),
  resend: vi.fn(),
  links: [] as Record<string, unknown>[],
  makeLink: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/invite-role-choices", async (importOriginal) => {
  const NM = { id: "nm", name: "New Member", label: "New Member" };
  const AL = { id: "al", name: "Alumni", label: "Alumni" };
  const SC = { id: "sc", name: "Social Chair", label: "Social Chair" };
  const EV = { id: "ev", name: "Everyone", label: "No role" };
  const roles = {
    choices: [EV, AL, NM, SC],
    defaultRole: "New Member",
    everyone: EV,
    bases: [NM, AL],
    extras: [SC],
  };
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/invite-role-choices")
    >()),
    useInviteRoleChoices: () => roles,
  };
});
// The invite writes are mocked where they live, so the Invited list's shared
// hook (`@repo/hooks/invited-list`) gets them too.
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useEmailInvites: () => ({
    mutate: (...args: unknown[]) => {
      state.send(...args);
      state.resend(...args);
    },
    isPending: false,
  }),
  useRevokeInvite: () => ({ mutate: state.revoke, isPending: false }),
  useChapterLinks: () => ({ data: { links: state.links } }),
  useCreateChapterLink: () => ({
    mutateAsync: state.makeLink,
    isPending: false,
  }),
}));

import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { DIRECTORY_WORDS as WORDS, type Directory } from "@repo/hooks";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { CONTROL_WORDS } from "@repo/validation";
import { InviteSheet } from "@/frapp/directory/invite-sheet";
import { InvitedList } from "@/frapp/directory/invited-list";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@/frapp/ui/sheet";
import { screenText } from "@/test/screen-text";

let tree: ReactTestRenderer | undefined;
const draw = async (node: React.ReactNode) => {
  await act(async () => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
};
const text = () => screenText(tree!);
const find = (label: string | RegExp) =>
  tree!.root.find(
    (each) =>
      typeof each.props.onPress === "function" &&
      typeof each.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? each.props.accessibilityLabel === label
        : label.test(each.props.accessibilityLabel)),
  );
const press = async (label: string | RegExp) => {
  const node = find(label);
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
const field = () =>
  tree!.root.find(
    (each) =>
      typeof each.props.onChangeText === "function" &&
      each.props.accessibilityLabel === WORDS.inviteAddresses,
  );

beforeEach(() => {
  vi.clearAllMocks();
  state.links = [];
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("inviting on the phone", () => {
  it("turns typed addresses into chips, holds Send on a wrong one, and sends at the default role", async () => {
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    expect(text()).toContain(WORDS.inviteTo("Northfield"));
    await act(async () => field().props.onChangeText("owen@example.edu "));
    await act(async () => field().props.onChangeText("liam.ortiz@"));
    // Still being typed: nothing is said in red yet.
    expect(text()).not.toContain(WORDS.notAnAddress);
    await act(async () => field().props.onChangeText("liam.ortiz@ "));
    expect(text()).toContain("owen@example.edu");
    expect(text()).toContain(WORDS.notAnAddress);
    // The next one is half typed: only the one taken is said to be wrong.
    await act(async () => field().props.onChangeText("sam"));
    expect(text()).toContain(WORDS.notAnAddress);
    expect(text()).not.toContain(WORDS.notAddresses(2));
    await act(async () => field().props.onChangeText(""));
    await press(WORDS.send);
    expect(state.send).not.toHaveBeenCalled();

    await press(WORDS.removeAddress("liam.ortiz@"));
    expect(text()).toContain("New Member");
    await press(WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      { role: "New Member", extraRoles: [], emails: ["owen@example.edu"] },
      expect.anything(),
    );
  });

  it("picks a base role and other roles in the sheet's place, and sends with them all (#8315)", async () => {
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    expect(tree!.root.findByType(Sheet).props.cancel).toBe(true);
    await press(/^New Member/);
    expect(text()).toContain(WORDS.noneOfThese);
    expect(text()).toContain(WORDS.otherRoles);
    // The roles are a step inside the invite: the head's arrow and Done lead
    // back to it, so it draws no Cancel that would close it all.
    expect(tree!.root.findByType(Sheet).props.cancel).toBe(false);
    await press("Alumni");
    await press("Social Chair");
    await press(WORDS.done);
    expect(text()).toContain("Alumni, Social Chair");
    await act(async () => field().props.onChangeText("owen@example.edu "));
    await press(WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "Alumni",
        extraRoles: ["Social Chair"],
        emails: ["owen@example.edu"],
      },
      expect.anything(),
    );
  });

  it("joins with no base role as the roles ticked, Everyone beside them", async () => {
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    await press(/^New Member/);
    await press(WORDS.noneOfThese);
    await press("Social Chair");
    await press(CONTROL_WORDS.back);
    expect(text()).toContain("Social Chair");
    await act(async () => field().props.onChangeText("owen@example.edu "));
    await press(WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      // The first tick is the invite's own role; the redeem adds Everyone.
      {
        role: "Social Chair",
        extraRoles: [],
        emails: ["owen@example.edu"],
      },
      expect.anything(),
    );
  });

  it("offers to make a link when no link grants these roles, and makes it with them", async () => {
    state.links = [
      {
        role: "New Member",
        extraRoles: ["Social Chair"],
        status: "pending",
        token: "secret-token",
        expires_at: "2026-12-14T00:00:00Z",
      },
    ];
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    expect(
      tree!.root.findAll(
        (each) => each.props.accessibilityLabel === WORDS.copyLink,
      ),
    ).toHaveLength(0);
    await press(WORDS.makeLink);
    // Only the link for the very same roles would be replaced (#8315).
    expect(state.makeLink).toHaveBeenCalledWith({
      role: "New Member",
      extraRoles: [],
    });
  });

  it("copies the role's link, and never shows its token", async () => {
    state.links = [
      {
        id: "l1",
        role: "New Member",
        extraRoles: [],
        status: "pending",
        token: "secret-token",
        expires_at: "2026-12-14T00:00:00Z",
      },
    ];
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    expect(text()).not.toContain("secret-token");
    await press(WORDS.copyLink);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      expect.stringContaining("secret-token"),
    );
    expect(text()).toMatch(/The link works until /);
    // The button itself says so, not only a toast (#8554).
    expect(find(COPY_STATE_WORDS.copied)).toBeTruthy();
  });

  it("copies the link that Make a link makes, in the same press, and says so (#8554)", async () => {
    const made = {
      id: "l9",
      role: "New Member",
      extraRoles: [],
      status: "pending",
      token: "made-token",
      expires_at: "2026-12-14T00:00:00Z",
    };
    // What the hook does: the new link is in the list when the press hears back.
    state.makeLink.mockImplementation(async () => {
      state.links = [made];
      return made;
    });
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    await press(WORDS.makeLink);
    expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/\/join\?token=made-token$/),
    );
    expect(find(COPY_STATE_WORDS.copied)).toBeTruthy();
  });

  it("says on the button that the clipboard refused, and copies on the next press (#8554)", async () => {
    state.links = [
      {
        id: "l1",
        role: "New Member",
        extraRoles: [],
        status: "pending",
        token: "secret-token",
        expires_at: "2026-12-14T00:00:00Z",
      },
    ];
    vi.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false);
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    await press(WORDS.copyLink);
    await press(COPY_STATE_WORDS.failed);
    expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(2);
    expect(find(COPY_STATE_WORDS.copied)).toBeTruthy();
  });

  it("shares the role's link through the phone's own share sheet, beside Copy (#7898)", async () => {
    state.links = [
      {
        id: "l1",
        role: "New Member",
        extraRoles: [],
        status: "pending",
        token: "secret-token",
        expires_at: "2026-12-14T00:00:00Z",
      },
    ];
    await draw(<InviteSheet open onClose={vi.fn()} chapterName="Northfield" />);
    await press("Share");
    expect(Share.share).toHaveBeenCalledWith({
      message: expect.stringMatching(/\/join\?token=secret-token$/),
    });
  });
});

const now = new Date();
const invite = (extra: Record<string, unknown> = {}) => ({
  id: "i1",
  token: "t1",
  role: "New Member",
  email: "owen@example.edu",
  reusable: false,
  status: "pending",
  created_at: now.toISOString(),
  expires_at: new Date(now.getTime() + 7 * 864e5).toISOString(),
  invited_by_id: "me",
  invited_by_name: "Maya Kim",
  joined_user_id: null,
  joined_name: null,
  joined_at: null,
  use_count: 0,
  ...extra,
});

const dir = (waiting: unknown[], recent: unknown[] = []) =>
  ({
    viewerId: "me",
    invited: {
      status: "ready",
      error: null,
      retry: vi.fn(),
      waiting,
      recent,
    },
  }) as unknown as Directory;

describe("who hasn't joined yet, on the phone", () => {
  it("lists Waiting and the last 14 days with their lines", async () => {
    await draw(
      <InvitedList
        dir={dir(
          [invite()],
          [
            invite({
              id: "i2",
              status: "joined",
              joined_name: "Grant Pruitt",
              joined_at: now.toISOString(),
            }),
          ],
        )}
      />,
    );
    expect(text()).toContain(WORDS.waitingSection);
    expect(text()).toContain(WORDS.recentSection);
    expect(text()).toContain("As New Member · Sent today by you");
    expect(text()).toContain("Grant Pruitt");
  });

  it("asks before taking an invite back, from the row's menu", async () => {
    await draw(<InvitedList dir={dir([invite()])} />);
    await press(WORDS.inviteActions("owen@example.edu"));
    await press(WORDS.takeBack);
    expect(text()).toContain(WORDS.takeBackTitle("owen@example.edu"));
    expect(state.revoke).not.toHaveBeenCalled();
    const buttons = tree!.root.findAll(
      (each) =>
        typeof each.props.onPress === "function" &&
        each.props.accessibilityLabel === WORDS.takeBack,
    );
    await act(async () => buttons.at(-1)!.props.onPress());
    expect(state.revoke).toHaveBeenCalledWith("i1", expect.anything());
  });

  it("sends an emailed invite again at its role", async () => {
    await draw(<InvitedList dir={dir([invite()])} />);
    await press(WORDS.inviteActions("owen@example.edu"));
    await press(WORDS.sendAgain);
    expect(state.resend).toHaveBeenCalledWith(
      { role: "New Member", emails: ["owen@example.edu"] },
      expect.anything(),
    );
  });

  it("says so when nobody is waiting", async () => {
    await draw(<InvitedList dir={dir([])} />);
    expect(text()).toContain(WORDS.noInvites);
  });
});
