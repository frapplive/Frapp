import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MinutesNotYet as SlotState,
  MinutesStartCard,
} from "@repo/hooks/minutes-not-yet";

/**
 * A meeting with no posted minutes on the phone (#7281), web's
 * `MinutesNotYet` (`apps/web/frapp/events/minutes-not-yet.tsx`). Which state
 * shows for whom is `useMinutesNotYet`'s and the card's work is
 * `useMinutesStartCard`'s, each specified where it lives; these pin what the
 * slot draws from them and what its buttons do.
 */
const state = vi.hoisted(() => ({
  slot: { status: "hidden" } as SlotState,
  card: null as unknown as MinutesStartCard,
  recorder: null as null | { available: boolean; blocked: string | null },
  push: vi.fn(),
  toast: vi.fn(),
  onRecord: vi.fn<(minutes: Promise<string | null>) => void>(),
  picked: null as
    null | { ok: true; text: string } | { ok: false; problem: string },
}));

vi.mock("@/frapp/minutes/transcript-file", () => ({
  pickMeetingTranscript: async () => state.picked,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => state.slot,
  useMinutesStartCard: () => state.card,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useViewerUserId: () => "me",
  useChapterRoster: () => ({
    isLoading: false,
    isSuccess: true,
    data: [
      { user_id: "me", display_name: "Me Myself", title: null },
      { user_id: "u2", display_name: "Tess Vaughn", title: "Secretary" },
      { user_id: "u3", display_name: "Ana Ortiz", title: null },
    ],
  }),
  useMeetingRecorderAvailability: () => ({ data: state.recorder }),
}));

import {
  MEETING_DRAFT_OFF_WORD,
  MEETING_NOTES_COPY,
  MEETING_RECORDER_COPY,
  MEETING_TRANSCRIPT_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_REQUEST_COPY,
} from "@repo/validation";
import { WhoFinder } from "@/frapp/calendar/who-finder";
import { MinutesNotYet } from "@/frapp/events/minutes-not-yet";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

function card(overrides: Partial<MinutesStartCard> = {}): MinutesStartCard {
  return {
    notes: "",
    saveStatus: "idle" as MinutesStartCard["saveStatus"],
    unsaved: false,
    loadingNotes: false,
    notesError: null,
    retryNotes: vi.fn(),
    change: vi.fn(),
    canDraft: false,
    drafting: false,
    draft: vi.fn(async () => undefined),
    addTranscript: vi.fn(async () => undefined),
    canAddTranscript: true,
    transcriptUnmet: null,
    addingTranscript: false,
    byHand: vi.fn(async () => "m1"),
    others: [],
    noteTakersLine: "Only you",
    canAddNoteTaker: true,
    addNoteTaker: vi.fn(async () => true),
    takerIds: [],
    meetingId: null,
    starting: false,
    problem: null,
    failure: null,
    retry: vi.fn(),
    clearProblem: vi.fn(),
    ...overrides,
  };
}

describe("a meeting with no minutes yet, on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.slot = { status: "hidden" };
    state.card = card();
    state.recorder = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesNotYet
            eventId="e1"
            eventName="Chapter"
            eventStart="2026-11-29T23:48:00Z"
            onRecord={state.onRecord}
          />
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

  it("draws nothing when hidden", async () => {
    await draw();
    expect(screenText(tree!)).toBe("");
  });

  it("asks for the minutes, then reads Asked and says who was reminded", async () => {
    const ask = vi.fn(async () => ({ pinged: true }));
    state.slot = {
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask,
    };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(MINUTES_NOT_YET_COPY.heading);
    expect(text).toContain(MINUTES_NOT_YET_COPY.notPosted);
    await press(MINUTES_NOT_YET_COPY.ask);
    expect(ask).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_REQUEST_COPY.sentBody,
    });
    expect(screenText(tree!)).toContain(MINUTES_NOT_YET_COPY.asked);
    expect(labelled(MINUTES_NOT_YET_COPY.askedLabel).length).toBeGreaterThan(0);
    expect(labelled(MINUTES_NOT_YET_COPY.ask)).toHaveLength(0);
  });

  it("says the reminder already went today, and says when the ask failed", async () => {
    state.slot = {
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask: vi.fn(async () => ({ pinged: false })),
    };
    await draw();
    await press(MINUTES_NOT_YET_COPY.ask);
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_REQUEST_COPY.heldBody,
    });
    act(() => tree!.unmount());
    state.slot = {
      status: "ask",
      meetingId: "m1",
      requested: false,
      asking: false,
      ask: vi.fn(async () => {
        throw new Error("offline");
      }),
    };
    await draw();
    await press(MINUTES_NOT_YET_COPY.ask);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: `${MINUTES_NOT_YET_COPY.askFailed}.`,
        tone: "error",
      }),
    );
    expect(labelled(MINUTES_NOT_YET_COPY.ask).length).toBeGreaterThan(0);
  });

  it("reads Asked for a member who already asked", async () => {
    state.slot = {
      status: "ask",
      meetingId: "m1",
      requested: true,
      asking: false,
      ask: vi.fn(),
    };
    await draw();
    expect(labelled(MINUTES_NOT_YET_COPY.askedLabel).length).toBeGreaterThan(0);
  });

  it("says who is on someone else's minutes, and offers nothing", async () => {
    state.slot = { status: "others", line: "Elias Brandt is recording" };
    await draw();
    expect(screenText(tree!)).toContain("Elias Brandt is recording");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "button" &&
          typeof node.props.onPress === "function",
      ),
    ).toHaveLength(0);
  });

  it("keeps Draft the minutes grey until there are notes", async () => {
    state.slot = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_NOT_YET_COPY.heading);
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === MINUTES_NOT_YET_COPY.notesLabel,
    );
    expect(field.props.placeholder).toBe(MINUTES_NOT_YET_COPY.notesPlaceholder);
    await press(MINUTES_NOT_YET_COPY.draft);
    expect(state.card.draft).not.toHaveBeenCalled();
    const draft = labelled(MINUTES_NOT_YET_COPY.draft)[0]!;
    expect(draft.props.accessibilityHint).toBe(MEETING_NOTES_COPY.emptyWord);
    await act(async () => field.props.onChangeText("Kitchen crews"));
    expect(state.card.change).toHaveBeenCalledWith("Kitchen crews");

    act(() => tree!.unmount());
    state.card = card({ notes: "Kitchen crews", canDraft: true });
    await draw();
    await press(MINUTES_NOT_YET_COPY.draft);
    expect(state.card.draft).toHaveBeenCalled();
  });

  it("writes them by hand: starts the minutes, then opens the editor", async () => {
    state.slot = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    await draw();
    expect(screenText(tree!)).toContain(
      `${MINUTES_NOT_YET_COPY.noteTakers} · Only you`,
    );
    await press(MINUTES_NOT_YET_COPY.byHand);
    expect(state.card.byHand).toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/minutes?id=m1");
  });

  it("offers Record only where a recording can be written out", async () => {
    state.slot = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    await draw();
    expect(labelled(MINUTES_NOT_YET_COPY.record)).toHaveLength(0);
    act(() => tree!.unmount());
    state.recorder = { available: true, blocked: "chapter_off" };
    await draw();
    expect(labelled(MINUTES_NOT_YET_COPY.record)).toHaveLength(0);
    act(() => tree!.unmount());
    state.recorder = { available: true, blocked: null };
    await draw();
    // Record is the page's: it is handed the minutes while they start, so
    // its notice opens at the press, and no screen is pushed (#8045).
    await press(MINUTES_NOT_YET_COPY.record);
    expect(state.card.byHand).toHaveBeenCalled();
    expect(state.onRecord).toHaveBeenCalledTimes(1);
    await expect(state.onRecord.mock.calls[0]![0]).resolves.toBe("m1");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("adds a note-taker from the chapter's members beside the link, leaving out the viewer and who already takes notes", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    };
    state.card = card({ takerIds: ["u3"] });
    await draw();
    await press(MINUTES_NOT_YET_COPY.addNoteTaker);
    // A people finder in a bubble under the link, not a sheet.
    const finder = tree!.root.findByType(WhoFinder);
    expect(finder.props.peopleOnly).toBe(true);
    const choices = finder.props.choices as { id: string; name: string }[];
    expect(choices.map((choice) => choice.name)).toEqual(["Tess Vaughn"]);
    await act(async () => finder.props.onToggle(choices[0], true));
    expect(state.card.addNoteTaker).toHaveBeenCalledWith("u2");
    expect(tree!.root.findAllByType(WhoFinder)).toHaveLength(0);
  });

  it("offers no Add note-taker once everyone else takes notes, as web", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    };
    state.card = card({ takerIds: ["u2", "u3"] });
    await draw();
    expect(labelled(MINUTES_NOT_YET_COPY.addNoteTaker)).toHaveLength(0);
  });

  it("gives a note-taker the notes box only, under whose minutes they are", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "note_taker",
      authorName: "Elias Brandt",
    };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(MINUTES_NOT_YET_COPY.takingNotesFor("Elias Brandt"));
    expect(text).not.toContain(MINUTES_NOT_YET_COPY.draft);
    expect(text).not.toContain(MINUTES_NOT_YET_COPY.byHand);
    expect(text).not.toContain(MINUTES_NOT_YET_COPY.noteTakers);
  });

  it("says what went wrong in an error toast, whose Try again tries it again", async () => {
    state.slot = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    const retry = vi.fn();
    state.card = card({
      failure: {
        of: "start",
        line: MINUTES_NOT_YET_COPY.startFailed,
        retry: true,
      },
      retry,
    });
    await draw();
    expect(screenText(tree!)).not.toContain(MINUTES_NOT_YET_COPY.startFailed);
    const said = state.toast.mock.calls.at(-1)?.[0];
    expect(said).toMatchObject({
      tone: "error",
      line: MINUTES_NOT_YET_COPY.startFailed,
    });
    said.retry();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("tells the screen while typed notes wait to be stored", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    };
    state.card = card({ unsaved: true, notes: "Kitchen" });
    const told = vi.fn();
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesNotYet
            eventId="e1"
            eventName="Chapter"
            eventStart="2026-11-29T23:48:00Z"
            onUnsavedNotes={told}
          />
        </FrappUi>,
      );
    });
    expect(told).toHaveBeenLastCalledWith(true);
  });

  it("shows one status row while the minutes are drafted (#8045)", async () => {
    state.slot = { status: "drafting", meetingId: "m1" };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(MEETING_RECORDER_COPY.status.drafting);
    expect(text).toContain(MEETING_RECORDER_COPY.status.draftingNote);
  });

  it("uploads a meeting transcript into the card, and says why a file is refused (#8045)", async () => {
    state.slot = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    state.picked = { ok: true, text: "Tess: Call to order" };
    await draw();
    await press(MINUTES_NOT_YET_COPY.uploadTranscript);
    expect(state.card.addTranscript).toHaveBeenCalledWith(
      "Tess: Call to order",
    );
    state.picked = { ok: false, problem: MEETING_TRANSCRIPT_COPY.wrongType };
    await press(MINUTES_NOT_YET_COPY.uploadTranscript);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: MEETING_TRANSCRIPT_COPY.wrongType,
      }),
    );
    expect(state.card.addTranscript).toHaveBeenCalledTimes(1);
  });

  it("holds Upload a transcript grey with Draft's word when drafting is off", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    };
    state.card = card({
      canAddTranscript: false,
      transcriptUnmet: MEETING_DRAFT_OFF_WORD,
    });
    await draw();
    const [upload] = tree!.root.findAll(
      (node) =>
        node.props.label === MINUTES_NOT_YET_COPY.uploadTranscript &&
        node.props.unmet !== undefined,
    );
    expect(upload!.props.unmet).toBe(MEETING_DRAFT_OFF_WORD);
  });

  it("draws Try again in place of a box whose saved notes didn't load (#8740)", async () => {
    state.slot = {
      status: "start",
      meetingId: "m1",
      role: "author",
      authorName: null,
    };
    const retryNotes = vi.fn();
    state.card = card({
      notesError: Object.assign(new Error("no"), { status: 500 }),
      retryNotes,
      noteTakersLine: null,
    });
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_NOT_YET_COPY.notesLoadFailed);
    expect(screenText(tree!)).not.toContain(MINUTES_NOT_YET_COPY.noteTakers);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === MINUTES_NOT_YET_COPY.notesLabel,
      ),
    ).toEqual([]);
    const [again] = tree!.root.findAll(
      (node) => node.props.label === "Try again" && node.props.onPress,
    );
    await act(async () => again!.props.onPress());
    expect(retryNotes).toHaveBeenCalled();
  });

  it("opens the member's own draft from its row", async () => {
    state.slot = { status: "draft", meetingId: "m1" };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_NOT_YET_COPY.draftRow);
    await press(MINUTES_NOT_YET_COPY.open);
    expect(state.push).toHaveBeenCalledWith("/minutes?id=m1");
  });

  it("holds its place while it loads", async () => {
    state.slot = { status: "loading", own: false };
    await draw();
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "progressbar" &&
          node.props.accessibilityLabel === MINUTES_NOT_YET_COPY.loading,
      ).length,
    ).toBeGreaterThan(0);
  });
});
