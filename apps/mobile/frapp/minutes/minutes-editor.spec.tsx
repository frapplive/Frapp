import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesEditor,
  MinutesEditorRead,
} from "@repo/hooks/minutes-editor";

/**
 * The one-page minutes editor on the phone (#7288), web's `MinutesEditor`
 * (`apps/web/frapp/minutes/minutes-editor.tsx`). How it saves, posts and
 * refuses a stale save is `useMinutesEditor`'s, specified where it lives;
 * these pin what the screen draws from it and what its controls call.
 */
const state = vi.hoisted(() => ({
  read: { status: "loading" } as MinutesEditorRead,
  back: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({
    back: state.back,
    push: state.push,
    replace: state.replace,
    canGoBack: () => true,
  }),
}));
vi.mock("@/frapp/ui/toast", async () => {
  const actual =
    await vi.importActual<typeof import("@/frapp/ui/toast")>(
      "@/frapp/ui/toast",
    );
  return { ...actual, toast: state.toast };
});
vi.mock("@repo/hooks/minutes-editor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-editor")>()),
  useMinutesEditor: () => state.read,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: [] } }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      id === "u2" ? "Tess Vaughn" : id === "u3" ? "Sam Whitlock" : null,
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/event-who-choices")>();
  const members = [
    { user_id: "u2", display_name: "Tess Vaughn" },
    { user_id: "u3", display_name: "Sam Whitlock" },
  ];
  return {
    ...real,
    useWhoChoices: () => ({
      ...real.whoChoicesFrom([], [], members, {
        people: true,
        roles: false,
        rolesLoaded: true,
        tiersLoaded: true,
      }),
      loading: false,
      failed: false,
    }),
  };
});

import { formatClockShort } from "@repo/formatting";
import {
  EMPTY_MEETING_CONTENT,
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_DRAFT_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  UNSAVED_CHANGES_WORDS,
  type MeetingContent,
} from "@repo/validation";
import { MinutesEditorScreen } from "@/frapp/minutes/minutes-editor";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Ready = Extract<MinutesEditorRead, { status: "ready" }>;

/** The words under a node, joined: a checkbox's label. */
function screenTextOf(node: { children: unknown[] }): string {
  return node.children
    .map((child) =>
      typeof child === "string"
        ? child
        : screenTextOf(child as { children: unknown[] }),
    )
    .join("");
}

const CONTENT: MeetingContent = {
  ...EMPTY_MEETING_CONTENT,
  tldr: "Formal moves to Saturday, February 20.",
  decisions: [
    {
      text: "Three people on each kitchen crew",
      vote: { for: 31, against: 5, abstain: 0 },
    },
  ],
  action_items: [
    {
      text: "Order twelve chairs",
      owner_user_id: "u2",
      due_date: null,
    },
  ],
};

/** Minutes as `useMinutesEditor` answers them. Made-up words only. */
function ready(
  overrides: Partial<MinutesEditor> = {},
  meeting: Partial<MinutesEditor["meeting"]> = {},
): Ready {
  return {
    status: "ready",
    meeting: {
      id: "m1",
      event_id: "e1",
      event_name: "Chapter",
      event_start_time: "2026-11-29T23:48:00Z",
      status: "draft",
      created_by: "me",
      updated_at: "2026-11-30T02:00:00Z",
      ...meeting,
    } as MinutesEditor["meeting"],
    isDraft: (meeting.status ?? "draft") === "draft",
    draft: { meeting_type: "chapter", other_label: "", content: CONTENT },
    dirty: false,
    stale: false,
    saving: false,
    posting: false,
    savedAt: null,
    failure: null,
    edit: vi.fn(),
    addRow: vi.fn(),
    save: vi.fn(async () => ({}) as MinutesEditor["meeting"]),
    post: vi.fn(async () => true),
    revert: vi.fn(),
    loadTheirs: vi.fn(async () => true),
    clearFailure: vi.fn(),
    saveType: vi.fn(async () => true),
    ...overrides,
  };
}

describe("the minutes editor on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.read = { status: "loading" };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesEditorScreen meetingId="m1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };
  const input = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    );

  it("draws a draft top to bottom in the order members read it", async () => {
    const savedAt = new Date(2026, 10, 29, 21, 41);
    state.read = ready({ savedAt });
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at(MINUTES_PAGE_EDITOR_COPY.draftShort)).toBeGreaterThan(-1);
    expect(at("Chapter")).toBeGreaterThan(-1);
    expect(at(MINUTES_PAGE_EDITOR_COPY.writtenByYou)).toBeGreaterThan(
      at("Chapter"),
    );
    expect(at(MINUTES_PAGE_EDITOR_COPY.inShort)).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.writtenByYou),
    );
    expect(at(MINUTES_PAGE_EDITOR_COPY.decisions)).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.inShort),
    );
    expect(at("Passed 31 to 5")).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.decisions),
    );
    expect(at(MINUTES_PAGE_EDITOR_COPY.tasks)).toBeGreaterThan(
      at("Passed 31 to 5"),
    );
    // Tabled, Announcements and Discussion wait as rows with Add.
    expect(at(MINUTES_PAGE_EDITOR_COPY.tabled)).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.tasks),
    );
    expect(lines).toContain(MINUTES_PAGE_EDITOR_COPY.announcements);
    expect(lines).toContain(MINUTES_PAGE_EDITOR_COPY.discussion);
    expect(lines).toContain(
      MINUTES_PAGE_EDITOR_COPY.savedAt(formatClockShort(savedAt)),
    );
    expect(lines).toContain(MINUTES_PAGE_EDITOR_COPY.post);
    expect(input(MINUTES_EDITOR_COPY.decision.label(1)).props.value).toBe(
      "Three people on each kitchen crew",
    );
    expect(input(MINUTES_PAGE_EDITOR_COPY.inShort).props.value).toBe(
      "Formal moves to Saturday, February 20.",
    );
  });

  it("posts, says so, and goes back to the event", async () => {
    const read = ready();
    state.read = read;
    await draw();
    await press(MINUTES_PAGE_EDITOR_COPY.post);
    // The one-page editor never shows To tell, so it sends none (#7531).
    expect(read.post).toHaveBeenCalledWith();
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_PAGE_EDITOR_COPY.postedToast,
    });
    expect(state.back).toHaveBeenCalled();
  });

  it("says a failed post as a toast and stays", async () => {
    const read = ready({
      post: vi.fn(async () => false),
      failure: { kind: "post", error: new Error("offline") },
    });
    state.read = read;
    await draw();
    expect(state.toast).toHaveBeenCalledWith({
      line: expect.stringContaining(MEETING_COPY.postFailed),
    });
    await press(MINUTES_PAGE_EDITOR_COPY.post);
    expect(state.back).not.toHaveBeenCalled();
  });

  it("can't post minutes with no meeting until one is linked", async () => {
    const read = ready({}, { event_id: null });
    state.read = read;
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(MINUTES_PAGE_EDITOR_COPY.linkFirst);
    expect(text).toContain(MINUTES_PAGE_EDITOR_COPY.noMeeting);
    expect(text).not.toContain(MINUTES_PAGE_EDITOR_COPY.post);
    await press(MINUTES_PAGE_EDITOR_COPY.linkFirst);
    expect(read.post).not.toHaveBeenCalled();
  });

  it("goes back to Calendar from minutes with no meeting, whatever is under them", async () => {
    state.read = ready({}, { event_id: null });
    await draw();
    await press("Back to Calendar");
    expect(state.replace).toHaveBeenCalledWith("/x/calendar");
    expect(state.back).not.toHaveBeenCalled();
  });

  it("keeps the typing when someone else saved, and loads their version on asking", async () => {
    const read = ready({
      stale: true,
      dirty: true,
      savedAt: new Date(2026, 10, 29, 21, 41),
    });
    state.read = read;
    await draw();
    expect(screenText(tree!)).toContain(MEETING_COPY.stale);
    // The bar says the words aren't stored, never the save before.
    expect(screenText(tree!)).toContain(MINUTES_PAGE_EDITOR_COPY.notSaved);
    expect(screenText(tree!)).not.toContain("Saved at");
    // A draft refused as stale is the one draft a leave would lose: back asks.
    await press("Back to Chapter");
    expect(state.back).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.title);
    await press(UNSAVED_CHANGES_WORDS.keep);
    await act(async () =>
      input(MINUTES_EDITOR_COPY.decision.label(1)).props.onChangeText(
        "Four people on each kitchen crew",
      ),
    );
    expect(read.edit).toHaveBeenCalledWith({
      decisions: [
        {
          text: "Four people on each kitchen crew",
          vote: { for: 31, against: 5, abstain: 0 },
        },
      ],
    });
    await press(MEETING_COPY.loadTheirs);
    expect(read.loadTheirs).toHaveBeenCalled();
  });

  it("gives posted minutes Cancel and Save, and Cancel asks before throwing changes away", async () => {
    const read = ready({ isDraft: false, dirty: true }, { status: "posted" });
    state.read = read;
    await draw();
    const text = screenText(tree!);
    expect(text).not.toContain(MINUTES_PAGE_EDITOR_COPY.post);
    expect(text).not.toContain(MINUTES_PAGE_EDITOR_COPY.draftShort);
    await press(MINUTES_PAGE_EDITOR_COPY.cancel);
    expect(read.revert).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.title);
    await press(UNSAVED_CHANGES_WORDS.discard);
    expect(read.revert).toHaveBeenCalled();
    expect(state.back).toHaveBeenCalled();
  });

  it("saves posted minutes and goes back", async () => {
    const read = ready({ isDraft: false, dirty: true }, { status: "posted" });
    state.read = read;
    await draw();
    await press(MINUTES_PAGE_EDITOR_COPY.save);
    expect(read.save).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_PAGE_EDITOR_COPY.savedToast,
    });
    expect(state.back).toHaveBeenCalled();
  });

  it("adds, removes and counts decisions", async () => {
    const read = ready();
    state.read = read;
    await draw();
    await press(MINUTES_PAGE_EDITOR_COPY.addDecision);
    expect(read.addRow).toHaveBeenCalledWith("decisions");
    await press(MINUTES_PAGE_EDITOR_COPY.removeDecision(1));
    expect(read.edit).toHaveBeenCalledWith({ decisions: [] });
    await press(`${MINUTES_PAGE_EDITOR_COPY.vote}, Passed 31 to 5`);
    await act(async () =>
      input(MINUTES_EDITOR_COPY.decision.against).props.onChangeText("7"),
    );
    expect(read.edit).toHaveBeenLastCalledWith({
      decisions: [
        {
          text: "Three people on each kitchen crew",
          vote: { for: 31, against: 7, abstain: 0 },
        },
      ],
    });
  });

  it("names a task's person from the chapter, and adds a task", async () => {
    const read = ready();
    state.read = read;
    await draw();
    expect(
      labelled(`${MINUTES_PAGE_EDITOR_COPY.who}, Tess Vaughn`).length,
    ).toBeGreaterThan(0);
    await press(MINUTES_PAGE_EDITOR_COPY.addTask);
    expect(read.addRow).toHaveBeenCalledWith("action_items");
  });

  it("keeps a task's several people, and adds one more from the finder (#7289)", async () => {
    const read = ready({
      draft: {
        meeting_type: "chapter",
        other_label: "",
        content: {
          ...CONTENT,
          action_items: [
            {
              text: "Order twelve chairs",
              owner_user_id: null,
              due_date: null,
              assignee_ids: ["u2"],
            },
          ],
        },
      },
    });
    state.read = read;
    await draw();
    await press(`${MINUTES_PAGE_EDITOR_COPY.who}, Tess Vaughn`);
    const sam = tree!.root.find(
      (node) =>
        typeof node.props.onCheckedChange === "function" &&
        screenTextOf(node) === "Sam Whitlock",
    );
    await act(async () => sam.props.onCheckedChange(true));
    expect(read.edit).toHaveBeenLastCalledWith({
      action_items: [
        expect.objectContaining({
          owner_user_id: null,
          assignee_ids: ["u2", "u3"],
          audience: null,
        }),
      ],
    });
  });

  it("gives a task to everyone invited from the finder", async () => {
    const read = ready();
    state.read = read;
    await draw();
    await press(`${MINUTES_PAGE_EDITOR_COPY.who}, Tess Vaughn`);
    const everyone = tree!.root.find(
      (node) =>
        typeof node.props.onCheckedChange === "function" &&
        screenTextOf(node) === MINUTES_DRAFT_COPY.everyoneInvited,
    );
    await act(async () => everyone.props.onCheckedChange(true));
    expect(read.edit).toHaveBeenLastCalledWith({
      action_items: [
        expect.objectContaining({
          owner_user_id: null,
          assignee_ids: null,
          audience: "invited",
        }),
      ],
    });
  });

  it("opens Announcements on Add, and Tabled with a row to fill in", async () => {
    const read = ready();
    state.read = read;
    await draw();
    const [announcements, tabled] = [
      MINUTES_PAGE_EDITOR_COPY.announcements,
      MINUTES_PAGE_EDITOR_COPY.tabled,
    ].map(
      (title) =>
        tree!.root.findAll(
          (node) =>
            node.props.accessibilityLabel === title &&
            typeof node.props.onPress === "function",
        )[0]!,
    );
    await act(async () => announcements.props.onPress());
    expect(
      input(MINUTES_PAGE_EDITOR_COPY.announcements).props.placeholder,
    ).toBe(MINUTES_PAGE_EDITOR_COPY.announcementsPlaceholder);
    await act(async () => tabled.props.onPress());
    expect(read.addRow).toHaveBeenCalledWith("tabled");
  });

  it("offers no form for minutes the member may read but not change", async () => {
    state.read = {
      status: "readOnly",
      meeting: ready().meeting,
    };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_EDITOR_COPY.cantEdit);
    expect(labelled(MINUTES_PAGE_EDITOR_COPY.save)).toHaveLength(0);
  });

  it("says minutes that are gone, and minutes that didn't load", async () => {
    state.read = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_EDITOR_COPY.gone);
    act(() => tree!.unmount());
    state.read = {
      status: "error",
      error: new Error("offline"),
      retrying: false,
      retry: vi.fn(),
    };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_EDITOR_COPY.cantLoad);
  });
});
