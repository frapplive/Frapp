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
  makeOwnLink: vi.fn(),
  asks: {} as Record<string, unknown>,
  invite: vi.fn(),
  dismiss: vi.fn(),
  retryAsks: vi.fn(),
  readAsks: vi.fn(),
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
  useMarkJoinRequestNoticesSeen: state.readAsks,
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
  useCreateProspectLink: () => ({
    mutateAsync: state.makeOwnLink,
    isPending: false,
  }),
}));
// Who asked to join a council (#8757); its rules are its own spec's.
vi.mock("@repo/hooks/use-join-requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-join-requests")>()),
  useJoinRequests: () => state.asks,
}));

import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { DIRECTORY_WORDS as WORDS, type Directory } from "@repo/hooks";
import {
  RUSH_INVITE_ADDRESS_HINT,
  RUSH_INVITE_LINK_TITLE,
  RUSH_INVITE_ONE_ADDRESS,
  type RushInviteProspect,
} from "@repo/hooks/rush-invite";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { CONTROL_WORDS, EMPTY_PLACES } from "@repo/validation";
import { InviteSheet } from "@/frapp/directory/invite-sheet";
import { InvitedList } from "@/frapp/directory/invited-list";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@repo/ui/phone/sheet";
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
const fields = () =>
  tree!.root.findAll(
    (each) =>
      typeof each.props.onChangeText === "function" &&
      each.props.accessibilityLabel === WORDS.inviteAddresses,
  );
const field = () => fields()[0]!;

beforeEach(() => {
  vi.clearAllMocks();
  state.links = [];
  state.asks = {
    rows: [],
    loading: false,
    failed: false,
    error: null,
    retry: state.retryAsks,
    retrying: false,
    inviting: () => false,
    invite: state.invite,
    dismiss: state.dismiss,
  };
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
    await press(/^New Member/);
    expect(text()).toContain(WORDS.noneOfThese);
    expect(text()).toContain(WORDS.otherRoles);
    // The roles are a step inside the invite: Back and Done lead back to it,
    // so it draws no Cancel that would close it all.
    expect(tree!.root.findByType(Sheet).props.onStepBack).toBeTypeOf(
      "function",
    );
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

describe("inviting from a prospect's page", () => {
  const drawFor = (over: Partial<RushInviteProspect> = {}) =>
    draw(
      <InviteSheet
        open
        onClose={vi.fn()}
        chapterName="Northfield"
        prospect={{
          candidateId: "p1",
          email: "oscar@example.edu",
          role: "Alumni",
          ...over,
        }}
      />,
    );

  it("opens with their address and the role, and sends their id with it", async () => {
    await drawFor();
    expect(text()).toContain("oscar@example.edu");
    expect(find(/^Alumni/)).toBeTruthy();
    // What it opened with isn't the member's own work: a close asks nothing.
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);
    await press(WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "Alumni",
        extraRoles: [],
        emails: ["oscar@example.edu"],
        rushCandidateId: "p1",
      },
      expect.anything(),
    );
  });

  it("goes to one address, and says so", async () => {
    // The line under the field; a press on Send says the same above it.
    const line = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "alert" &&
          node.props.children === RUSH_INVITE_ONE_ADDRESS,
      );
    await drawFor();
    // It has its one address, so its field takes no second.
    expect(field().props.editable).toBe(false);
    // The address can be swapped for another one, and a Cancel in between
    // has nothing to lose.
    await press(WORDS.removeAddress("oscar@example.edu"));
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);
    await act(async () =>
      field().props.onChangeText("owen@example.edu, oscar@example.edu "),
    );
    expect(line()).not.toHaveLength(0);
    await press(WORDS.send);
    expect(state.send).not.toHaveBeenCalled();
    await press(WORDS.removeAddress("oscar@example.edu"));
    expect(line()).toHaveLength(0);
    expect(tree!.root.findByType(Sheet).props.changed).toBe(true);
    await press(WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      expect.objectContaining({ emails: ["owen@example.edu"] }),
      expect.anything(),
    );
  });

  it("makes a link of theirs, never the chapter's shared one", async () => {
    state.links = [
      {
        id: "l1",
        role: "Alumni",
        status: "pending",
        token: "shared-token",
        expires_at: "2026-12-14T00:00:00Z",
      },
    ];
    state.makeOwnLink.mockResolvedValue({
      id: "l2",
      role: "Alumni",
      status: "pending",
      token: "own-token",
      expires_at: "2026-12-14T00:00:00Z",
    });
    await drawFor();
    // It works once, so it isn't the link anyone can join with.
    expect(text()).toContain(RUSH_INVITE_LINK_TITLE);
    await press(WORDS.makeLink);
    expect(text()).toMatch(/One-time link, works until \w+, December \d+/);
    expect(state.makeOwnLink).toHaveBeenCalledWith({
      role: "Alumni",
      extraRoles: [],
      rushCandidateId: "p1",
    });
    expect(state.makeLink).not.toHaveBeenCalled();
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/\/join\?token=own-token$/),
    );
  });

  it("starts empty at the usual role for someone a member added", async () => {
    await drawFor({ email: null, role: null });
    expect(field().props.placeholder).toBe(RUSH_INVITE_ADDRESS_HINT);
    expect(find(/^New Member/)).toBeTruthy();
    await press(WORDS.send);
    expect(state.send).not.toHaveBeenCalled();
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
    expect(text()).toContain(EMPTY_PLACES.invites.line);
  });

  it("lists who asked to join a council with nobody invited, to invite or dismiss (#8757)", async () => {
    const sam = {
      id: "ask-1",
      name: "Sam Reyes",
      school_email: "sam@northfield.edu",
      asked_at: now.toISOString(),
    };
    state.asks = { ...state.asks, rows: [sam] };
    await draw(<InvitedList dir={dir([])} />);
    expect(text()).toContain("Asked to join");
    expect(text()).toContain("sam@northfield.edu");
    expect(text()).not.toContain(EMPTY_PLACES.invites.line);
    await press("Invite Sam Reyes");
    expect(state.invite).toHaveBeenCalledWith(sam);
    await press("Actions for Sam Reyes");
    await press("Dismiss");
    expect(state.dismiss).toHaveBeenCalledWith(sam);
  });

  it("says nobody is invited only once it knows nobody asked", async () => {
    state.asks = { ...state.asks, loading: true };
    await draw(<InvitedList dir={dir([])} />);
    expect(text()).not.toContain(EMPTY_PLACES.invites.line);
    act(() => tree?.unmount());
    state.asks = {
      ...state.asks,
      loading: false,
      failed: true,
      error: { statusCode: 503, message: "down" },
    };
    await draw(<InvitedList dir={dir([])} />);
    expect(text()).toContain("Couldn't load who asked to join");
    expect(text()).not.toContain(EMPTY_PLACES.invites.line);
    await press("Try again");
    expect(state.retryAsks).toHaveBeenCalled();
  });

  it("reads the notices of who asked once it shows them, and not before (#9332)", async () => {
    const nobodyAsked = state.asks;
    const open = async (asks: Record<string, unknown>) => {
      act(() => tree?.unmount());
      state.readAsks.mockClear();
      state.asks = { ...nobodyAsked, ...asks };
      await draw(<InvitedList dir={dir([])} />);
    };
    await open({ loading: true });
    expect(state.readAsks).not.toHaveBeenCalled();
    await open({ failed: true, error: { statusCode: 503, message: "down" } });
    expect(state.readAsks).not.toHaveBeenCalled();
    const sam = {
      id: "ask-1",
      name: "Sam Reyes",
      school_email: "sam@northfield.edu",
      asked_at: now.toISOString(),
    };
    await open({ rows: [sam] });
    expect(state.readAsks).toHaveBeenCalledWith({ enabled: true });
    // Someone else answered it: there is nothing left to see.
    await open({});
    expect(state.readAsks).toHaveBeenCalledWith({ enabled: true });
  });
});
