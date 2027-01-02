import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesEditor,
  MinutesEditorRead,
} from "@repo/hooks/minutes-editor";
import type {
  MinutesReadersDto,
  MinutesReadersPicker,
} from "@repo/hooks/minutes-readers";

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
  /** What `GET /v1/meetings/:id/readers` answers, or null while loading. */
  readers: null as MinutesReadersDto | null,
  /** The picker's other answers, over what the readers say. */
  picker: {} as Partial<MinutesReadersPicker>,
  /** `saveReaders` as the editor handed it to the picker. */
  saveReaders: undefined as
    ((list: string[] | null) => Promise<boolean>) | undefined,
  /** What Move was opened with. */
  moving: [] as readonly unknown[],
  /** The phone's recorder, as `useMeetingRecorder` gives it. */
  recorder: { phase: "idle", refusal: null } as unknown,
  /** The minutes the editor asked the page's recorder for, each draw. */
  recorderFor: [] as (string | null)[],
  /** What the recorder puts on the page. */
  recorderStatus: null as string | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  // Who to tell lists its people and conversations.
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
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
vi.mock("@repo/ui/phone/toast", async () => {
  const actual = await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  );
  return {
    ...actual,
    toast: state.toast,
    errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
  };
});
vi.mock("@repo/hooks/minutes-editor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-editor")>()),
  useMinutesEditor: () => state.read,
}));
// The Readers picker (#7891) as `useMinutesReadersPicker` answers it, over
// the shared view; a tick goes through the `saveReaders` the editor hands
// it, as the real one does on a draft.
vi.mock("@repo/hooks/minutes-readers", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-readers")>();
  const { MINUTES_READERS_COPY: copy } = await import("@repo/validation");
  return {
    ...real,
    useMinutesReadersPicker: (
      _meeting: unknown,
      saveReaders?: (list: string[] | null) => Promise<boolean>,
    ): MinutesReadersPicker => {
      state.saveReaders = saveReaders;
      const view = state.readers
        ? real.minutesReadersView(state.readers)
        : null;
      return {
        status: view ? "ready" : "loading",
        view,
        error: null,
        retry: vi.fn(),
        canChange: !!saveReaders,
        canEditFolder: false,
        row: null,
        resources: null,
        canMove: false,
        saving: false,
        toggle: async (entry) =>
          view &&
          saveReaders &&
          (await saveReaders(real.toggledReaders(view.added, entry)))
            ? null
            : copy.cantSave,
        ...state.picker,
      };
    },
  };
});
vi.mock("@repo/hooks/recorder-session", () => ({
  useMeetingRecorder: () => ({ state: state.recorder, recorder: null }),
}));
// The recorder's own parts are `event-recorder.spec.tsx`'s: here, which
// minutes the editor asks it for, and that the editor under it stays put.
vi.mock("@/frapp/events/event-recorder", async () => {
  const { createElement } = await import("react");
  const { Text } = await import("react-native");
  return {
    useEventRecorder: ({ draftId }: { draftId: string | null }) => {
      state.recorderFor.push(draftId);
      return {
        bar: undefined,
        holding: false,
        recording: false,
        notes: undefined,
        status:
          draftId && state.recorderStatus
            ? createElement(Text, null, state.recorderStatus)
            : undefined,
        sheets: null,
        record: vi.fn(),
      };
    },
  };
});
// Its sheet is `link-meeting.spec.tsx`'s.
vi.mock("@/frapp/minutes/link-meeting", async () => {
  const { Text } = await import("react-native");
  return { LinkMeeting: () => <Text>Link pill</Text> };
});
vi.mock("@/frapp/resources/resource-move", () => ({
  MoveResourceSheet: ({ files }: { files: readonly unknown[] }) => {
    state.moving = files;
    return null;
  },
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: [] } }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      id === "u2" ? "Tess Vaughn" : id === "u3" ? "Sam Whitlock" : null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// The color its meeting's ticket takes: `minutes-ticket.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-ticket", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-ticket")>();
  return {
    ...real,
    useMinutesTicket: (meeting: Parameters<typeof real.minutesTicketOf>[0]) =>
      real.minutesTicketOf(
        meeting,
        { event_timing: "timed", event_start_date: null, event_end_date: null },
        "sky",
        new Date(2026, 10, 30),
      ),
  };
});
// The same names, as the shared writing model reads them.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      id === "u2" ? "Tess Vaughn" : id === "u3" ? "Sam Whitlock" : null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
// A message's words for a conversation read the chat (#7531).
vi.mock("@repo/hooks/minutes-tell", () => ({
  useMinutesTellLabel: (row: {
    to: { kind: string };
    toLabel: string | null;
  }) => (row.to.kind === "channel" ? "#general" : row.toLabel),
}));
vi.mock("@repo/hooks/use-chat", () => ({
  useChannels: () => ({
    data: [{ id: "ch1", name: "general", type: "TEXT", can_post: true }],
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u2", display_name: "Tess Vaughn", role_ids: [] },
      { user_id: "u3", display_name: "Sam Whitlock", role_ids: [] },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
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
  MINUTES_READERS_COPY,
  UNSAVED_CHANGES_WORDS,
  type MeetingActionItem,
  type MeetingContent,
} from "@repo/validation";
import { color } from "@repo/theme/phone";
import { AtInset } from "@repo/ui/phone/edge";
import { DraftRestored } from "@repo/ui/phone/unsaved-guard";
import { MinutesEditorScreen } from "@/frapp/minutes/minutes-editor";
import { resourceAccessPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";

type Ready = Extract<MinutesEditorRead, { status: "ready" }>;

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
      event_start_time: new Date(2026, 10, 29, 18, 48).toISOString(),
      status: "draft",
      created_by: "me",
      updated_at: "2026-11-30T02:00:00Z",
      ...meeting,
    } as MinutesEditor["meeting"],
    isDraft: (meeting.status ?? "draft") === "draft",
    draft: { meeting_type: "chapter", other_label: "", content: CONTENT },
    dirty: false,
    unsent: false,
    restored: false,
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
    saveReaders: vi.fn(async () => true),
    linkEvent: vi.fn(),
    unlinkEvent: vi.fn(),
    ...overrides,
  };
}

const NEW_DECISION = { text: "", vote: null };

describe("the minutes editor on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.read = { status: "loading" };
    state.readers = null;
    state.picker = {};
    state.saveReaders = undefined;
    state.moving = [];
    state.recorder = { phase: "idle", refusal: null };
    state.recorderFor = [];
    state.recorderStatus = null;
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
  /** The same screen again, as a change in the recorder draws it. */
  const redraw = async () => {
    await act(async () => {
      tree!.update(
        <FrappUi>
          <MinutesEditorScreen meetingId="m1" />
        </FrappUi>,
      );
    });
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

  const readersPill = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(
          `${MINUTES_READERS_COPY.permissions}, `,
        ),
    );

  it("draws a draft top to bottom in the order members read it", async () => {
    const savedAt = new Date(2026, 10, 29, 21, 41);
    state.read = ready({ savedAt });
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at(MINUTES_PAGE_EDITOR_COPY.draftShort)).toBeGreaterThan(-1);
    // Its meeting's day, on the ticket it opens under.
    expect(at("29")).toBeGreaterThan(-1);
    expect(at("Chapter")).toBeGreaterThan(-1);
    expect(at(MINUTES_PAGE_EDITOR_COPY.inShort)).toBeGreaterThan(at("29"));
    expect(at(MINUTES_PAGE_EDITOR_COPY.decided)).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.inShort),
    );
    expect(at("Passed 31 to 5")).toBeGreaterThan(
      at(MINUTES_PAGE_EDITOR_COPY.decided),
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
    expect(read.post).toHaveBeenCalledWith();
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_PAGE_EDITOR_COPY.postedToast,
    });
    expect(state.back).toHaveBeenCalled();
  });

  it("says a failed post as a toast and stays", async () => {
    const read = ready({
      post: vi.fn(async () => false),
      failure: { kind: "post", line: MEETING_COPY.postFailed, retry: true },
    });
    state.read = read;
    await draw();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining(MEETING_COPY.postFailed),
      }),
    );
    await press(MINUTES_PAGE_EDITOR_COPY.post);
    expect(state.back).not.toHaveBeenCalled();
  });

  // The review of #8045's bar: the editor swapped between two components
  // when a recording ended, so the keyboard dropped, the page jumped to its
  // top and the recording's steps left with it.
  it("is the recorder's page for minutes with no meeting, before, during and after a recording, and never remounts", async () => {
    state.read = ready({}, { event_id: null });
    state.recorderStatus = "Writing the draft";
    await draw();
    expect(state.recorderFor.at(-1)).toBe("m1");
    expect(screenText(tree!)).toContain("Writing the draft");
    const firstField = () =>
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput")[0];
    const field = firstField();
    expect(field).toBeDefined();

    state.recorder = {
      phase: "uploading",
      subject: { meetingId: "m1", eventName: "", maxSeconds: 7200 },
      seconds: 12,
      sent: 0,
      total: 10,
    };
    await redraw();
    state.recorder = { phase: "idle", refusal: null };
    await redraw();
    expect(state.recorderFor.at(-1)).toBe("m1");
    expect(screenText(tree!)).toContain("Writing the draft");
    // The same field as before the recording ended, not a new one.
    expect(firstField()).toBe(field);
  });

  it("leaves a meeting's recording to the meeting's page, unless this phone holds one begun before that page did", async () => {
    state.read = ready();
    state.recorderStatus = "Writing the draft";
    await draw();
    expect(state.recorderFor.at(-1)).toBeNull();
    expect(screenText(tree!)).not.toContain("Writing the draft");

    state.recorder = {
      phase: "recording",
      subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
      seconds: 12,
      paused: null,
    };
    await redraw();
    expect(state.recorderFor.at(-1)).toBe("m1");
    // Held for its meeting's page (it names the event): that page's.
    state.recorder = {
      phase: "recording",
      subject: {
        meetingId: "m1",
        eventId: "e1",
        eventName: "Chapter",
        maxSeconds: 7200,
      },
      seconds: 12,
      paused: null,
    };
    await redraw();
    expect(state.recorderFor.at(-1)).toBeNull();
  });

  it("can't post minutes with no meeting until one is linked", async () => {
    const read = ready({}, { event_id: null });
    state.read = read;
    await draw();
    const text = screenText(tree!);
    // Link a meeting stands on the ticket; who reads them waits for one.
    expect(text).toContain("Link pill");
    expect(readersPill()).toEqual([]);
    await press(MINUTES_PAGE_EDITOR_COPY.post);
    expect(read.post).not.toHaveBeenCalled();
  });

  it("goes back to Calendar from minutes with no meeting, whatever is under them", async () => {
    state.read = ready({}, { event_id: null });
    await draw();
    await press("Back to Calendar");
    expect(state.replace).toHaveBeenCalledWith("/calendar");
    expect(state.back).not.toHaveBeenCalled();
  });

  it("keeps the typing when someone else saved, and loads their version on asking", async () => {
    const read = ready({
      stale: true,
      dirty: true,
      unsent: true,
      savedAt: new Date(2026, 10, 29, 21, 41),
    });
    state.read = read;
    await draw();
    expect(screenText(tree!)).toContain(MEETING_COPY.stale);
    // The bar says the words aren't stored, never the save before.
    expect(screenText(tree!)).toContain(MINUTES_PAGE_EDITOR_COPY.notSaved);
    expect(screenText(tree!)).not.toContain("Saved at");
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
    // Back keeps the words, so it asks nothing.
    await press("Back to Chapter");
    expect(state.back).toHaveBeenCalled();
    expect(screenText(tree!)).not.toContain(UNSAVED_CHANGES_WORDS.title);
  });

  it("gives posted minutes Cancel and Save, and Cancel asks before throwing changes away", async () => {
    const read = ready({ dirty: true, unsent: true }, { status: "posted" });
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

  it("opens posted minutes on what was kept, until Discard", async () => {
    const read = ready(
      { dirty: true, unsent: true, restored: true },
      { status: "posted" },
    );
    state.read = read;
    await draw();
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.draftRestored);
    // At the screen's inset, as the cards under it: the page adds none.
    expect(
      tree!.root
        .findAllByType(AtInset)
        .flatMap((inset) => inset.findAllByType(DraftRestored)),
    ).toHaveLength(1);
    await press(UNSAVED_CHANGES_WORDS.discard);
    expect(read.revert).toHaveBeenCalled();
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
    // The row it made is typed in at once; the one that was there isn't.
    const { decisions } = CONTENT;
    state.read = {
      ...read,
      draft: {
        ...read.draft,
        content: { ...CONTENT, decisions: [...decisions, NEW_DECISION] },
      },
    };
    await redraw();
    const { label } = MINUTES_EDITOR_COPY.decision;
    expect(input(label(1)).props.autoFocus).toBe(false);
    expect(input(label(2)).props.autoFocus).toBe(true);
    state.read = read;
    await redraw();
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
      labelled(`${MINUTES_DRAFT_COPY.who("Order twelve chairs")}, Tess Vaughn`)
        .length,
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
    await press(
      `${MINUTES_DRAFT_COPY.who("Order twelve chairs")}, Tess Vaughn`,
    );
    const sam = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam.props.onPress());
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
    await press(
      `${MINUTES_DRAFT_COPY.who("Order twelve chairs")}, Tess Vaughn`,
    );
    const everyone = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === MINUTES_DRAFT_COPY.everyoneInvited,
    );
    await act(async () => everyone.props.onPress());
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

  it("says in the warning color how many tasks have nobody, and takes a date (Paul, 2026-12-14)", async () => {
    const read = ready({
      draft: {
        meeting_type: "chapter",
        other_label: "",
        content: {
          ...CONTENT,
          action_items: [
            ...CONTENT.action_items,
            {
              text: "Ask about a second washer",
              owner_user_id: null,
              due_date: null,
            },
          ],
        },
      },
    });
    state.read = read;
    await draw();
    const warned = tree!.root.findAll(
      (node) =>
        node.props.children === MINUTES_DRAFT_COPY.needSomeone(1) &&
        JSON.stringify(node.props.style ?? "").includes(color.warn),
    );
    expect(warned).not.toHaveLength(0);
    const date = tree!.root.find(
      (node) =>
        node.props.label ===
          MINUTES_DRAFT_COPY.due("Ask about a second washer") &&
        typeof node.props.onChange === "function",
    );
    await act(async () => date.props.onChange("2026-12-09"));
    expect(read.edit).toHaveBeenLastCalledWith({
      action_items: [
        CONTENT.action_items[0],
        expect.objectContaining({ due_date: "2026-12-09" }),
      ],
    });
  });

  it("lists To tell before Tasks, types its words in place, and sends each to whoever is picked (#7531)", async () => {
    const told: MeetingActionItem = {
      text: "Tell Sam the retreat moved",
      owner_user_id: null,
      due_date: null,
      tell: {
        message: "The retreat moved to Saturday.",
        to_user_id: null,
        to_channel_id: null,
      },
    };
    const [chairs] = CONTENT.action_items;
    const read = ready({
      draft: {
        meeting_type: "chapter",
        other_label: "",
        content: { ...CONTENT, action_items: [chairs!, told] },
      },
    });
    state.read = read;
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf(MINUTES_DRAFT_COPY.toTell)).toBeGreaterThan(-1);
    expect(lines.indexOf(MINUTES_DRAFT_COPY.toTell)).toBeLessThan(
      lines.indexOf(MINUTES_PAGE_EDITOR_COPY.tasks),
    );
    const saved = (item: MeetingActionItem | null) =>
      expect(read.edit).toHaveBeenLastCalledWith({
        action_items: item ? [chairs, item] : [chairs],
      });
    const pill = `${MINUTES_DRAFT_COPY.tellTo(told.tell!.message)}, ${MINUTES_DRAFT_COPY.pickWhoToTell}`;
    await press(pill);
    await press("Sam Whitlock");
    saved({ ...told, tell: { ...told.tell!, to_user_id: "u3" } });
    await press(pill);
    await press("#general");
    saved({ ...told, tell: { ...told.tell!, to_channel_id: "ch1" } });

    // Typed where it stands, kept as typed; cleared, it is nothing to send.
    const message = input(MINUTES_DRAFT_COPY.message);
    expect(message.props.value).toBe(told.tell!.message);
    await act(async () => message.props.onChangeText("Retreat is now "));
    saved({ ...told, tell: { ...told.tell!, message: "Retreat is now " } });
    await act(async () => message.props.onChangeText(""));
    saved({ ...told, tell: { ...told.tell!, message: "" } });

    const entry = (label: string) =>
      (
        tree!.root.find(
          (node) =>
            Array.isArray(node.props.entries) &&
            node.props.label === MINUTES_DRAFT_COPY.more(told.tell!.message),
        ).props.entries as { label: string; onSelect: () => void }[]
      ).find((one) => one.label === label)!;
    await act(async () => entry(MINUTES_DRAFT_COPY.makeTask).onSelect());
    saved({ ...told, tell: null });
    await act(async () => entry(MINUTES_DRAFT_COPY.remove).onSelect());
    saved(null);
  });

  it("opens Announcements on Add, and Tabled with a row to fill in", async () => {
    const read = ready();
    state.read = read;
    await draw();
    const { addTo, announcements, discussion, tabled } =
      MINUTES_PAGE_EDITOR_COPY;
    await press(addTo(announcements));
    expect(input(announcements).props).toMatchObject({
      placeholder: MINUTES_PAGE_EDITOR_COPY.announcementsPlaceholder,
      autoFocus: true,
    });
    await press(addTo(discussion));
    expect(input(discussion).props.autoFocus).toBe(true);
    await press(addTo(tabled));
    expect(read.addRow).toHaveBeenCalledWith("tabled");
  });

  it("offers no form for minutes the member may read but not change", async () => {
    state.read = {
      status: "readOnly",
      opens: null,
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

  describe("who can read them, and where they're filed (#7891)", () => {
    const C = MINUTES_READERS_COPY;
    const readers = (
      over: Partial<MinutesReadersDto> = {},
    ): MinutesReadersDto => ({
      folder: { id: "f1", name: "Minutes / Chapter Meeting" },
      folder_open_to_everyone: false,
      readers_added: null,
      leaves_out: false,
      groups: [
        {
          entry: "role:new",
          label: "New members",
          count: 9,
          state: "invited_off",
        },
        { entry: "tier:top", label: "President", count: 1, state: "always" },
        {
          entry: "role:actives",
          label: "Actives",
          count: 37,
          state: "on_folder",
        },
        {
          entry: "role:alumni",
          label: "Alumni",
          count: 0,
          state: "not_invited",
        },
      ],
      total: 38,
      ...over,
    });
    const glyphs = () => drawnSymbols(tree!.root).map((symbol) => symbol.name);
    const openReaders = async () => {
      const [pill] = readersPill();
      expect(pill).toBeDefined();
      await act(async () => pill!.props.onPress());
    };
    const row = (label: string) =>
      tree!.root.find(
        (node) =>
          node.props.accessibilityRole === "checkbox" &&
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith(`${label}, `),
      );

    it("puts Readers on the ticket with its lock, and leaves where a draft goes to its posting", async () => {
      state.readers = readers();
      state.read = ready();
      await draw();
      const [pill] = readersPill();
      expect(pill!.props.accessibilityLabel).toBe(`${C.permissions}, Actives`);
      expect(glyphs()).toContain("lock");
      expect(glyphs()).not.toContain("everyone");
      expect(screenText(tree!)).not.toContain("Minutes / Chapter Meeting");
    });

    it("hands the draft's own save to the picker, and none once posted", async () => {
      state.readers = readers();
      const read = ready();
      state.read = read;
      await draw();
      expect(state.saveReaders).toBe(read.saveReaders);
      act(() => tree!.unmount());
      state.read = ready({ isDraft: false }, { status: "posted" });
      await draw();
      expect(state.saveReaders).toBeUndefined();
    });

    it("marks a folder open to everyone with the open mark", async () => {
      state.readers = readers({ folder_open_to_everyone: true });
      state.read = ready();
      await draw();
      expect(readersPill()[0]!.props.accessibilityLabel).toBe(
        `${C.permissions}, ${C.everyone}`,
      );
      expect(glyphs()).toContain("everyone");
    });

    it("lists the groups beside the pill, and a tick adds one through the draft's save", async () => {
      state.readers = readers();
      const read = ready();
      state.read = read;
      await draw();
      await openReaders();
      const text = screenText(tree!);
      expect(text).toContain(C.permissions);
      expect(text).toContain(C.headingLine);
      expect(text).toContain("Minutes / Chapter Meeting: Actives, President");
      expect(row("New members").props.accessibilityState).toEqual({
        checked: false,
        disabled: false,
      });
      await act(async () => row("New members").props.onPress());
      expect(read.saveReaders).toHaveBeenCalledWith(["role:new"]);
    });

    it("leaves the folder's groups and the uninvited ones as they are", async () => {
      state.readers = readers();
      const read = ready();
      state.read = read;
      await draw();
      await openReaders();
      for (const label of ["Actives", "President", "Alumni"]) {
        const fixed = row(label);
        expect(fixed.props.disabled).toBe(true);
        expect(fixed.props.accessibilityState.disabled).toBe(true);
      }
      expect(row("Actives").props.accessibilityState.checked).toBe(true);
      expect(row("Alumni").props.accessibilityState.checked).toBe(false);
      expect(screenText(tree!)).toContain(C.notInvited);
      expect(read.saveReaders).not.toHaveBeenCalled();
    });

    it("says a tick that didn't save as a toast", async () => {
      state.readers = readers();
      state.read = ready({ saveReaders: vi.fn(async () => false) });
      await draw();
      await openReaders();
      await act(async () => row("New members").props.onPress());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: C.cantSave }),
      );
    });

    it("says the API's words when it refuses a tick, and nothing once it lands", async () => {
      state.readers = readers();
      state.read = ready();
      state.picker = {
        toggle: vi.fn(
          async () => "Only someone who manages Minutes can change this.",
        ),
      };
      await draw();
      await openReaders();
      await act(async () => row("New members").props.onPress());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Only someone who manages Minutes can change this.",
        }),
      );
      act(() => tree!.unmount());
      state.toast.mockClear();
      state.picker = { toggle: vi.fn(async () => null) };
      await draw();
      await openReaders();
      await act(async () => row("New members").props.onPress());
      expect(state.toast).not.toHaveBeenCalled();
    });

    it("offers Edit folder only to whoever manages the folder", async () => {
      state.readers = readers();
      state.read = ready();
      await draw();
      await openReaders();
      expect(labelled(C.editFolder)).toHaveLength(0);
      act(() => tree!.unmount());
      state.picker = { canEditFolder: true };
      await draw();
      await openReaders();
      await press(C.editFolder);
      expect(state.push).toHaveBeenCalledWith(resourceAccessPath("f1"));
    });

    it("opens Move from posted minutes' Filed in, for whoever may move them", async () => {
      state.readers = readers();
      const doc = { id: "d1", title: "Chapter" };
      state.picker = {
        canMove: true,
        row: doc as unknown as MinutesReadersPicker["row"],
        resources: {} as MinutesReadersPicker["resources"],
      };
      state.read = ready({ isDraft: false }, { status: "posted" });
      await draw();
      await press(`${C.filedIn}, Minutes / Chapter Meeting`);
      expect(state.moving).toEqual([doc]);
    });
  });
});
