import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SuggestedTaskCard as Card } from "@repo/hooks/suggested-task-card";

/**
 * What Frapp would make of posted minutes (#7289), web's
 * `suggested-task-card.tsx`. The card's rules are `useSuggestedTaskCard`'s,
 * specified where they live; these pin what is drawn and what each press
 * asks for.
 */
const state = vi.hoisted(() => ({
  card: null as Card | null,
  permissions: [] as string[],
  push: vi.fn(),
  toast: vi.fn(),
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
  ...(await importOriginal<typeof import("@repo/ui/phone/toast")>()),
  toast: state.toast,
  errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
}));
// The task finder's chapter: its people, read as the app reads them.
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
vi.mock("@repo/hooks/suggested-task-card", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/suggested-task-card")>()),
  useSuggestedTaskCard: () => state.card,
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...names,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    // Report this is for a member who may use AI (#4315).
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useMemberDisplayNames: () => ({
      avatarTintFor: () => null,
      avatarFor: () => null,
      nameFor: (id: string) =>
        ({ u2: "Tess Vaughn", u3: "Sam Whitlock" })[id] ?? id,
      byId: {},
    }),
  };
});

import {
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  MINUTES_DRAFT_COPY,
  SIMILAR_TASK_COPY,
  SUGGESTION_KIND_COPY,
} from "@repo/validation";
import { SuggestedTaskCard } from "@/frapp/events/suggested-task-card";
import {
  handSuggestionEvent,
  handedSuggestionEvent,
} from "@/frapp/events/suggestion-change";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** A suggested task's card as `useSuggestedTaskCard` answers it. */
function card(overrides: Partial<Card> = {}): Card {
  return {
    at: 0,
    count: 2,
    item: {
      task: { title: "Book the bus", description: null },
    } as Card["item"],
    title: "Book the bus",
    context: "For the retreat on Saturday",
    who: { kind: "people", userIds: ["u2", "u3"] },
    whoLabel: "Tess Vaughn and Sam Whitlock",
    whoGuessed: false,
    due: null,
    dueGuessed: false,
    flagged: false,
    busy: false,
    creating: false,
    kind: "task",
    setKind: vi.fn(),
    canEvent: true,
    eventName: "Bus",
    eventDay: null,
    eventDayGuessed: false,
    pickEventDay: vi.fn(),
    eventTime: null,
    pickEventTime: vi.fn(),
    eventSeed: vi.fn(() => ({
      key: "suggestion-event:s1",
      draft: {} as ReturnType<Card["eventSeed"]>["draft"],
    })),
    match: null,
    canAgenda: true,
    previous: null,
    next: vi.fn(),
    pickWho: vi.fn(),
    pickDue: vi.fn(),
    guessed: undefined,
    create: vi.fn(async () => ({
      ok: true as const,
      line: AI_SUGGESTION_COPY.created,
    })),
    createWith: vi.fn(async () => undefined),
    dismiss: vi.fn(async () => null),
    alreadyDone: vi.fn(async () => null),
    toAgenda: vi.fn(),
    sameAsMatch: vi.fn(async () => ({
      ok: true as const,
      line: SIMILAR_TASK_COPY.linked,
    })),
    madeEvent: vi.fn(async () => ({ ok: true as const, line: "Created" })),
    ...overrides,
  };
}

describe("a suggested task on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const onChangeFirst = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    state.card = null;
    state.permissions = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SuggestedTaskCard
            meeting={{ id: "m1" } as never}
            onChangeFirst={onChangeFirst}
          />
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

  it("leads posted minutes with the suggested task, naming everyone the minutes named (3B7)", async () => {
    const shown = card();
    state.card = shown;
    await draw();
    let text = screenText(tree!);
    expect(text).toContain(AI_SUGGESTION_COPY.heading);
    expect(text).toContain("1 of 2");
    expect(text).toContain("Tess Vaughn and Sam Whitlock");
    await press(AI_SUGGESTION_COPY.accept);
    expect(shown.create).toHaveBeenCalled();
    act(() => tree!.unmount());
    state.card = card({
      who: { kind: "invited" },
      whoLabel: MINUTES_DRAFT_COPY.everyoneInvited,
    });
    await draw();
    text = screenText(tree!);
    expect(text).toContain(MINUTES_DRAFT_COPY.everyoneInvited);
  });

  it("edits only Who when Who is tapped on the card, right under the chip (#7976)", async () => {
    const shown = card();
    state.card = shown;
    await draw();
    const chip = tree!.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          `${MINUTES_DRAFT_COPY.who("Book the bus")}, `,
        ),
    );
    await act(async () => chip.props.onPress());
    // No form opened: the finder is under the chip, and a tick is the card's.
    expect(state.push).not.toHaveBeenCalled();
    await press("Tess Vaughn");
    expect(shown.pickWho).toHaveBeenCalledWith({
      kind: "people",
      userIds: ["u3"],
    });
  });

  it("dismisses a suggestion, or says it's already done, from the card's menu", async () => {
    const shown = card();
    state.card = shown;
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const pick = (label: string) =>
      (menu.props.entries as { label?: string; onSelect?: () => void }[]).find(
        (entry) => entry.label === label,
      )!.onSelect!();
    await act(async () => pick(AI_SUGGESTION_COPY.alreadyDone));
    expect(shown.alreadyDone).toHaveBeenCalled();
    expect(shown.dismiss).not.toHaveBeenCalled();
    await act(async () => pick(AI_SUGGESTION_COPY.dismiss));
    expect(shown.dismiss).toHaveBeenCalled();
  });

  it("greys the menu's rows that decide it while a press is on its way", async () => {
    state.card = card({ busy: true, canAgenda: true });
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const disabled = (
      menu.props.entries as { label?: string; disabled?: boolean }[]
    ).flatMap((entry) => (entry.disabled ? [entry.label] : []));
    expect(disabled).toEqual([
      AI_SUGGESTION_COPY.change,
      AI_SUGGESTION_COPY.toAgenda,
      AI_SUGGESTION_COPY.alreadyDone,
      AI_SUGGESTION_COPY.dismiss,
    ]);
  });

  it("hands the card on as it stands to Change before creating, Everyone invited too (#7533, #7976)", async () => {
    state.card = card({
      who: { kind: "invited" },
      whoLabel: "Everyone invited",
    } as Partial<Card>);
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const change = (
      menu.props.entries as { label?: string; onSelect?: () => void }[]
    ).find((entry) => entry.label === AI_SUGGESTION_COPY.change);
    await act(async () => change!.onSelect!());
    // The screen opens the form on the suggestion as the card stands.
    expect(onChangeFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        seed: expect.objectContaining({ audience: "invited" }),
      }),
    );
  });

  it("sends a suggestion to the next meeting's agenda, with Undo", async () => {
    const undo = vi.fn(async () => ({
      ok: true as const,
      line: AI_SUGGESTION_COPY.undone,
    }));
    state.card = card({
      toAgenda: vi.fn(async () => ({
        ok: true as const,
        line: "Added to Chapter, Sunday, December 13",
        detail: null,
        meetingId: "e9",
        undo,
      })),
    });
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const agenda = (
      menu.props.entries as { label?: string; onSelect?: () => void }[]
    ).find((entry) => entry.label === AI_SUGGESTION_COPY.toAgenda);
    state.toast.mockClear();
    await act(async () => agenda!.onSelect!());
    const said = state.toast.mock.calls.at(-1)![0] as {
      line: string;
      action: { label: string; onAction: () => void };
    };
    expect(said.line).toBe("Added to Chapter, Sunday, December 13");
    expect(said.action.label).toBe(AI_SUGGESTION_COPY.undo);
    await act(async () => said.action.onAction());
    expect(undo).toHaveBeenCalled();
  });

  it("offers Report this on a suggestion only to a member who may use AI", async () => {
    state.card = card();
    const labels = () =>
      (
        tree!.root.find(
          (node) =>
            Array.isArray(node.props.entries) &&
            String(node.props.label ?? "").includes("Book the bus"),
        ).props.entries as { label?: string }[]
      ).map((entry) => entry.label);
    state.permissions = [];
    await draw();
    expect(labels()).not.toContain(AI_REPORT_COPY.action);
    state.permissions = ["ai:use"];
    await draw();
    expect(labels()).toContain(AI_REPORT_COPY.action);
    state.permissions = [];
  });

  it("shows a look-alike task as one quiet row with Same task, and keeps Create task (#8159)", async () => {
    const shown = card({
      match: {
        kind: "task",
        task: {
          id: "t9",
          title: "Book the bus for the retreat",
          status: "TODO",
          due: null,
          points_awarded: false,
          sent_back_at: null,
        },
      },
    });
    state.card = shown;
    await draw();
    const text = screenText(tree!);
    expect(text).not.toContain(SIMILAR_TASK_COPY.heading);
    expect(text).not.toContain(SIMILAR_TASK_COPY.different);
    expect(text).toContain("Book the bus for the retreat");
    expect(text).toContain(AI_SUGGESTION_COPY.accept);
    await press(SIMILAR_TASK_COPY.sameTask);
    expect(shown.sameAsMatch).toHaveBeenCalled();
  });

  it("switches to Event, and Create event pushes New event on the card's seed (#8159)", async () => {
    const shown = card({
      kind: "event",
      eventName: "Bus day",
      eventDay: "2026-12-12",
      eventDayGuessed: true,
    });
    state.card = shown;
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Bus day");
    expect(text).not.toContain(AI_SUGGESTION_COPY.accept);
    await press(SUGGESTION_KIND_COPY.task);
    expect(shown.setKind).toHaveBeenCalledWith("task");
    await press(SUGGESTION_KIND_COPY.createEvent);
    expect(shown.eventSeed).toHaveBeenCalledWith(null);
    expect(state.push).toHaveBeenCalledWith("/event-new?made-from=suggestion");
    // What New event calls once it made the event names it on the suggestion.
    handedSuggestionEvent()!.onCreated("e9", "Bus day");
    expect(shown.madeEvent).toHaveBeenCalledWith("e9", "Bus day");
    handSuggestionEvent(null);
  });
});
