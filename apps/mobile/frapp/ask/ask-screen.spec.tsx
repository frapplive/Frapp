import { Keyboard } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange } from "@repo/hooks";
import {
  createAskFieldStore,
  type AskFieldStore,
} from "@repo/hooks/ask-attach";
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
  stop: vi.fn(),
  retry: vi.fn<(id: string, options?: object) => Promise<void>>(),
  /** The thread on screen, as `useAsk` answers it. */
  title: null as string | null,
  from: null as { kind: "event" | "task" | "channel"; id: string } | null,
  reading: "ready" as "ready" | "loading" | "failed" | "gone",
  offline: false,
  readAgain: vi.fn<() => void>(),
  startThread: vi.fn<() => string>(),
  drafts: new Map<string, string>(),
  /** What the bar asked before the thread had a screen (#9140). */
  question: null as { words: string; suggested: boolean } | null,
  field: null as AskFieldStore | null,
  places: new Map<string, { top: number; atEnd: boolean }>(),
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
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));
vi.mock("@repo/ui/phone/copy", async () => {
  const { useCopyState } = await import("@repo/hooks/use-copy-state");
  return {
    useCopying: () =>
      useCopyState(async (value) => {
        state.copied.push(await value());
      }, 2000),
  };
});
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: state.access }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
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
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useViewerUserId: () => "me",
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
  // One thread, by its key (`ask-threads.spec.tsx` has the real ones).
  useAsk: (key: string) => ({
    exchanges: state.exchanges,
    working: state.working,
    ask: state.ask,
    retry: state.retry,
    stop: state.stop,
    title: state.title,
    from: state.from,
    reading: state.reading,
    readAgain: state.readAgain,
    draft: () => state.drafts.get(key) ?? "",
    keepDraft: (words: string) => state.drafts.set(key, words),
    takeQuestion: () => {
      const question = state.question;
      state.question = null;
      return question;
    },
    field: state.field,
    place: () => state.places.get(key) ?? null,
    keepPlace: (place: { top: number; atEnd: boolean }) =>
      state.places.set(key, place),
  }),
  useAskThreads: () => ({ startThread: state.startThread }),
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
  OFFLINE_WORD,
  ASK_EFFORT_COPY,
  ASK_FEEDBACK_COPY,
  ASK_SOURCE_OPEN_FAILED,
  ASK_STARTER,
  ASK_THREADS_COPY,
  moreLabel,
  FRAPP_AI_COPY,
  SIDE_PANE_WORDS,
  askUnavailableLine,
} from "@repo/validation";
import { pressNames } from "@/test/press-names";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { askThreadsPath, channelPath, TABS } from "../shell/places";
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
 * A thread on the phone (3E5, #7366; #8548), each of R15Ask's phone
 * states reached with the preview on, as a member drives it. Web's
 * `frapp/ask/ask-thread-pane.spec.tsx` mirrored, words from the shared constants.
 */
describe("Frapp Intelligence on the phone (3E5)", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();

  beforeEach(() => {
    vi.clearAllMocks();
    state.access = "yes";
    state.exchanges = [];
    state.working = false;
    state.title = null;
    state.from = null;
    state.reading = "ready";
    state.startThread.mockReturnValue("new");
    state.drafts.clear();
    state.question = null;
    state.field = createAskFieldStore();
    state.places.clear();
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
  const focus = vi.fn();
  const draw = async (threadKey: string | null = "k1") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AskScreen threadKey={threadKey} />
        </FrappUi>,
        // The thread's view, which follow-newest scrolls.
        {
          createNodeMock: () => ({ scrollTo, focus, clear: vi.fn() }),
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
          <AskScreen threadKey="k1" />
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
  /** A row of the menu its name opens. */
  const pick = async (label: string) => {
    await press(moreLabel(ASK_COPY.name));
    await press(label);
  };
  const field = () => hosts("TextInput")[0]!;
  const words = () => screenText(tree!);

  it("goes to Chat for a member without it", async () => {
    state.access = "no";
    await draw();
    expect(router.dismissTo).toHaveBeenCalledWith(TABS.chat.path);
    expect(hosts("TextInput")).toHaveLength(0);
  });

  it("holds the field's place while it isn't known whether the member has it", async () => {
    state.access = "unknown";
    await draw();
    expect(labelled("Loading Frapp Intelligence")).toHaveLength(1);
    expect(hosts("TextInput")).toHaveLength(0);
  });

  it("starts a new thread for a link that names none", async () => {
    await draw(null);
    expect(router.setParams).toHaveBeenCalledWith({ thread: "new" });
    expect(hosts("TextInput")).toHaveLength(0);
  });

  it("opens a blank thread on the greeting, the suggestions and the field, ready to type in (R11Start)", async () => {
    state.suggestions = [
      { text: "When is the next chapter meeting?", request: false },
      { text: "Make an event", request: true },
    ] as AskSuggestion[];
    await draw();
    expect(words()).toContain("Jordan");
    expect(field().props.accessibilityLabel).toBe(ASK_COPY.placeholder);
    expect(focus).toHaveBeenCalled();
    // The request suggestion is offered with the rest (3E7).
    expect(words()).toContain("When is the next chapter meeting?");
    expect(words()).toContain("Make an event");
    await press("When is the next chapter meeting?");
    expect(state.ask).toHaveBeenCalledWith(
      "When is the next chapter meeting?",
      expect.objectContaining({ suggested: true, actions: false }),
    );
  });

  it("asks what the bar was asked as it opens, with no keyboard over the answer (#9140)", async () => {
    state.question = { words: "Who owes dues?", suggested: false };
    await draw();
    expect(state.ask.mock.calls).toEqual([
      ["Who owes dues?", expect.objectContaining({ suggested: false })],
    ]);
    expect(focus).not.toHaveBeenCalled();
    // Once: opened again, it is a thread like any other.
    unmount();
    await draw();
    expect(state.ask).toHaveBeenCalledTimes(1);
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
        // Its turns are kept in the member's threads (#7369).
        save: true,
      }),
    );
    expect(field().props.value).toBe("");
  });

  // An iPhone's correction comes just behind the tap that makes it (#9105).
  it("asks with the correction made as Send is tapped, and turns away its copy", async () => {
    await draw();
    vi.useFakeTimers();
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
    try {
      const wait = (ms: number) =>
        act(async () => {
          await vi.advanceTimersByTimeAsync(ms);
        });
      await act(async () => field().props.onChangeText("where is mcdonalds"));
      await press(ASK_COPY.send);
      await act(async () => field().props.onChangeText("where is McDonald’s"));
      await wait(100);
      expect(state.ask).toHaveBeenCalledExactlyOnceWith(
        "where is McDonald’s",
        expect.anything(),
      );
      await wait(400);
      await act(async () => field().props.onChangeText("where is McDonald’s"));
      expect(field().props.value).toBe("");
    } finally {
      vi.mocked(Keyboard.isVisible).mockReturnValue(false);
      vi.useRealTimers();
    }
  });

  describe("started from a screen's ⋯ (#7997)", () => {
    it("names the event on a chip and sends it with every question", async () => {
      state.from = { kind: "event", id: "e1" };
      await draw();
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
      state.from = { kind: "channel", id: "c-gen" };
      await draw();
      expect(words()).toContain("general");
      await press(ASK_ATTACH_COPY.remove("general"));
      expect(words()).not.toContain("general");
      await act(async () => field().props.onChangeText("what's new"));
      await press(ASK_COPY.send);
      const options = state.ask.mock.calls[0]![1] as { attached?: unknown };
      expect(options.attached).toEqual([]);
    });

    it("names a task, and sends nothing from the plus's door", async () => {
      state.from = { kind: "task", id: "t1" };
      await draw();
      expect(words()).toContain("Fix the fan");
      unmount();
      state.from = null;
      await draw();
      expect(words()).not.toContain("Fix the fan");
      await act(async () => field().props.onChangeText("hi"));
      await press(ASK_COPY.send);
      const options = state.ask.mock.calls[0]![1] as { attached?: unknown };
      expect(options.attached).toEqual([]);
    });
  });

  it("holds Send while offline, with the words kept", async () => {
    state.offline = true;
    try {
      await draw();
      await act(async () => field().props.onChangeText("When is formal?"));
      await press(ASK_COPY.send);
      expect(state.ask).not.toHaveBeenCalled();
      expect(words()).toContain(OFFLINE_WORD);
      expect(field().props.value).toBe("When is formal?");
    } finally {
      state.offline = false;
    }
  });

  it("keeps what was written before a question was stopped, over Try again", async () => {
    state.exchanges = [
      turn({
        phase: "failed",
        answer: null,
        preview: "Formal moved",
        failure: { message: ASK_COPY.stopped, retryable: true },
      }),
    ];
    await draw();
    expect(words()).toMatch(
      new RegExp(
        `Formal moved.*${ASK_COPY.stopped}.*${ASK_COPY.try_again}`,
        "s",
      ),
    );
  });

  it("offers Stop in Send's place while a question is answered", async () => {
    state.working = true;
    state.exchanges = [
      turn({ phase: "working", answer: null, thoughtMs: undefined }),
    ];
    await draw();
    await act(async () => field().props.onChangeText("and then?"));
    expect(labelled(ASK_COPY.send)).toHaveLength(0);
    await press(ASK_COPY.stop);
    expect(state.stop).toHaveBeenCalledOnce();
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
    const open = () =>
      labelled("1 source")[0]!.props.accessibilityState.expanded;
    expect(open()).toBe(false);
    await press("1 source");
    expect(open()).toBe(true);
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
    expect(words()).toContain(AI_REPORT_COPY.who_reads);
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
    expect(words()).toContain(AI_REPORT_COPY.who_reads);
  });

  describe("the header (#8548)", () => {
    it("says Frapp Intelligence, and names a thread once it has a name", async () => {
      await draw();
      const title = () =>
        hosts("Text").filter(
          (node) =>
            node.props.accessibilityRole === "header" &&
            node.props.accessibilityLabel === ASK_COPY.name,
        );
      expect(title()).toHaveLength(1);
      expect(title()).toHaveLength(1);
      expect(words()).not.toContain("Formal and the van");
      state.exchanges = [turn()];
      state.title = "Formal and the van";
      await redraw();
      expect(title()).toHaveLength(1);
      expect(words()).toContain("Formal and the van");
    });

    it("starts a new thread from one with a question in it", async () => {
      state.exchanges = [turn()];
      state.title = "what did i miss";
      await draw();
      await pick(ASK_COPY.new_thread);
      expect(router.setParams).toHaveBeenCalledWith({ thread: "new" });
    });

    it("offers no new thread on one that is still blank", async () => {
      await draw();
      expect(labelled(moreLabel(ASK_COPY.name))).toHaveLength(0);
      expect(labelled(ASK_COPY.new_thread)).toHaveLength(0);
    });

    it("says answers can be wrong under the newest one, and not before there is one (#7739)", async () => {
      await draw();
      expect(words()).not.toContain(ASK_COPY.disclaimer);
      unmount();
      state.exchanges = [turn()];
      await draw();
      expect(words()).toContain(ASK_COPY.disclaimer);
    });

    it("opens every thread over this one, blank or not", async () => {
      await draw();
      // On a blank one it is a button of its own, not a menu of one row.
      await press(ASK_THREADS_COPY.title);
      expect(router.push).toHaveBeenCalledWith(askThreadsPath("k1"));
      unmount();
      state.exchanges = [turn()];
      state.title = "Formal and the van";
      await draw();
      await press(moreLabel(ASK_COPY.name));
      expect(labelled(ASK_THREADS_COPY.title)).toHaveLength(1);
    });

    it("records its presses under fixed names", async () => {
      state.title = "Formal and the van";
      state.exchanges = [turn()];
      await draw();
      await press(moreLabel(ASK_COPY.name));
      const names = pressNames(tree!.root);
      expect(names).toContain("All threads");
      expect(names).toContain("New thread");
      expect(names.join()).not.toContain("Formal");
    });
  });

  describe("a kept thread being read back (#8548)", () => {
    beforeEach(() => {
      state.title = "Formal and the van";
      state.drafts.set("k1", "and the bus?");
    });

    it("holds the field and Send while it loads, with no keyboard over it", async () => {
      state.reading = "loading";
      await draw();
      expect(labelled(SIDE_PANE_WORDS.threadLoading)).toHaveLength(1);
      expect(focus).not.toHaveBeenCalled();
      expect(words()).toContain("Formal and the van");
      expect(words()).not.toContain("Jordan");
      await press(ASK_COPY.send);
      expect(state.ask).not.toHaveBeenCalled();
      expect(field().props.value).toBe("and the bus?");
    });

    it("offers it again when the read failed", async () => {
      state.reading = "failed";
      await draw();
      expect(words()).toContain(ASK_THREADS_COPY.openFailed);
      await press(ASK_THREADS_COPY.tryAgain);
      expect(state.readAgain).toHaveBeenCalledTimes(1);
    });

    it("says it is gone, with no field to ask in", async () => {
      state.reading = "gone";
      await draw();
      expect(words()).toContain(ASK_THREADS_COPY.gone);
      expect(hosts("TextInput")).toHaveLength(0);
      await press(moreLabel(ASK_COPY.name));
      expect(labelled(ASK_COPY.new_thread)).toHaveLength(1);
    });
  });

  it("asks again with save on, so the turn stays in the thread (#7369)", async () => {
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

  it("keeps Copy on an answer read back, with nothing to report or rate", async () => {
    state.exchanges = [
      turn({
        askId: undefined,
        kept: true,
        answer: answer({ ask_id: null }),
      }),
    ];
    await draw();
    expect(labelled(ASK_COPY.copy_answer)).not.toHaveLength(0);
    expect(labelled(ASK_FEEDBACK_COPY.up)).toHaveLength(0);
    expect(labelled("More for this answer")).toHaveLength(0);
  });

  it("says a kept answer was taken out, and shows nothing of it (#7369)", async () => {
    state.exchanges = [turn({ kept: true, removed: true, askId: undefined })];
    await draw();
    expect(words()).toContain("what did i miss");
    expect(words()).toContain(ASK_THREADS_COPY.removedAnswer);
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
      tree!.root.findAll((node) => node.props.testID === "ask-card-ended"),
    ).not.toHaveLength(0);
    expect(words()).toContain(ASK_THREADS_COPY.cardGone);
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
  });

  it("keeps each thread's words apart (#8548)", async () => {
    await draw("k1");
    await act(async () => field().props.onChangeText("half a quest"));
    unmount();
    await draw("k2");
    expect(field().props.value).toBe("");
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

  describe("where the thread's view sits", () => {
    /**
     * The thread's view, its turns, and the newest of them. The header and
     * the field float over the view's ends (`ConversationRoom`): 60 at the
     * top (none measured, so a one-line header's), 100 at the foot.
     */
    const measured = () => {
      const view = hosts("ScrollView")[0]!;
      const foot = hosts("View").find(
        (node) => node.props.testID === "conversation-foot",
      )!;
      layout(foot, { height: 100 });
      const inside = view.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          typeof node.props.onLayout === "function",
      );
      return { view, thread: inside[0]!, newest: inside[1]! };
    };
    const content = (
      view: { props: Record<string, unknown> },
      height: number,
    ) =>
      act(() =>
        (view.props.onContentSizeChange as (w: number, h: number) => void)(
          390,
          height,
        ),
      );
    const scrolledTo = (view: { props: Record<string, unknown> }, y: number) =>
      act(() =>
        (view.props.onScroll as (event: object) => void)({
          nativeEvent: { contentOffset: { y } },
        }),
      );

    it("moves only as far as the words reach, follows the newest, and lets go once the member drags (Paul, 2026-12-15)", async () => {
      state.exchanges = [turn()];
      await draw();
      const { view, thread, newest } = measured();
      const pads = Object.assign(
        {},
        ...(view.props.contentContainerStyle as object[]),
      ) as { paddingTop: number; paddingBottom: number };
      expect(pads.paddingBottom).toBe(100);
      const top = pads.paddingTop;
      // A thread that still fits never moves: nothing above the new question
      // is pushed up into blank room under it.
      layout(view, { height: 700 });
      layout(thread, { y: top, height: 300 });
      content(view, top + 300 + 100);
      layout(newest, { y: 0, height: 300 });
      expect(scrollTo).not.toHaveBeenCalled();
      // Past the view: it stops at the end of the words, over the field.
      layout(thread, { y: top, height: 700 });
      content(view, top + 700 + 100);
      layout(newest, { y: 400, height: 300 });
      expect(scrollTo).toHaveBeenLastCalledWith({
        y: top + 800 - 700,
        animated: false,
      });
      // Taller than what shows: its last line sits just over the field.
      content(view, top + 1300 + 100);
      layout(newest, { y: 400, height: 900 });
      expect(scrollTo).toHaveBeenLastCalledWith({
        y: top + 1400 - 700,
        animated: false,
      });
      scrollTo.mockClear();
      act(() => view.props.onScrollBeginDrag());
      content(view, top + 1600 + 100);
      layout(newest, { y: 400, height: 1200 });
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("opens at the place the member left it, and at its newest words when that was the end", async () => {
      state.exchanges = [turn()];
      await draw();
      const first = measured();
      layout(first.view, { height: 700 });
      content(first.view, 2000);
      act(() => first.view.props.onScrollBeginDrag());
      scrolledTo(first.view, 420);
      expect(state.places.get("k1")).toEqual({ top: 420, atEnd: false });
      unmount();
      scrollTo.mockClear();

      await draw();
      const again = measured();
      layout(again.view, { height: 700 });
      layout(again.newest, { y: 0, height: 1900 });
      expect(scrollTo).not.toHaveBeenCalled();
      content(again.view, 2000);
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 420, animated: false });
      // It is not the newest question's, so more words don't move it.
      scrollTo.mockClear();
      content(again.view, 2400);
      layout(again.newest, { y: 0, height: 2300 });
      expect(scrollTo).not.toHaveBeenCalled();
      // A new question takes hold again.
      state.exchanges = [turn(), turn({ id: "t2", question: "and then?" })];
      await redraw();
      expect(scrollTo).toHaveBeenCalled();
      scrolledTo(again.view, 1700);
      expect(state.places.get("k1")).toEqual({ top: 1700, atEnd: true });
    });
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
