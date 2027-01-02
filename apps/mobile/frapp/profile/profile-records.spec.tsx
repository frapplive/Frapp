import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Your Profile's Points and Hours on the phone (#6454 step 3D6, #7438;
 * R15Profile; numbers that open pages, Paul 2026-12-14), web's
 * `profile-records.spec.tsx`: a number only where its module is on, every
 * line behind the points, service entries as symbols, a not-approved entry
 * opened to who said no and their words, Withdraw asked first, and Log hours
 * greyed until proof when the chapter asks. What the Study list draws is
 * `study-list.spec.tsx`'s (#8758).
 */
const state = vi.hoisted(() => ({
  modules: new Set<string>(["points", "hours"]),
  permissions: [] as string[],
  workflows: undefined as { key: string; enabled: boolean }[] | undefined,
  entries: [] as Record<string, unknown>[],
  standingComing: false,
  numbersRetry: undefined as (() => void) | undefined,
  create: vi.fn(),
  remove: vi.fn(),
  proofUrl: vi.fn(),
  pick: vi.fn(),
  upload: vi.fn(),
  request: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
const plan = vi.hoisted(() => ({ chatOnly: false }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => plan.chatOnly,
  useReadOnlyNotice: () => null,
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
// Who may log is New's own rule, for the bar's Log hours too.
vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/shell-look")>()),
  useShellLook: () => ({
    places: [],
    access: {
      kind: "chapter",
      permissions: state.permissions,
      enabledModules: { hours: state.modules.has("hours") },
      chatOnly: plan.chatOnly,
    },
  }),
}));
vi.mock("@repo/hooks/use-my-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-my-roles")>()),
  useIncludesMe: () => true,
}));
// Your settings are `own-settings.spec.tsx`'s.
vi.mock("@/frapp/settings/own-settings", () => ({
  OwnSettings: () => null,
  ProfileFoot: () => null,
}));
vi.mock("@/frapp/shell/own-notifications", () => ({
  OwnNotifications: "OwnNotifications",
}));
vi.mock("@/lib/more/profile-photo", () => ({
  pickAndSetProfilePhoto: vi.fn(),
}));
vi.mock("@/lib/more/service-proof", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/service-proof")>()),
  pickProofPhoto: state.pick,
  uploadProofPhoto: state.upload,
}));
vi.mock("@/frapp/profile/study-list", async () => {
  const { Text } = await import("react-native");
  return { StudyList: () => <Text>The study list</Text> };
});
vi.mock("@repo/hooks/study-hours-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/study-hours-page")>()),
  useMyStudyPage: () => ({ query: { data: {} }, rows: [] }),
}));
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
// What the shared `useLogHoursForm` reads, mocked where each one lives.
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => ({
    data: state.workflows ? { workflows: state.workflows } : undefined,
  }),
}));
vi.mock("@repo/hooks/use-service-entries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCreateServiceEntry: () => ({ mutateAsync: state.create }),
  useRequestServiceProofUploadUrl: () => ({ mutateAsync: state.request }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePermissionList: () => state.permissions,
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
import {
  PROFILE_RECORDS_WORDS,
  profileOpening,
} from "@repo/hooks/profile-records";
import { DateField } from "@repo/ui/phone/date-field";
import { ProfileScreen } from "@/frapp/profile/profile-screen";
import { ServiceEntryScreen } from "@/frapp/profile/service-entry-screen";
import { color } from "@repo/theme/phone";
import { FrappUi } from "@/frapp/ui/provider";
import { Toaster } from "@repo/ui/phone/toast";
import { screenText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";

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
/** The numbers under your name, by what each says aloud. */
const FIGURE = /^[\d,.]+ (points|merits|(service|study) hours.*)$/;
const figureLabels = () =>
  labelled()
    .map((node) => node.props.accessibilityLabel as string)
    .filter((label) => FIGURE.test(label));
const POINTS = /^[\d,]+ (points|merits)$/;
const HOURS = /^[\d,]+ service hours$/;
const STUDY = /^[\d,.]+ study hours/;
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
  return flatStyle(word.props.style).color as string | undefined;
};
const field = (label: string) =>
  tree!.root.find(
    (node) =>
      typeof node.props.onChangeText === "function" &&
      node.props.accessibilityLabel === label,
  );

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  pointWords.current = { point: "point", points: "points" };
  state.modules = new Set(["points", "hours"]);
  state.permissions = ["service:log"];
  state.workflows = undefined;
  state.entries = serviceEntriesFixture();
  state.standingComing = false;
  state.numbersRetry = undefined;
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

describe("the numbers under your name", () => {
  it("sit under your name, one only where its module is on, with no tabs", async () => {
    await draw(<ProfileScreen />);
    expect(figureLabels()).toHaveLength(3);
    expect(figureLabels()[0]).toMatch(POINTS);
    expect(figureLabels()[1]).toMatch(HOURS);
    expect(figureLabels()[2]).toMatch(STUDY);
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "tab"),
    ).toHaveLength(0);
    act(() => tree!.unmount());
    state.modules = new Set(["hours"]);
    await draw(<ProfileScreen />);
    expect(figureLabels()).toHaveLength(2);
    expect(figureLabels()[0]).toMatch(HOURS);
    expect(figureLabels()[1]).toMatch(STUDY);
    act(() => tree!.unmount());
    state.modules = new Set();
    await draw(<ProfileScreen />);
    expect(figureLabels()).toEqual([]);
  });

  it("say they didn't load, and Try again asks for every one that didn't", async () => {
    state.numbersRetry = vi.fn();
    await draw(<ProfileScreen />);
    expect(figureLabels()).toEqual([]);
    expect(text()).toContain("Your points and hours didn't load");
    await press("Try again");
    expect(state.numbersRetry).toHaveBeenCalledTimes(2);
  });

  it("each open their own page, the two hours on their own list (#8758)", async () => {
    await draw(<ProfileScreen />);
    await press(STUDY);
    expect(text()).toContain("The study list");
    await back();
    // Service hours after Study: never the list last looked at.
    await press(HOURS);
    expect(text()).not.toContain("The study list");
    expect(text()).toContain("Campus cleanup");
  });
});

describe("Points", () => {
  it("draws the total this semester, the place, and every line behind it", async () => {
    await draw(<ProfileScreen />);
    await press(POINTS);
    const shown = text();
    expect(shown).toContain("164");
    expect(shown).toContain("This semester");
    expect(shown).toContain("#3 of 23");
    expect(shown).toContain("Chapter meeting");
    expect(shown).toContain("Nov\n29\nChapter meeting\nAttendance");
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
    expect(shown).toContain("\nmerits");
    expect(shown).not.toContain("\npoints");
  });
});

describe("Hours", () => {
  it("draws the two numbers and says where each entry stands", async () => {
    await draw(<ProfileScreen />);
    await press(HOURS);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          "3 of 5 service hours this semester",
      ).length,
    ).toBeGreaterThan(0);
    expect(text()).toContain("1 hour waiting for approval");
    for (const row of [
      "Food bank shift, Saturday, November 14, 2 hours, Approved",
      "Tabling for the toy drive, Sunday, November 1, 1 hour, Not approved",
    ]) {
      expect(find(row)).toBeTruthy();
    }
    await press(
      "Campus cleanup, Sunday, November 22, 1 hour, Waiting for approval",
    );
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith(
      "/service-entry?entry=wait",
    );
  });

  it("Study shows the study list, with no Log hours", async () => {
    await draw(<ProfileScreen />);
    await press(HOURS);
    await press("Service or study, Service");
    await press("Study. 0");
    expect(text()).toContain("The study list");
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
    expect(text()).toContain("The study list");
  });

  it("draws no Points until your place is known, so its card doesn't change", async () => {
    state.standingComing = true;
    await draw(<ProfileScreen opening={profileOpening("points")} />);
    expect(text()).not.toContain("164");
    expect(text()).not.toContain("Chapter meeting");
  });

  it("falls back to your page when the chapter turned that module off", async () => {
    state.modules = new Set(["hours"]);
    await draw(<ProfileScreen opening={profileOpening("points")} />);
    expect(onPoints()).toBe(false);
    expect(figureLabels()).toHaveLength(2);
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

describe("a service entry", () => {
  it("not approved: who said no and their words, View proof and Log it again", async () => {
    await draw(<ServiceEntryScreen entryId="no" />);
    const shown = text();
    expect(shown).toContain("Tabling for the toy drive");
    expect(shown).toContain("Luke Anders");
    expect(shown).toContain("The toy drive table was a chapter event.");
    await press("View proof");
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
  it("shows no Log hours while the chapter is chat only (#8877)", async () => {
    plan.chatOnly = true;
    state.permissions = ["service:log"];
    await draw(<ProfileScreen />);
    await press(HOURS);
    plan.chatOnly = false;
    expect(text()).not.toContain("Log hours");
  });

  it("logs hours from Hours, not from your page, whose own button is Edit", async () => {
    await draw(<ProfileScreen />);
    expect(text()).not.toContain("Log hours");
    await press("Edit");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith("/edit-profile");
    await press(HOURS);
    expect(find("Log hours")).toBeTruthy();
  });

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
    // View proof is all there is, so it is a button and there is no menu.
    expect(() => find("More for Service entry")).toThrow();
    expect(find("View proof")).toBeTruthy();
    expect(text()).not.toContain("Withdraw");
    expect(() => find("Withdraw")).toThrow();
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
    await press("Add a photo, Required");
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

  const start = async () => {
    await draw(
      <>
        <ProfileScreen />
        <Toaster />
      </>,
    );
    await press(HOURS);
    await press("Log hours");
    await act(async () =>
      field("What you did").props.onChangeText("Food bank"),
    );
  };
  const labels = () =>
    labelled().map((node) => node.props.accessibilityLabel as string);

  it("a close keeps the draft: the next open says so, and Discard empties it", async () => {
    await start();
    await press("Close");
    expect(() => field("What you did")).toThrow();
    await press("Log hours");
    expect(text()).toContain("Draft restored");
    expect(field("What you did").props.value).toBe("Food bank");
    await press("Discard");
    expect(field("What you did").props.value).toBe("");
    expect(text()).not.toContain("Draft restored");
  });

  it("says why a photo can't be proof, and takes a picked one off again", async () => {
    await start();
    state.pick.mockResolvedValueOnce({
      status: "refused",
      reason: "That photo is too large.",
    });
    await press("Add a photo");
    expect(text()).toContain("That photo is too large.");
    await press("Add a photo");
    expect(text()).toContain("slip.jpg");
    await press(/^Remove/);
    expect(text()).not.toContain("slip.jpg");
  });

  it.each([
    [true, 2],
    [false, 1],
  ])(
    "a photo that didn't go up (may pass: %s) says why",
    async (retryable, tries) => {
      await start();
      await press("Add a photo");
      state.upload.mockResolvedValueOnce({
        status: "refused",
        reason: "The photo didn't go up.",
        retryable,
      });
      await press("Send for approval");
      expect(text()).toContain("The photo didn't go up.");
      expect(state.create).not.toHaveBeenCalled();
      expect(labels().includes("Try again")).toBe(retryable);
      if (retryable) await press("Try again");
      expect(state.upload).toHaveBeenCalledTimes(tries);
    },
  );

  const choose = async (label: string) => {
    const option = tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          typeof node.props.onPress === "function" &&
          node.props.accessibilityLabel === label,
      )
      .at(0)!;
    await act(async () => option.props.onPress());
  };

  it("sends the day, the hours and the minutes picked, and says they were sent", async () => {
    await start();
    await act(async () =>
      tree!.root.findByType(DateField).props.onChange("2026-11-30"),
    );
    await press(/^Hours, /);
    await choose("3 hours");
    await press(/^Minutes, /);
    await choose("15 minutes");
    await press("Send for approval");
    expect(state.create).toHaveBeenCalledWith({
      date: "2026-11-30",
      duration_minutes: 195,
      description: "Food bank",
    });
    expect(text()).toContain(PROFILE_RECORDS_WORDS.sent);
  });

  it("puts the picked photo itself up, with the API's own request", async () => {
    await start();
    await press("Add a photo");
    await press("Send for approval");
    const [image, request] = state.upload.mock.calls[0]!;
    expect(image).toMatchObject({ uri: "file:///slip.jpg" });
    request({ filename: "slip.jpg" });
    expect(state.request).toHaveBeenCalledWith({ filename: "slip.jpg" });
  });

  it("holds still while it sends: it can't close, and the photo stays", async () => {
    let land = () => {};
    state.create.mockReturnValueOnce(
      new Promise<void>((resolve) => (land = resolve)),
    );
    await start();
    await press("Add a photo");
    expect(labels()).toContain(PROFILE_RECORDS_WORDS.removeProof);
    await press("Send for approval");
    expect(find("Send for approval").props.accessibilityState.busy).toBe(true);
    expect(
      find(PROFILE_RECORDS_WORDS.removeProof).props.accessibilityState.disabled,
    ).toBe(true);
    // Cancel is greyed, not a press that does nothing.
    expect(find("Cancel").props.accessibilityState.disabled).toBe(true);
    // Every field too, so what goes is what was read (#8900).
    expect(field("What you did").props.editable).toBe(false);
    for (const label of [/^Day/, /^Hours/, /^Minutes/]) {
      expect(find(label).props.accessibilityState.disabled).toBe(true);
    }
    await act(async () => land());
    expect(() => field("What you did")).toThrow();
  });
});
