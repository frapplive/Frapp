import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange } from "@repo/hooks";
import type { AskAnswer, AskSuggestion } from "@repo/validation";

// The plus's sheet lists its rows in a FlatList: drawn here, so a pick is a press.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});

const state = vi.hoisted(() => ({
  access: "yes" as "yes" | "no" | "unknown",
  exchanges: [] as AskExchange[],
  working: false,
  permissions: ["ai:use", "events:create", "members:view"] as string[],
  starterMode: "greeting" as "greeting" | "starter" | "deciding",
  starterShown: vi.fn<() => void>(),
  starterInput: null as {
    canAct: boolean;
    store: { keyPrefix?: string };
  } | null,
  suggestions: [] as AskSuggestion[],
  consent: { answer: "yes" } as { answer: string | null } | null,
  ask: vi.fn<(question: string, options?: object) => Promise<void>>(),
  retry: vi.fn<(id: string, options?: object) => Promise<void>>(),
  reset: vi.fn<() => void>(),
  rate: vi.fn<(rating: string) => void>(),
  rating: null as "up" | "down" | null,
  reason: null as string | null,
  turnOn: vi.fn<() => Promise<boolean>>(),
  notNow: vi.fn<() => Promise<void>>(),
  report: vi.fn<(input: object) => Promise<{ already_reported: boolean }>>(),
  signal: vi.fn<(askId: string, signal: string) => void>(),
  toasts: [] as string[],
  copied: [] as string[],
  opened: [] as string[],
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    shellLook,
    useShellLook: () =>
      shellLook({ name: "", enabled_modules: {} }, state.permissions),
  };
});
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

// A listed link's name and its card's actions read the server: the card has
// its own spec (`ask-links-card.spec.tsx`), so here it only says where it is.
vi.mock("@repo/hooks/use-ask-links", () => ({
  useAskLinks: (given: AskAnswer | null) => given?.links ?? [],
}));
vi.mock("@/frapp/ask/ask-links-card", async () => {
  const { Text } = await import("react-native");
  return {
    AskLinksCard: ({ links }: { links: { url: string }[] }) => (
      <Text>{`Card for ${links.map(({ url }) => url).join()}`}</Text>
    ),
  };
});
vi.mock("@/frapp/chat/open-link", () => ({
  openBodyLink: (url: string) => state.opened.push(url),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("@/frapp/ui/copy", () => ({
  copyText: (words: string) => state.copied.push(words),
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: state.access }),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "user-1", chapterId: "chapter-1" }),
}));
vi.mock("@repo/hooks/use-ask-feedback", () => ({
  useAskThumbs: () => ({
    state: { rating: state.rating, reason: state.reason },
    failed: false,
    rate: state.rate,
    giveReason: () => undefined,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-chat", () => ({
  useChannels: () => ({ data: [{ id: "c-gen", name: "general" }] }),
}));
vi.mock("@repo/hooks", async () => ({
  // The field's chips are the real ones (`useAskAttachments`).
  ...(await vi.importActual<typeof import("@repo/hooks/ask-attach")>(
    "@repo/hooks/ask-attach",
  )),
  useAskAttachKinds: () => ["channel", "event", "task"],
  // The photo upload is the phone's own (`ask-photos.ts`), not drawn here.
  useRequestAskPhotoUpload: () => ({ mutateAsync: vi.fn() }),
  // The record a screen's ⋯ opened Ask with (#7997), named by the shared
  // rule (its own spec in @repo/hooks).
  useAskOpenedRecord: (opened: { kind: string; id: string } | null) =>
    opened
      ? {
          ...opened,
          name: {
            event: "Work Week Day 1",
            task: "Fix the fan",
            channel: "general",
          }[opened.kind],
        }
      : null,
  useAskAttachChoices: (kind: string | null) => ({
    rows:
      kind === "event"
        ? [
            {
              kind: "event",
              id: "e9",
              name: "Formal",
              detail: "Saturday, February 6 · 8:00 PM",
              section: "coming",
            },
          ]
        : [],
    loading: false,
  }),
  ASK_STARTER_KEY_PREFIX: { phone: "phone-prefix" },
  useMinutesMeetings: () => ({ byId: new Map() }),
  minutesOpening: () => ({ kind: "today", meetingId: "" }),
  askStarterStore: (options: { keyPrefix: string }) => ({
    keyPrefix: options.keyPrefix,
    read: async () => null,
    write: async () => {},
  }),
  useAsk: () => ({
    exchanges: state.exchanges,
    working: state.working,
    ask: state.ask,
    retry: state.retry,
    reset: state.reset,
  }),
  useAskSuggestions: () => ({ suggestions: state.suggestions }),
  useAskStarter: (input: {
    canAct: boolean;
    store: { keyPrefix?: string };
  }) => {
    state.starterInput = input;
    return { mode: state.starterMode, starterShown: state.starterShown };
  },
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useActStatus: (options: { enabled: boolean }) => ({
    data: options.enabled ? ["create_task"] : undefined,
  }),
  useCurrentChapter: () => ({ data: { enabled_modules: {} } }),
  useChapterAccent: () => null,
  useViewerDisplayName: () => "Jordan",
  useViewerUserId: () => "user-1",
  useAskSignal: () => state.signal,
  // The record a screen's ⋯ opened Ask with (#7997), read to name its chip.
  useEvent: (id: string) => ({
    data: id ? { id, name: "Work Week Day 1" } : undefined,
  }),
  useTask: (id: string) => ({
    data: id ? { id, title: "Fix the fan" } : undefined,
  }),
  useDocumentDownloadUrl: () => ({ mutateAsync: async () => null }),
  useFetchBackworkResource: () => async () => {
    throw new Error("gone");
  },
  selectDownloadUrl: () => null,
  useSmoothText: (words: string) => words,
  useFrappAiChoice: () => ({
    consent: state.consent,
    readConsent: async () => state.consent,
    providers: ["Anthropic", "Google"],
    turnOn: state.turnOn,
    notNow: state.notNow,
  }),
  errorCopy: () => "Something went wrong.",
  useAiReportPolicy: () => ({ data: { keeps_text: true }, isError: false }),
  useReportAi: () => ({ mutateAsync: state.report, isPending: false }),
}));

import { useRouter } from "expo-router";
import {
  AI_REPORT_COPY,
  ASK_ATTACH_COPY,
  ASK_COPY,
  ASK_EFFORT_COPY,
  ASK_FEEDBACK_COPY,
  ASK_HISTORY_COPY,
  ASK_SOURCE_OPEN_FAILED,
  ASK_STARTER,
  FRAPP_AI_COPY,
  SHELL_WORDS,
  askUnavailableLine,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { channelPath, SHELL_PATHS, TABS } from "../shell/places";
import { AskScreen } from "./ask-screen";

function answer(fields: Partial<AskAnswer> = {}): AskAnswer {
  return {
    status: "answered",
    reason: null,
    text: "Formal moved to April 11.",
    citations: [{ source: 0, at: 25, quote: "moved to April 11" }],
    sources: [
      {
        id: "s1",
        kind: "message",
        title: "#general",
        detail: null,
        date: "2026-11-15T00:00:00Z",
        target: { type: "message", channel_id: "c-gen", message_id: "m-9" },
      },
    ],
    left_out_messages: 0,
    unverified_citations: 0,
    truncated: false,
    saved: false,
    ask_id: "ask-1",
    report_receipt: "sealed",
    ...fields,
  } as AskAnswer;
}

function turn(fields: Partial<AskExchange> = {}): AskExchange {
  return {
    id: "t1",
    question: "what did i miss",
    askId: "ask-1",
    phase: "done",
    step: null,
    thoughtMs: 12_000,
    preview: "",
    answer: answer(),
    proposal: null,
    resolution: null,
    failure: null,
    ...fields,
  } as AskExchange;
}

/**
 * The phone's Ask page in the new tree (3E5, #7366), each of R15Ask's phone
 * states reached with the preview on, as a member drives it. Web's
 * `frapp/ask/ask-page.spec.tsx` mirrored, words from the shared constants.
 */
describe("Frapp Intelligence on the phone (3E5)", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) =>
      setTimeout(run, 0),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    state.access = "yes";
    state.exchanges = [];
    state.working = false;
    state.permissions = ["ai:use", "events:create", "members:view"];
    state.starterMode = "greeting";
    state.starterInput = null;
    state.suggestions = [];
    state.consent = { answer: "yes" };
    state.rating = null;
    state.reason = null;
    state.toasts = [];
    state.copied = [];
    state.opened = [];
    state.ask.mockResolvedValue(undefined);
    state.retry.mockResolvedValue(undefined);
    state.turnOn.mockResolvedValue(true);
    state.notNow.mockResolvedValue(undefined);
    state.report.mockResolvedValue({ already_reported: false });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const scrollTo = vi.fn();
  const draw = async (
    opened: { kind: "event" | "task" | "channel"; id: string } | null = null,
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskScreen opened={opened} />
        </FrappUi>,
        // The thread's view, which follow-newest scrolls.
        {
          createNodeMock: () => ({ scrollTo, focus: vi.fn(), clear: vi.fn() }),
        },
      );
    });
    return tree!;
  };
  const unmount = () => {
    act(() => tree?.unmount());
    tree = undefined;
  };
  const layout = (node: { props: Record<string, unknown> }, at: object) =>
    act(() =>
      (node.props.onLayout as (event: object) => void)({
        nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 0, ...at } },
      }),
    );
  const redraw = async () => {
    await act(async () => {
      tree!.update(
        <FrappUi>
          <AskScreen />
        </FrappUi>,
      );
    });
  };
  const hosts = (type: string) =>
    tree!.root.findAll((node) => (node.type as unknown) === type);
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  /** A source's chip: its label starts with its number and name. */
  const source = (start: string) =>
    hosts("Pressable").find((node) =>
      String(node.props.accessibilityLabel ?? "").startsWith(start),
    );
  const press = async (label: string, event?: object) => {
    const [target] = labelled(label);
    if (!target) throw new Error(`Nothing labelled "${label}"`);
    await act(async () => {
      target.props.onPress?.(event ?? { nativeEvent: { pageX: 0, pageY: 0 } });
    });
  };
  const field = () => hosts("TextInput")[0]!;
  const words = () => screenText(tree!);

  it("is New, with the greeting and what they can start and no field, for a member without it (R15Ask)", async () => {
    state.access = "no";
    state.starterMode = "starter";
    await draw();
    expect(words()).toContain(SHELL_WORDS.new);
    expect(words()).toContain("Jordan");
    expect(labelled("New event")).not.toHaveLength(0);
    expect(hosts("TextInput")).toHaveLength(0);
    expect(words()).not.toContain(ASK_STARTER.answer);
    expect(words()).not.toContain(ASK_STARTER.channel);
  });

  it("holds the field's place while it isn't known whether the member has it", async () => {
    state.access = "unknown";
    await draw();
    expect(labelled("Loading Frapp Intelligence")).toHaveLength(1);
    expect(hosts("TextInput")).toHaveLength(0);
  });

  it("opens New's actions where they open from the plus, and leaves Search out", async () => {
    state.access = "no";
    await draw();
    expect(labelled(SHELL_WORDS.search)).toHaveLength(0);
    await press("New event");
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.eventNew);
  });

  it("opens on the greeting, the field and the suggestions without New's actions, with both header buttons before the first question (#8548)", async () => {
    state.suggestions = [
      { text: "When is the next chapter meeting?", request: false },
      { text: "Make an event", request: true },
    ] as AskSuggestion[];
    await draw();
    expect(words()).toContain("Frapp");
    expect(words()).toContain("Intelligence");
    expect(field().props.accessibilityLabel).toBe(ASK_COPY.placeholder);
    // New's actions are gone from FI's start view (#8548).
    expect(labelled("New event")).toHaveLength(0);
    // The request suggestion is offered with the rest (3E7).
    expect(words()).toContain("When is the next chapter meeting?");
    expect(words()).toContain("Make an event");
    // Both right-side header buttons (All threads + New thread) are present before the first question too (#8548).
    expect(labelled(ASK_HISTORY_COPY.title)).toHaveLength(1);
    expect(labelled(ASK_COPY.new_thread)).toHaveLength(1);
    // Floating header has three pieces of glass (back, title pill, actions pill).
    const header = tree!.root.findByProps({ testID: "ask-header" });
    expect(header.findAllByProps({ testID: "glass" })).toHaveLength(3);
    await press("When is the next chapter meeting?");
    expect(state.ask).toHaveBeenCalledWith(
      "When is the next chapter meeting?",
      expect.objectContaining({ suggested: true, actions: false }),
    );
  });

  it("asks with actions, and says Frapp can do things, for a member who may act (3E7)", async () => {
    state.permissions = [...state.permissions, "ai:act"];
    state.starterMode = "starter";
    await draw();
    expect(state.starterInput?.canAct).toBe(true);
    const shown = words();
    expect(shown).toContain(ASK_STARTER.answer_act);
    expect(shown).toContain(ASK_STARTER.channel);
    expect(shown.indexOf(ASK_STARTER.channel)).toBeGreaterThan(
      shown.indexOf(ASK_STARTER.answer_act),
    );
    await act(async () => field().props.onChangeText("make a task for me"));
    await press(ASK_COPY.send);
    expect(state.ask).toHaveBeenCalledWith(
      "make a task for me",
      expect.objectContaining({ actions: true }),
    );
  });

  it("opens on the first-open starter from the phone's own record, without the line about acting for a member who can't", async () => {
    state.starterMode = "starter";
    await draw();
    expect(words()).toContain(ASK_STARTER.question);
    expect(words()).toContain(ASK_STARTER.answer);
    expect(words()).not.toContain(ASK_STARTER.answer_act);
    expect(words()).toContain(ASK_STARTER.channel);
    expect(state.starterShown).toHaveBeenCalled();
    expect(state.starterInput?.canAct).toBe(false);
    expect(state.starterInput?.store.keyPrefix).toBe("phone-prefix");

    state.starterMode = "greeting";
    await redraw();
    expect(words()).not.toContain(ASK_STARTER.answer);
    expect(words()).not.toContain(ASK_STARTER.channel);
  });

  it("sends what is typed, through the consent gate", async () => {
    await draw();
    await act(async () => field().props.onChangeText("who runs formal"));
    await press(ASK_COPY.send);
    expect(state.ask).toHaveBeenCalledWith(
      "who runs formal",
      expect.objectContaining({
        actions: false,
        gate: expect.any(Function),
        // Ask's own page keeps its turns in History (#7369).
        save: true,
      }),
    );
    expect(field().props.value).toBe("");
  });

  describe("opened from a screen's ⋯ (#7997)", () => {
    it("names the event on a chip and sends it with every question", async () => {
      await draw({ kind: "event", id: "e1" });
      expect(words()).toContain("Work Week Day 1");
      await act(async () => field().props.onChangeText("add the fan"));
      await press(ASK_COPY.send);
      expect(state.ask).toHaveBeenCalledWith(
        "add the fan",
        expect.objectContaining({
          attached: [{ kind: "event", id: "e1", name: "Work Week Day 1" }],
          cardEdits: true,
        }),
      );
    });

    it("attaches an event from the plus and sends it with the question", async () => {
      await draw();
      await press(ASK_ATTACH_COPY.attach);
      await press(ASK_ATTACH_COPY.kind.event);
      expect(words()).toContain(ASK_ATTACH_COPY.coming);
      await press("Formal. Saturday, February 6 · 8:00 PM");
      expect(labelled(ASK_ATTACH_COPY.remove("Formal"))).toHaveLength(1);
      await act(async () => field().props.onChangeText("who needs a ride"));
      await press(ASK_COPY.send);
      expect(state.ask).toHaveBeenCalledWith(
        "who needs a ride",
        expect.objectContaining({
          attached: [{ kind: "event", id: "e9", name: "Formal" }],
        }),
      );
      // What the plus attached goes with that question only.
      expect(labelled(ASK_ATTACH_COPY.remove("Formal"))).toHaveLength(0);
    });

    it("takes the record off with the chip's X, and sends none after", async () => {
      await draw({ kind: "channel", id: "c-gen" });
      expect(words()).toContain("general");
      await press(ASK_ATTACH_COPY.remove("general"));
      expect(words()).not.toContain("general");
      await act(async () => field().props.onChangeText("what's new"));
      await press(ASK_COPY.send);
      const options = state.ask.mock.calls[0]![1] as { attached?: unknown };
      expect(options.attached).toEqual([]);
    });

    it("names a task, and sends nothing from the plus's door", async () => {
      await draw({ kind: "task", id: "t1" });
      expect(words()).toContain("Fix the fan");
      act(() => tree!.unmount());
      await draw();
      expect(words()).not.toContain("Fix the fan");
      await act(async () => field().props.onChangeText("hi"));
      await press(ASK_COPY.send);
      const options = state.ask.mock.calls[0]![1] as { attached?: unknown };
      expect(options.attached).toEqual([]);
    });
  });

  it("holds Send with its reason while a question is answered", async () => {
    state.working = true;
    state.exchanges = [
      turn({ phase: "working", answer: null, thoughtMs: undefined }),
    ];
    await draw();
    await act(async () => field().props.onChangeText("and then?"));
    const [send] = labelled(ASK_COPY.send);
    expect(send!.props.accessibilityHint).toBe(ASK_COPY.still_answering_word);
    await press(ASK_COPY.send);
    expect(state.ask).not.toHaveBeenCalled();
  });

  it("shows the thinking line and the words as they stream", async () => {
    state.working = true;
    state.exchanges = [
      turn({
        phase: "working",
        answer: null,
        thoughtMs: undefined,
        startedAt: Date.now(),
        step: "reading",
        preview: "Formal **moved**",
      }),
    ];
    await draw();
    expect(words()).toMatch(/Thinking/);
    expect(words()).toContain("Formal ");
  });

  it("draws an answer: the question, how long it thought, its marker, its source, and the quiet row (R11Answer)", async () => {
    state.exchanges = [turn()];
    await draw();
    expect(words()).toContain("what did i miss");
    expect(words()).toMatch(/12 seconds/);
    expect(words()).toContain("Formal moved to April 11.");
    // The marker in the words; the chip folds into a count at the end of
    // the row (Paul, 2026-12-15) and opens in place.
    expect(labelled("Source 1: #general")).toHaveLength(1);
    expect(source("Source 1: #general")).toBeUndefined();
    await press("1 source");
    expect(source("Source 1: #general")).toBeDefined();
    expect(labelled(ASK_COPY.copy_answer)).toHaveLength(1);
    expect(labelled(ASK_FEEDBACK_COPY.up)).toHaveLength(1);
    expect(labelled(ASK_FEEDBACK_COPY.down)).toHaveLength(1);
  });

  it("opens a message source in its conversation, at the message, and counts the open", async () => {
    state.exchanges = [turn()];
    await draw();
    await press("1 source");
    const chip = source("Source 1: #general")!;
    await act(async () => chip.props.onPress());
    expect(router.push).toHaveBeenCalledWith(channelPath("c-gen", "m-9"));
    expect(state.signal).toHaveBeenCalledWith("ask-1", "source_opened");
  });

  it("says so when a backwork file it found won't download", async () => {
    state.exchanges = [
      turn({
        answer: answer({
          sources: [
            {
              id: "b1",
              kind: "backwork",
              title: "Exam 2",
              detail: null,
              date: null,
              target: { type: "backwork", backwork_id: "bw-1" },
            },
          ] as AskAnswer["sources"],
        }),
      }),
    ];
    await draw();
    await press("1 source");
    const chip = source("Source 1: Exam 2")!;
    await act(async () => chip.props.onPress());
    expect(state.toasts).toContain(ASK_SOURCE_OPEN_FAILED);
  });

  it("copies the answer's words without their markdown", async () => {
    state.exchanges = [
      turn({ answer: answer({ text: "Formal is **April 11**." }) }),
    ];
    await draw();
    await press(ASK_COPY.copy_answer);
    expect(state.copied).toEqual(["Formal is April 11."]);
  });

  it("puts Think harder and Report this in the answer's menu, and Report sends the answer", async () => {
    state.exchanges = [turn()];
    await draw();
    await press("More for this answer");
    expect(labelled(ASK_EFFORT_COPY.action)).toHaveLength(1);
    await press(ASK_EFFORT_COPY.action);
    expect(state.retry).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ effort: "more" }),
    );
    await press("More for this answer");
    await press(AI_REPORT_COPY.action);
    expect(words()).toContain(AI_REPORT_COPY.titles.ask_answer);
    await press(AI_REPORT_COPY.reasons.wrong);
    await press(AI_REPORT_COPY.send);
    expect(state.report).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "ask_answer",
        subjectId: "ask-1",
        reason: "wrong",
        receipt: "sealed",
      }),
    );
    expect(state.toasts.length).toBe(1);
  });

  it("after a thumbs down asks why, and offers to send the answer", async () => {
    state.exchanges = [turn()];
    await draw();
    await press(ASK_FEEDBACK_COPY.down);
    expect(state.rate).toHaveBeenCalledWith("down");
    state.rating = "down";
    await redraw();
    expect(words()).toContain(ASK_FEEDBACK_COPY.prompt);
    expect(words()).toContain(ASK_FEEDBACK_COPY.send.line);
    await press(ASK_FEEDBACK_COPY.send.action);
    expect(words()).toContain(AI_REPORT_COPY.titles.ask_answer);
  });

  it("offers a new thread once there is a turn, which clears the thread", async () => {
    state.exchanges = [turn()];
    await draw();
    await press(ASK_COPY.new_thread);
    expect(state.reset).toHaveBeenCalled();
  });

  it("opens All threads from the header, on the start view and in a thread (#7369, #8548)", async () => {
    await draw();
    await press(ASK_HISTORY_COPY.title);
    expect(router.push).toHaveBeenCalledWith(SHELL_PATHS.askHistory);
    unmount();
    state.exchanges = [turn()];
    await draw();
    expect(labelled(ASK_HISTORY_COPY.title)).toHaveLength(1);
    expect(labelled(ASK_COPY.new_thread)).toHaveLength(1);
  });

  it("asks again with save on, so the turn stays in History (#7369)", async () => {
    state.exchanges = [
      turn({
        phase: "failed",
        answer: null,
        failure: { message: "Lost the connection.", retryable: true },
      } as Partial<AskExchange>),
    ];
    await draw();
    await press(ASK_COPY.try_again);
    expect(state.retry).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ save: true }),
    );
  });

  it("reads a kept answer back as it was shown, with no thumbs, report or Think harder (#7369)", async () => {
    state.exchanges = [
      turn({
        askId: undefined,
        kept: true,
        answer: answer({
          status: "not_found",
          text: "",
          sources: [],
          ask_id: null,
        }),
      }),
    ];
    await draw();
    expect(words()).toContain(ASK_COPY.not_found);
    expect(labelled(ASK_EFFORT_COPY.action)).toHaveLength(0);
    expect(labelled(ASK_FEEDBACK_COPY.up)).toHaveLength(0);
    expect(labelled("More for this answer")).toHaveLength(0);
  });

  it("says a kept answer was taken out, and shows nothing of it (#7369)", async () => {
    state.exchanges = [turn({ kept: true, removed: true, askId: undefined })];
    await draw();
    expect(words()).toContain("what did i miss");
    expect(words()).toContain(ASK_HISTORY_COPY.removedAnswer);
    expect(words()).not.toContain("Formal moved to April 11.");
    expect(source("Source 1")).toBeUndefined();
  });

  it("folds a kept turn's card that was never made as no longer waiting (#7369)", async () => {
    state.exchanges = [
      turn({
        kept: true,
        askId: undefined,
        answer: null,
        keptCard: { suggestionId: null },
      }),
    ];
    await draw();
    expect(
      tree!.root.findAll((node) => node.props.testID === "ask-card-fold"),
    ).not.toHaveLength(0);
    expect(words()).toContain(ASK_HISTORY_COPY.cardGone);
  });

  it("offers Try again on a question that failed", async () => {
    state.exchanges = [
      turn({
        phase: "failed",
        answer: null,
        failure: { message: "Frapp couldn't answer.", retryable: true },
      } as Partial<AskExchange>),
    ];
    await draw();
    expect(words()).toContain("Frapp couldn't answer.");
    await press(ASK_COPY.try_again);
    expect(state.retry).toHaveBeenCalledWith("t1", expect.any(Object));
  });

  it("says Frapp is off for this member, with the way back to Meet Frapp Intelligence (R15Ask)", async () => {
    state.exchanges = [
      turn({
        answer: answer({ status: "unavailable", reason: "consent_required" }),
      }),
    ];
    await draw();
    expect(words()).toContain(askUnavailableLine("consent_required"));
    await press(ASK_COPY.consent_action);
    expect(state.retry).toHaveBeenCalledWith("t1", expect.any(Object));
  });

  it("says an allowance is used, with nothing to press (R15Ask)", async () => {
    state.exchanges = [
      turn({
        answer: answer({ status: "unavailable", reason: "member_limit" }),
      }),
    ];
    await draw();
    expect(words()).toContain(askUnavailableLine("member_limit"));
    expect(labelled(ASK_COPY.try_again)).toHaveLength(0);
    expect(labelled(ASK_COPY.consent_action)).toHaveLength(0);
  });

  it("says nothing was found, with Think harder and the thumbs (R15Ask)", async () => {
    state.exchanges = [
      turn({ answer: answer({ status: "not_found", text: "", sources: [] }) }),
    ];
    await draw();
    expect(words()).toContain(ASK_COPY.not_found);
    expect(labelled(ASK_EFFORT_COPY.action)).toHaveLength(1);
    expect(labelled(ASK_FEEDBACK_COPY.up)).toHaveLength(1);
    expect(labelled("More for this answer")).toHaveLength(1);
  });

  it("draws the contact cards the server filled in", async () => {
    state.exchanges = [
      turn({
        answer: answer({
          contacts: [
            {
              user_id: "u-1",
              name: "Avery Lane",
              phone: "555-0100",
              email: "avery@example.com",
            },
          ],
        } as Partial<AskAnswer>),
      }),
    ];
    await draw();
    expect(words()).toContain("Avery Lane");
    expect(words()).toContain("555-0100");
    await press("Copy email");
    expect(state.copied).toEqual(["avery@example.com"]);
  });

  it("names a listed link in the sentence, with its card under the words and over the notes (#8555)", async () => {
    const url = "https://forms.gle/abc123";
    state.exchanges = [
      turn({
        answer: answer({
          text: `The link is ${url}`,
          citations: [],
          links: [
            { url, title: "Retreat sign-up", source: 0, has_image: false },
          ],
          truncated: true,
        } as Partial<AskAnswer>),
      }),
    ];
    await draw();
    const shown = words();
    const at = ["Retreat sign-up", `Card for ${url}`, ASK_COPY.truncated].map(
      (one) => shown.indexOf(one),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(shown.split(url)).toHaveLength(2);
    await press("Retreat sign-up");
    expect(state.opened).toEqual([url]);
  });

  it("asks Meet Frapp Intelligence at the first question, and Continue turns it on", async () => {
    state.consent = { answer: null };
    let gate: (() => Promise<boolean>) | undefined;
    state.ask.mockImplementation(async (_question, options) => {
      gate = (options as { gate: () => Promise<boolean> }).gate;
    });
    await draw();
    await act(async () => field().props.onChangeText("who runs formal"));
    await press(ASK_COPY.send);
    let answered: boolean | undefined;
    await act(async () => {
      void gate!().then((on) => {
        answered = on;
      });
    });
    expect(words()).toContain(FRAPP_AI_COPY.title);
    // It says Ask's own page keeps its chats (#7369).
    expect(words()).toContain(FRAPP_AI_COPY.history);
    await press(FRAPP_AI_COPY.continue);
    expect(state.turnOn).toHaveBeenCalled();
    expect(answered).toBe(true);
    expect(words()).not.toContain(FRAPP_AI_COPY.continue);
  });

  it("counts swiping Meet Frapp Intelligence away as no, and asks again next time", async () => {
    state.consent = { answer: null };
    let gate: (() => Promise<boolean>) | undefined;
    state.ask.mockImplementation(async (_question, options) => {
      gate = (options as { gate: () => Promise<boolean> }).gate;
    });
    await draw();
    await act(async () => field().props.onChangeText("who runs formal"));
    await press(ASK_COPY.send);
    let answered: boolean | undefined;
    await act(async () => {
      void gate!().then((on) => {
        answered = on;
      });
    });
    // The sheet's scrim: a tap outside closes it.
    await press("Close");
    expect(answered).toBe(false);
    expect(state.notNow).not.toHaveBeenCalled();
    expect(words()).not.toContain(FRAPP_AI_COPY.continue);
    await act(async () => {
      void gate!();
    });
    expect(words()).toContain(FRAPP_AI_COPY.continue);
  });

  it("offers Try again when Frapp couldn't answer on its side (R15Ask)", async () => {
    state.exchanges = [
      turn({
        answer: answer({ status: "unavailable", reason: "not_available" }),
      }),
    ];
    await draw();
    expect(words()).toContain(ASK_COPY.unavailable.not_available);
    await press(ASK_COPY.try_again);
    expect(state.retry).toHaveBeenCalledWith("t1", expect.any(Object));
  });

  it("keeps what was typed when the member leaves and comes back", async () => {
    await draw();
    await act(async () => field().props.onChangeText("half a quest"));
    unmount();
    await draw();
    expect(field().props.value).toBe("half a quest");
    await act(async () => field().props.onChangeText(""));
  });

  it("opens an events source on the Calendar tab, going down to it rather than over Ask", async () => {
    state.exchanges = [
      turn({
        answer: answer({
          citations: [],
          sources: [
            {
              id: "e1",
              kind: "events",
              title: "Events",
              detail: null,
              date: null,
              target: { type: "page", page: "events" },
            },
          ] as AskAnswer["sources"],
        }),
      }),
    ];
    await draw();
    await press("1 source");
    await act(async () => source("Source 1: Events")!.props.onPress());
    expect(router.dismissTo).toHaveBeenCalledWith(TABS.calendar.path);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("moves the thread only as far as its words reach, follows the newest, and lets go once the member drags (Paul, 2026-12-15)", async () => {
    state.exchanges = [turn()];
    await draw();
    const view = hosts("ScrollView")[0]!;
    // The header and wash measure themselves too; the thread and its newest turn are last.
    const [thread, newest] = hosts("View")
      .filter((node) => typeof node.props.onLayout === "function")
      .slice(-2);
    const content = (height: number) =>
      act(() => view.props.onContentSizeChange(390, height));
    // A thread that still fits never moves: nothing above the new question
    // is pushed up into blank room under it.
    layout(view, { height: 600 });
    layout(thread!, { y: 8, height: 300 });
    content(316);
    layout(newest!, { y: 0, height: 300 });
    expect(scrollTo).not.toHaveBeenCalled();
    // Past the view: the view stops at the end of the words, the turns
    // before it still showing above.
    layout(thread!, { y: 8, height: 700 });
    content(716);
    layout(newest!, { y: 400, height: 300 });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 116, animated: false });
    // Taller than the view: its last line sits at the bottom.
    content(1316);
    layout(newest!, { y: 400, height: 900 });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 708, animated: false });
    scrollTo.mockClear();
    act(() => view.props.onScrollBeginDrag());
    content(1616);
    layout(newest!, { y: 400, height: 1200 });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("counts Not now as no", async () => {
    state.consent = { answer: null };
    let gate: (() => Promise<boolean>) | undefined;
    state.ask.mockImplementation(async (_question, options) => {
      gate = (options as { gate: () => Promise<boolean> }).gate;
    });
    await draw();
    await act(async () => field().props.onChangeText("who runs formal"));
    await press(ASK_COPY.send);
    let answered: boolean | undefined;
    await act(async () => {
      void gate!().then((on) => {
        answered = on;
      });
    });
    await press(FRAPP_AI_COPY.notNow);
    expect(state.notNow).toHaveBeenCalled();
    expect(answered).toBe(false);
  });
});
