import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Your Profile's Points and Hours on the phone (#6454 step 3D6, #7438;
 * R15Profile; two numbers that open pages, Paul 2026-12-14), web's
 * `profile-records.spec.tsx`: a number only where its module is on, every line behind the points, service entries as
 * symbols, Study as the study panel, a not-approved entry opened to who
 * said no and their words, Withdraw asked first, and Log hours greyed until
 * proof when the chapter asks.
 */
const state = vi.hoisted(() => ({
  modules: new Set<string>(["points", "hours"]),
  permissions: [] as string[],
  workflows: undefined as { key: string; enabled: boolean }[] | undefined,
  entries: [] as Record<string, unknown>[],
  create: vi.fn(),
  remove: vi.fn(),
  proofUrl: vi.fn(),
  pick: vi.fn(),
  upload: vi.fn(),
  studySession: null as { id: string } | null,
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
    isEnabled: (key: string) => state.modules.has(key),
    retry: vi.fn(),
  }),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ signOut: vi.fn() }),
}));
vi.mock("@/frapp/shell/use-leave-preview", () => ({
  useLeavePreview: () => ({ leave: vi.fn(), leaving: false }),
}));
vi.mock("@/lib/more/profile-photo", () => ({
  pickAndSetProfilePhoto: vi.fn(),
}));
vi.mock("@/lib/more/service-proof", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/service-proof")>()),
  pickProofPhoto: state.pick,
  uploadProofPhoto: state.upload,
}));
vi.mock("@/frapp/profile/study-panel", async () => {
  const { Text } = await import("react-native");
  return {
    StudyPanel: () => <Text>The study panel</Text>,
    // The session is the Profile screen's (#7438); here only whether one runs.
    useProfileStudy: () => ({
      study: { session: state.studySession },
      primer: null,
    }),
  };
});
vi.mock("@repo/hooks/use-nickname", () => ({
  useOwnNicknameRow: () => ({ shown: false, value: null, pending: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  ...(await import("@repo/hooks/profile-records-fixtures")).profileRecordsMocks(
    state,
    () => "u-maya",
  ),
  useChapterAccent: () => null,
  useCurrentUser: () => ({
    data: { id: "u-maya", display_name: "Maya Kim" },
    isError: false,
  }),
  useDirectory: () => ({
    classWord: "Pledge class",
    classNameOf: () => null,
    heldRolesOf: () => [],
    can: { giveRole: false },
    roles: [],
    givableRolesFor: () => [],
  }),
  useStudySessions: () => ({ data: [], isError: false }),
  useRequestServiceProofUploadUrl: () => ({ mutateAsync: vi.fn() }),
  // About's Pick your roles and More details (#7898), off here.
  usePickableRoles: () => ({
    roles: [],
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetPickedRole: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/own-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnCustomFields: () => ({ data: undefined }),
  useUpdateOwnCustomFields: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateMemberRoles: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { useRouter } from "expo-router";
import { serviceEntriesFixture } from "@repo/hooks/profile-records-fixtures";
import { profileOpening } from "@repo/hooks/profile-records";
import { ProfileScreen } from "@/frapp/profile/profile-screen";
import { ServiceEntryScreen } from "@/frapp/profile/service-entry-screen";
import { color } from "@/frapp/theme";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

let tree: ReactTestRenderer | undefined;
const draw = async (node: React.ReactNode) => {
  await act(async () => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
};
const text = () => screenText(tree!);
const labelled = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string",
  );
const find = (label: string | RegExp) => {
  const node = labelled().find((each) =>
    typeof label === "string"
      ? each.props.accessibilityLabel === label
      : label.test(each.props.accessibilityLabel),
  );
  if (!node)
    throw new Error(
      `No "${String(label)}" in ${JSON.stringify(labelled().map((n) => n.props.accessibilityLabel))}`,
    );
  return node;
};
const press = async (label: string | RegExp) => {
  const node = find(label);
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
/** The two numbers under your name, by what each says aloud. */
const FIGURE = /^[\d,]+( [a-z]+| service hours)$/;
const figureLabels = () =>
  labelled()
    .map((node) => node.props.accessibilityLabel as string)
    .filter((label) => FIGURE.test(label));
const POINTS = /^[\d,]+ (points|merits)$/;
const HOURS = /^[\d,]+ service hours$/;
/** The back arrow at the top of a Points or Hours page. */
const back = () => press("Back to Profile");
const menuLabels = () =>
  tree!.root
    .findAll((node) => node.props.accessibilityRole === "menuitem")
    .filter((node) => (node.type as unknown) === "Pressable")
    .map((node) => node.props.accessibilityLabel as string);
/** The ink a menu row's word is drawn in. */
const menuInk = (label: string) => {
  const row = tree!.root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "menuitem" &&
        node.props.accessibilityLabel === label &&
        (node.type as unknown) === "Pressable",
    )
    .at(0)!;
  const word = row.find(
    (node) =>
      (node.type as unknown) === "Text" && node.props.children === label,
  );
  const styles = [word.props.style].flat(Infinity) as ({
    color?: string;
  } | null)[];
  return styles.reduce<string | undefined>(
    (ink, each) => each?.color ?? ink,
    undefined,
  );
};
const field = (label: string) =>
  tree!.root.find(
    (node) =>
      typeof node.props.onChangeText === "function" &&
      node.props.accessibilityLabel === label,
  );

beforeEach(() => {
  vi.clearAllMocks();
  pointWords.current = { point: "point", points: "points" };
  state.modules = new Set(["points", "hours"]);
  state.permissions = ["service:log"];
  state.workflows = undefined;
  state.studySession = null;
  state.entries = serviceEntriesFixture();
  state.create.mockResolvedValue({});
  state.pick.mockResolvedValue({
    status: "picked",
    image: {
      uri: "file:///slip.jpg",
      filename: "slip.jpg",
      contentType: "image/jpeg",
      byteSize: 10,
    },
  });
  state.upload.mockResolvedValue({
    status: "uploaded",
    storagePath: "proof/slip.jpg",
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the two numbers", () => {
  it("sit under your name, one only where its module is on, with no tabs", async () => {
    await draw(<ProfileScreen />);
    expect(figureLabels()).toHaveLength(2);
    expect(figureLabels()[0]).toMatch(POINTS);
    expect(figureLabels()[1]).toMatch(HOURS);
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "tab"),
    ).toHaveLength(0);
    act(() => tree!.unmount());
    state.modules = new Set(["hours"]);
    await draw(<ProfileScreen />);
    expect(figureLabels()).toHaveLength(1);
    expect(figureLabels()[0]).toMatch(HOURS);
    act(() => tree!.unmount());
    state.modules = new Set();
    await draw(<ProfileScreen />);
    expect(figureLabels()).toEqual([]);
  });
});

describe("Points", () => {
  it("draws the total this semester, the place, and every line behind it", async () => {
    await draw(<ProfileScreen />);
    await press(POINTS);
    const shown = text();
    expect(shown).toContain("164");
    expect(shown).toContain("This semester");
    expect(shown).toContain(" · #3 of 23");
    expect(shown).toContain("Chapter meeting");
    expect(shown).toContain("Attendance · Sunday, November 29");
    expect(shown).toContain("+10");
    expect(shown).toContain("-5");
  });
});

describe("the chapter's word for points (#7551)", () => {
  it("names the number, the page and the total's unit in it", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    await draw(<ProfileScreen />);
    expect(figureLabels()[0]).toBe("164 merits");
    await press(POINTS);
    expect(text()).toContain("Merits");
    const shown = text();
    expect(shown).toContain("164");
    expect(shown).toContain(" merits");
    expect(shown).not.toContain(" points");
  });
});

describe("Hours", () => {
  it("draws the two numbers and each entry's state as a symbol with its word", async () => {
    await draw(<ProfileScreen />);
    await press(HOURS);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "3 of 5 service hours",
      ).length,
    ).toBeGreaterThan(0);
    expect(text()).toContain("1 hour waiting for approval");
    expect(find(/^Waiting for approval\. Sent /)).toBeTruthy();
    expect(find("Approved. Luke Anders")).toBeTruthy();
    expect(find("Not approved. Luke Anders")).toBeTruthy();
    await press("Campus cleanup, Sunday, November 22 · 1 hour");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith(
      "/service-entry?entry=wait",
    );
  });

  it("Study shows the study panel", async () => {
    await draw(<ProfileScreen />);
    await press(HOURS);
    await press("Study, 0");
    expect(text()).toContain("The study panel");
    expect(text()).not.toContain("Log hours");
  });
});

describe("a page from the route (3D7, #7439)", () => {
  const onPoints = () => text().includes("This semester");

  it("opens the page `open` names, Hours on its view", async () => {
    await draw(<ProfileScreen opening={profileOpening("points")} />);
    expect(onPoints()).toBe(true);
    act(() => tree!.unmount());
    await draw(<ProfileScreen opening={profileOpening("study")} />);
    expect(text()).toContain("The study panel");
  });

  it("falls back to your page when the chapter turned that module off", async () => {
    state.modules = new Set(["hours"]);
    await draw(<ProfileScreen opening={profileOpening("points")} />);
    expect(onPoints()).toBe(false);
    expect(figureLabels()).toHaveLength(1);
  });

  it("moves to the page a new route names, and says a picked page back", async () => {
    const onDoor = vi.fn();
    await draw(
      <ProfileScreen opening={profileOpening(null)} onDoor={onDoor} />,
    );
    await act(async () =>
      tree!.update(
        <FrappUi>
          <ProfileScreen opening={profileOpening("points")} onDoor={onDoor} />
        </FrappUi>,
      ),
    );
    expect(onPoints()).toBe(true);
    await back();
    expect(onDoor).toHaveBeenLastCalledWith(null);
    expect(onPoints()).toBe(false);
    await press(HOURS);
    expect(onDoor).toHaveBeenLastCalledWith("service");
  });

  it("opens Log hours once for New's mark, and drops the mark", async () => {
    const onLogOpened = vi.fn();
    await draw(
      <ProfileScreen
        opening={profileOpening("service", "1")}
        onLogOpened={onLogOpened}
      />,
    );
    expect(text()).toContain("Log service hours");
    expect(onLogOpened).toHaveBeenCalledTimes(1);
  });

  it("opens no Log hours for a member who can't log", async () => {
    state.permissions = [];
    const onLogOpened = vi.fn();
    await draw(
      <ProfileScreen
        opening={profileOpening("service", "1")}
        onLogOpened={onLogOpened}
      />,
    );
    expect(text()).not.toContain("Log service hours");
    expect(onLogOpened).not.toHaveBeenCalled();
  });
});

describe("a running study session", () => {
  it("says Study back to the route when it shows a session, so a later notice still moves it (3D7)", async () => {
    state.studySession = { id: "session-1" };
    const onDoor = vi.fn();
    await draw(
      <ProfileScreen opening={profileOpening("points")} onDoor={onDoor} />,
    );
    expect(text()).toContain("The study panel");
    expect(onDoor).toHaveBeenLastCalledWith("study");
  });

  it("opens Profile on Hours, on Study, so a live session is never hidden", async () => {
    state.studySession = { id: "session-1" };
    await draw(<ProfileScreen />);
    expect(text()).toContain("The study panel");
  });

  it("otherwise Profile opens on About", async () => {
    await draw(<ProfileScreen />);
    expect(text()).not.toContain("The study panel");
  });
});

describe("a service entry", () => {
  it("not approved: who said no and their words, View proof and Log it again", async () => {
    await draw(<ServiceEntryScreen entryId="no" />);
    const shown = text();
    expect(shown).toContain("Tabling for the toy drive");
    expect(shown).toContain("Luke Anders");
    expect(shown).toContain("The toy drive table was a chapter event.");
    await press("View");
    expect(state.proofUrl).toHaveBeenCalledWith("no", expect.anything());
    await press("Log it again");
    expect(field("What you did").props.value).toBe("Tabling for the toy drive");
  });

  it("waiting: Withdraw is last, red, and asked first", async () => {
    await draw(<ServiceEntryScreen entryId="wait" />);
    await press("More for Service entry");
    expect(menuLabels()).toEqual(["View proof", "Withdraw"]);
    expect(menuInk("Withdraw")).toBe(color.bad);
    expect(menuInk("View proof")).not.toBe(color.bad);
    await press("Withdraw");
    expect(text()).toContain("Withdraw these hours?");
    expect(state.remove).not.toHaveBeenCalled();
    const confirms = labelled().filter(
      (node) => node.props.accessibilityLabel === "Withdraw",
    );
    await act(async () => confirms.at(-1)!.props.onPress());
    expect(state.remove).toHaveBeenCalledWith("wait", expect.anything());
  });
});

describe("who may log and withdraw", () => {
  it("a member without service:log sees no Log hours, no Log it again, and no Withdraw", async () => {
    state.permissions = [];
    await draw(<ProfileScreen />);
    await press(HOURS);
    expect(text()).not.toContain("Log hours");
    act(() => tree!.unmount());
    await draw(<ServiceEntryScreen entryId="no" />);
    expect(text()).not.toContain("Log it again");
    act(() => tree!.unmount());
    await draw(<ServiceEntryScreen entryId="wait" />);
    await press("More for Service entry");
    expect(menuLabels()).toEqual(["View proof"]);
  });

  it("an approver without service:log may still withdraw a waiting entry", async () => {
    state.permissions = ["service:approve"];
    await draw(<ServiceEntryScreen entryId="wait" />);
    await press("More for Service entry");
    expect(menuLabels()).toEqual(["View proof", "Withdraw"]);
  });
});

describe("Log hours", () => {
  it("keeps Send greyed until proof is added when the chapter asks for it", async () => {
    state.permissions = ["service:log", "chapter-config:view"];
    state.workflows = [{ key: "wf_hours_receipt", enabled: true }];
    await draw(<ProfileScreen />);
    await press(HOURS);
    await press("Log hours");
    expect(find("Send for approval").props.accessibilityState.disabled).toBe(
      true,
    );
    await act(async () =>
      field("What you did").props.onChangeText("Food bank"),
    );
    expect(text()).toContain("Required");
    expect(find("Send for approval").props.accessibilityState.disabled).toBe(
      true,
    );
    await press("Send for approval");
    expect(state.create).not.toHaveBeenCalled();
    await press("Add a photo");
    expect(text()).toContain("slip.jpg");
    expect(find("Send for approval").props.accessibilityState.disabled).toBe(
      false,
    );
    await press("Send for approval");
    expect(state.upload).toHaveBeenCalled();
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Food bank",
        duration_minutes: 60,
        proof_path: "proof/slip.jpg",
      }),
    );
  });
});
