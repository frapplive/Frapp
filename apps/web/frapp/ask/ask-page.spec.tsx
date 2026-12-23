import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskExchange } from "@repo/hooks";
import {
  ASK_COPY,
  ASK_STARTER,
  type AskAnswer,
  type AskSuggestion,
} from "@repo/validation";

const state = vi.hoisted(() => ({
  attachKinds: ["channel", "event", "task"] as string[],
  choices: [] as {
    kind: "channel" | "event" | "task";
    id: string;
    name: string;
    detail: string | null;
    section: "coming" | "earlier" | null;
  }[],
  access: "yes" as "yes" | "no" | "unknown",
  exchanges: [] as AskExchange[],
  working: false,
  permissions: ["ai:use", "ai:act", "events:create", "members:view"],
  starterMode: "greeting" as "greeting" | "starter" | "deciding",
  starterShown: vi.fn<() => void>(),
  starterInput: null as { canAct: boolean; store: unknown } | null,
  suggestions: [] as AskSuggestion[],
  consent: { answer: "yes" } as { answer: string | null } | null,
  ask: vi.fn<(question: string, options?: object) => Promise<void>>(),
  retry: vi.fn<(id: string, options?: object) => Promise<void>>(),
  reset: vi.fn<() => void>(),
  removeConversation: vi.fn<(id: string) => void>(),
  push: vi.fn<(path: string) => void>(),
  replace: vi.fn<(path: string) => void>(),
  rate: vi.fn<(rating: string) => void>(),
  rating: null as "up" | "down" | null,
  reason: null as string | null,
  turnOn: vi.fn<() => Promise<boolean>>(),
  notNow: vi.fn<() => Promise<void>>(),
  report: vi.fn<(input: object) => Promise<{ already_reported: boolean }>>(),
  signal: vi.fn<(askId: string, signal: string) => void>(),
  open: vi.fn<(chat: object) => void>(),
  conversationId: null as string | null,
  handed: null as { text: string; count: number } | null,
}));
const toast = vi.hoisted(() => vi.fn());
const copyText = vi.hoisted(() => vi.fn());

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

// A listed link's name and its card's actions read the server: the card has
// its own spec (`ask-links-card.spec.tsx`), so here it only says where it is.
vi.mock("@repo/hooks/use-ask-links", () => ({
  useAskLinks: (given: AskAnswer | null) => given?.links ?? [],
}));
vi.mock("./ask-links-card", () => ({
  AskLinksCard: ({ links }: { links: { url: string }[] }) => (
    <section aria-label="Links">{links.map(({ url }) => url)}</section>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("../ui/copy", () => ({ copyText }));
// History's own pane is drawn by its spec; here, what the page hands it.
vi.mock("./ask-history", () => ({
  AskHistoryPane: (props: {
    currentId: string | null;
    onBack: () => void;
    onNew: () => void;
    onOpen: (chat: object) => void;
    onDeleted: (id: string) => void;
  }) => (
    <div data-testid="history" data-current={props.currentId ?? ""}>
      <button type="button" onClick={props.onBack}>
        Back to the conversation
      </button>
      <button type="button" onClick={() => props.onOpen({ id: "chat-1" })}>
        Open a kept chat
      </button>
      <button type="button" onClick={() => props.onDeleted("chat-1")}>
        Delete the open chat
      </button>
    </div>
  ),
}));
vi.mock("./ask-host", () => ({
  useAskHost: () => ({
    access: state.access,
    keptDraft: () => "",
    keepDraft: () => undefined,
    handDraft: () => undefined,
    handed: state.handed,
  }),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: "chapter",
    },
  }),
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
vi.mock("@repo/hooks/use-chat", () => ({ useChannels: () => ({ data: [] }) }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  // The field's chips are the real ones; only the lists the plus offers are set here.
  useAskAttachments: (await importOriginal<typeof import("@repo/hooks")>())
    .useAskAttachments,
  useAskAttachKinds: () => state.attachKinds,
  useRequestAskPhotoUpload: () => ({ mutateAsync: vi.fn() }),
  useAskAttachChoices: (kind: string | null) => ({
    rows: state.choices.filter((row) => row.kind === kind),
    loading: false,
  }),
  ASK_STARTER_KEY_PREFIX: { web: "web-prefix" },
  askStarterStore: (options: { keyPrefix: string }) => ({
    keyPrefix: options.keyPrefix,
    read: async () => "act",
    write: async () => {},
  }),
  useAsk: () => ({
    exchanges: state.exchanges,
    working: state.working,
    ask: state.ask,
    retry: state.retry,
    reset: state.reset,
    removeConversation: state.removeConversation,
    open: state.open,
    conversationId: state.conversationId,
  }),
  useAskSuggestions: () => ({ suggestions: state.suggestions }),
  useActStatus: (options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : ["task"],
  }),
  useMinutesMeetings: () => ({ byId: new Map() }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useCurrentChapter: () => ({ data: { enabled_modules: {} } }),
  useViewerDisplayName: () => "Jordan",
  useViewerUserId: () => "user-1",
  useAskStarter: (input: { canAct: boolean; store: unknown }) => {
    state.starterInput = input;
    return { mode: state.starterMode, starterShown: state.starterShown };
  },
  useAskSignal: () => state.signal,
  useFetchBackworkResource: () => async () => {
    throw new Error("gone");
  },
  selectDownloadUrl: () => null,
  useSmoothText: (text: string) => text,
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

import { AskConversationPane, AskPage } from "./ask-page";
import { NewPage } from "./new-page";

function answer(fields: Partial<AskAnswer> = {}): AskAnswer {
  return {
    status: "answered",
    reason: null,
    text: "Formal moved to April 11.",
    citations: [{ source: 0, at: 25, quote: "moved to April 11" }],
    sources: [
      {
        id: "s1",
        kind: "minutes",
        title: "Chapter",
        detail: null,
        date: "2026-11-15T00:00:00Z",
        target: { type: "meeting", meeting_id: "m1" },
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

const field = () => screen.getByRole("textbox", { name: "What do you need?" });
const send = () => screen.getByRole("button", { name: "Send" });

describe("New and Frapp Intelligence (3E4)", () => {
  beforeEach(() => {
    state.attachKinds = ["channel", "event", "task"];
    state.choices = [];
    state.access = "yes";
    state.exchanges = [];
    state.working = false;
    state.permissions = ["ai:use", "ai:act", "events:create", "members:view"];
    state.starterMode = "greeting";
    state.starterShown.mockReset();
    state.starterInput = null;
    state.suggestions = [];
    state.consent = { answer: "yes" };
    state.rating = null;
    state.reason = null;
    state.conversationId = null;
    state.handed = null;
    for (const mock of [
      state.ask,
      state.retry,
      state.reset,
      state.removeConversation,
      state.push,
      state.replace,
      state.rate,
      state.turnOn,
      state.notNow,
      state.report,
      state.signal,
      state.open,
      toast,
      copyText,
    ])
      mock.mockReset();
    state.ask.mockResolvedValue(undefined);
    state.retry.mockResolvedValue(undefined);
    state.turnOn.mockResolvedValue(true);
    state.report.mockResolvedValue({ already_reported: false });
  });

  // Resources reads both: `new=1` opens Upload (3C13, #7305), and
  // `type=minutes&new=minutes` opens New minutes over the Minutes folder
  // (#7713).
  it("starts New minutes and Upload at the addresses Resources reads on /new", () => {
    state.permissions = ["meetings:record", "chapter_docs:upload"];
    render(<NewPage />);
    const starts = screen.getByRole("list", { name: "Start something new" });
    expect(
      within(starts).getByRole("link", { name: "New minutes" }),
    ).toHaveAttribute("href", "/documents?type=minutes&new=minutes");
    expect(
      within(starts).getByRole("link", { name: "Upload" }),
    ).toHaveAttribute("href", "/documents?new=1");
  });

  it("sends a member without Frapp Intelligence on /ask to /new (#8548)", () => {
    state.access = "no";
    render(<AskPage />);
    expect(state.replace).toHaveBeenCalledWith("/new");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("renders New with greeting and actions on /new", () => {
    render(<NewPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("New");
    expect(screen.getByText(/Jordan/)).toBeInTheDocument();
    const starts = screen.getByRole("list", { name: "Start something new" });
    expect(
      within(starts).getByRole("link", { name: "New event" }),
    ).toHaveAttribute("href", "/events?new=1");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("holds the field's place while it isn't known whether the member has it", () => {
    state.access = "unknown";
    render(<AskPage />);
    expect(
      screen.getByRole("status", { name: "Loading Frapp Intelligence" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("offers only the actions this member's role and modules allow on /new", () => {
    state.permissions = ["members:view"];
    render(<NewPage />);
    expect(
      screen.getByRole("link", { name: "New message" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New event" })).toBeNull();
    expect(screen.queryByRole("link", { name: "New task" })).toBeNull();
  });

  it("opens on the greeting, the field, and suggestions without New actions or new-thread button yet (R11Start, #8548)", async () => {
    state.suggestions = [
      { text: "When and where is Chapter on Sunday?", request: false },
      { text: "Make a task for me", request: true },
    ] as AskSuggestion[];
    render(<AskPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Frapp Intelligence",
    );
    expect(field()).toHaveFocus();
    expect(screen.queryByRole("link", { name: "New event" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "New thread" }),
    ).toBeNull();

    await userEvent.click(
      screen.getByRole("button", {
        name: "When and where is Chapter on Sunday?",
      }),
    );
    // A member with `ai:act` asks with actions on: a request comes back
    // as its card (3E6).
    expect(state.ask).toHaveBeenCalledWith(
      "When and where is Chapter on Sunday?",
      expect.objectContaining({ suggested: true, actions: true }),
    );
    // The request suggestion is offered, and goes like typed words.
    await userEvent.click(
      screen.getByRole("button", { name: "Make a task for me" }),
    );
    expect(state.ask).toHaveBeenLastCalledWith(
      "Make a task for me",
      expect.objectContaining({ suggested: false, actions: true }),
    );
    expect(field()).toHaveAttribute("maxlength", "1000");
  });

  it("opens on the first-open starter from this browser's own record, with the line about acting for a member who can", () => {
    state.starterMode = "starter";
    render(<AskPage />);
    expect(
      screen.getByRole("heading", { level: 3, name: "What can you do?" }),
    ).toBeInTheDocument();
    const answerLine = screen.getByText(ASK_STARTER.answer);
    const actLine = screen.getByText(ASK_STARTER.answer_act);
    const channelLine = screen.getByText(ASK_STARTER.channel);
    expect(
      answerLine.compareDocumentPosition(actLine) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      actLine.compareDocumentPosition(channelLine) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(state.starterShown).toHaveBeenCalled();
    expect(state.starterInput?.canAct).toBe(true);
    expect(state.starterInput?.store).toMatchObject({
      keyPrefix: "web-prefix",
    });
  });

  it("draws the @Frapp channel line on the starter for a member who can't act, and leaves it off the greeting (#8457)", () => {
    state.permissions = ["ai:use", "members:view"];
    state.starterMode = "starter";
    const { rerender } = render(<AskPage />);
    expect(screen.getByText(ASK_STARTER.answer)).toBeInTheDocument();
    expect(screen.queryByText(ASK_STARTER.answer_act)).toBeNull();
    expect(screen.getByText(ASK_STARTER.channel)).toBeInTheDocument();

    state.starterMode = "greeting";
    rerender(<AskPage />);
    expect(screen.queryByText(ASK_STARTER.answer)).toBeNull();
    expect(screen.queryByText(ASK_STARTER.channel)).toBeNull();
  });

  it("sends what is typed on Enter, through the consent gate", async () => {
    render(<AskPage />);
    expect(send()).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(field(), "who owes hours{Enter}");
    expect(state.ask).toHaveBeenCalledWith(
      "who owes hours",
      expect.objectContaining({
        gate: expect.any(Function),
        // Ask's own page keeps its conversation in History (#7369).
        save: true,
      }),
    );
    expect(field()).toHaveValue("");
  });

  it("opens All threads from the small button beside the compose icon, and comes back (R11History, #7369)", async () => {
    state.conversationId = "chat-0";
    render(<AskPage />);
    // Offered before the first question too: a kept thread can be reopened.
    await userEvent.click(screen.getByRole("button", { name: "All threads" }));
    expect(screen.getByTestId("history")).toHaveAttribute(
      "data-current",
      "chat-0",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Back to the conversation" }),
    );
    expect(screen.queryByTestId("history")).toBeNull();
    expect(field()).toBeInTheDocument();
  });

  it("puts an opened thread on screen, and notifies removeConversation when deleted (#7369, #8548)", async () => {
    render(<AskPage />);
    await userEvent.click(screen.getByRole("button", { name: "All threads" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Open a kept chat" }),
    );
    expect(state.open).toHaveBeenCalledWith({ id: "chat-1" });
    expect(screen.queryByTestId("history")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "All threads" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Delete the open chat" }),
    );
    expect(state.removeConversation).toHaveBeenCalledWith("chat-1");
  });

  it("puts words Find hands over into the field while the page is open, and leaves All threads for them (#7427)", async () => {
    const { rerender } = render(<AskPage />);
    await userEvent.click(screen.getByRole("button", { name: "All threads" }));
    state.handed = { text: "dues deadline", count: 1 };
    rerender(<AskPage />);
    expect(screen.queryByTestId("history")).toBeNull();
    expect(field()).toHaveValue("dues deadline");
  });

  it("draws a kept turn that ended in a card no longer waiting, and offers no Think harder on a kept answer (#7369)", () => {
    state.exchanges = [
      turn({
        id: "k1",
        kept: true,
        answer: null,
        keptCard: { suggestionId: null },
      }),
      turn({
        id: "k2",
        question: "what is the fine for missing chapter",
        kept: true,
        askId: null,
        answer: answer({
          status: "not_found",
          text: "",
          citations: [],
          sources: [],
          ask_id: "kept-ask",
        }),
      }),
    ];
    render(<AskPage />);
    expect(screen.getByText(/No longer waiting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Think harder" })).toBeNull();
  });

  it("shows a kept answer that was taken out as one line, with nothing it read (#7369)", () => {
    state.exchanges = [
      {
        ...turn(),
        id: "turn-k1",
        kept: true,
        removed: true,
        answer: answer({ text: "", citations: [], sources: [], ask_id: null }),
      },
    ];
    render(<AskPage />);
    expect(
      screen.getByText("This answer used something you can no longer open."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sources" })).toBeNull();
  });

  it("adds no blank room under a new question, so a thread that still fits doesn't move (Paul, 2026-12-15)", () => {
    state.exchanges = [
      turn(),
      turn({ id: "t2", question: "and after that?", askId: "ask-2" }),
    ];
    const { container } = render(<AskPage />);
    const turns = container.querySelectorAll<HTMLElement>("[data-ask-turn]");
    expect(turns).toHaveLength(2);
    // Until then the newest turn was held a view tall, which pushed every
    // turn above it off the top however short the thread was.
    expect(turns[1]!.style.minHeight).toBe("");
  });

  it("draws an answer: the question, how long it thought, its marker, its source, and the quiet row (R11Answer)", async () => {
    state.exchanges = [turn()];
    render(<AskPage />);
    expect(
      screen.getByRole("heading", { level: 3, name: "what did i miss" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Thought for 12 seconds")).toBeInTheDocument();
    expect(screen.getByText(/Formal moved to April 11/)).toBeInTheDocument();
    // Sources fold into a count at the end of the row (Paul, 2026-12-15).
    expect(screen.queryByRole("list", { name: "Sources" })).toBeNull();
    const fold = screen.getByRole("button", { name: "1 source" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(fold);
    expect(fold).toHaveAttribute("aria-expanded", "true");
    const sources = screen.getByRole("list", { name: "Sources" });
    const chip = within(sources).getByRole("link");
    expect(chip).toHaveAttribute("href", "/meetings/m1");
    expect(
      screen.getByRole("link", { name: "Source 1: Chapter" }),
    ).toHaveAttribute("href", "/meetings/m1");
    await userEvent.click(chip);
    expect(state.signal).toHaveBeenCalledWith("ask-1", "source_opened");

    await userEvent.click(screen.getByRole("button", { name: "Good answer" }));
    expect(state.rate).toHaveBeenCalledWith("up");
    expect(
      screen.getByRole("button", { name: "Copy answer" }),
    ).toBeInTheDocument();
    // Report is not on the row: it is inside the answer's "...".
    expect(screen.queryByRole("button", { name: /Report/ })).toBeNull();
  });

  it("puts Think harder and Report this in the answer's menu, and Report sends the answer", async () => {
    state.exchanges = [turn()];
    render(<AskPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for this answer" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Think harder" }),
    );
    expect(state.retry).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ effort: "more" }),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "More for this answer" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Report this" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Report this answer",
    });
    expect(
      within(dialog).getByText(/Sent with your report, encrypted/),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: /What's wrong with it\?/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "It's wrong or made up" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send report" }),
    );
    expect(state.report).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "ask_answer",
        subjectId: "ask-1",
        reason: "wrong",
        receipt: "sealed",
      }),
    );
  });

  it("after a thumbs down asks why, then offers Report this on that reason", async () => {
    state.exchanges = [turn()];
    state.rating = "down";
    state.reason = "wrong";
    render(<AskPage />);
    expect(screen.getByText("What went wrong?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "It's wrong" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Send this answer to the Frapp team",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Report this answer",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send report" }),
    );
    expect(state.report).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "wrong" }),
    );
    // A report sent folds the reasons away to the thanks line.
    expect(
      await screen.findByText("Thanks for the feedback."),
    ).toBeInTheDocument();
  });

  it("copies the answer's words without their markdown", async () => {
    state.exchanges = [
      turn({ answer: answer({ text: "Formal is **April 11**." }) }),
    ];
    render(<AskPage />);
    await userEvent.click(screen.getByRole("button", { name: "Copy answer" }));
    expect(copyText).toHaveBeenCalledWith(
      "Formal is April 11.",
      "Copied",
      "Copy answer",
    );
  });

  it("says so when a backwork file it found won't download", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    state.exchanges = [
      turn({
        answer: answer({
          sources: [
            {
              id: "s1",
              kind: "backwork",
              title: "Exam 2",
              detail: null,
              date: null,
              target: { type: "backwork", backwork_id: "b1" },
            },
          ],
        }),
      }),
    ];
    render(<AskPage />);
    await userEvent.click(screen.getByRole("button", { name: /1 source$/ }));
    const sources = screen.getByRole("list", { name: "Sources" });
    await userEvent.click(within(sources).getByRole("button"));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "That source didn't open.",
      }),
    );
    opened.mockRestore();
  });

  it("rates and reports a couldn't-find-that answer too", () => {
    state.exchanges = [
      turn({
        answer: answer({
          status: "not_found",
          text: "",
          citations: [],
          sources: [],
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByRole("button", { name: "Bad answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "More for this answer" }),
    ).toBeInTheDocument();
  });

  it("still asks why after a thumbs down when the answer was reported from its menu", async () => {
    state.exchanges = [turn()];
    const view = render(<AskPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for this answer" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Report this" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Report this answer",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: /What's wrong with it\?/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Something else" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send report" }),
    );
    state.rating = "down";
    view.rerender(<AskPage />);
    expect(screen.getByText("What went wrong?")).toBeInTheDocument();
    // Already reported: no second offer to send it.
    expect(
      screen.queryByRole("button", {
        name: "Send this answer to the Frapp team",
      }),
    ).toBeNull();
  });

  it("offers a new thread once there is a turn, which clears the thread", async () => {
    state.exchanges = [turn()];
    render(<AskPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "New thread" }),
    );
    expect(state.reset).toHaveBeenCalled();
  });

  it("says Frapp is off for this member, with the way back to Meet Frapp Intelligence (R15Ask)", async () => {
    state.exchanges = [
      turn({
        thoughtMs: undefined,
        answer: answer({
          status: "unavailable",
          reason: "consent_required",
          ask_id: null,
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByText("Turn on Frapp Intelligence to ask questions."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Turn on Frapp Intelligence" }),
    );
    expect(state.retry).toHaveBeenCalledWith("t1", expect.any(Object));
  });

  it("says the chapter's allowance is used, with nothing to press", () => {
    state.exchanges = [
      turn({
        thoughtMs: undefined,
        answer: answer({
          status: "unavailable",
          reason: "chapter_limit",
          ask_id: null,
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByText(/Your chapter has used its AI allowance/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says your allowance is used, and leaves the next question to the server (R15Ask)", async () => {
    state.exchanges = [
      turn({
        thoughtMs: undefined,
        answer: answer({
          status: "unavailable",
          reason: "member_limit",
          ask_id: null,
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByText(/You've reached today's limit for questions/, {
        selector: "p",
      }),
    ).toBeInTheDocument();
    // Send doesn't wait on an allowance that may be back by now.
    await userEvent.type(field(), "again{Enter}");
    expect(state.ask).toHaveBeenCalledWith("again", expect.any(Object));
  });

  it("offers Try again on a read that failed on Frapp's side (R15Ask)", async () => {
    state.exchanges = [
      turn({
        thoughtMs: undefined,
        answer: answer({
          status: "unavailable",
          reason: "not_available",
          ask_id: null,
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByText(
        "Frapp couldn't answer because of a problem on its end.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retry).toHaveBeenCalledWith("t1", expect.any(Object));
  });

  it("says nothing was found, with Think harder (R15Ask)", async () => {
    state.exchanges = [
      turn({
        answer: answer({
          status: "not_found",
          text: "",
          citations: [],
          sources: [],
        }),
      }),
    ];
    render(<AskPage />);
    expect(
      screen.getByText(
        "I couldn't find that in your chapter's documents, minutes or records, or in Frapp's help pages.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Think harder" }));
    expect(state.retry).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ effort: "more" }),
    );
  });

  it("draws the contact cards the server filled in", () => {
    state.exchanges = [
      turn({
        answer: answer({
          contacts: [
            {
              user_id: "u2",
              name: "Tess Vaughn",
              phone: "555-0100",
              email: null,
            },
          ],
        }),
      }),
    ];
    render(<AskPage />);
    const card = screen.getByRole("region", { name: "Tess Vaughn" });
    expect(
      within(card).getByRole("link", { name: "555-0100" }),
    ).toHaveAttribute("href", "tel:555-0100");
  });

  it("names a listed link in the sentence, with its card under the words and over the notes (#8555)", () => {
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
        }),
      }),
    ];
    render(<AskPage />);
    const pill = screen.getByRole("link", { name: "Retreat sign-up" });
    expect(pill).toHaveAttribute("href", url);
    const card = screen.getByRole("region", { name: "Links" });
    expect(card).toHaveTextContent(url);
    const note = screen.getByText(ASK_COPY.truncated);
    const FOLLOWS = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(pill.compareDocumentPosition(card) & FOLLOWS).toBeTruthy();
    expect(card.compareDocumentPosition(note) & FOLLOWS).toBeTruthy();
  });

  it("asks Meet Frapp Intelligence at the first question, and Continue turns it on", async () => {
    state.consent = { answer: null };
    render(<AskPage />);
    await userEvent.type(field(), "hello{Enter}");
    const gate = (
      state.ask.mock.calls[0]?.[1] as { gate: () => Promise<boolean> }
    ).gate;
    let answered: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      answered = gate();
    });
    const dialog = await screen.findByRole("dialog", {
      name: "Meet Frapp Intelligence",
    });
    expect(
      within(dialog).getByRole("link", { name: "Privacy policy" }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Continue" }),
    );
    expect(state.turnOn).toHaveBeenCalled();
    await expect(answered).resolves.toBe(true);
  });

  it("counts closing Meet Frapp Intelligence as no, and opens it clean the next time", async () => {
    state.consent = { answer: null };
    render(<AskPage />);
    await userEvent.type(field(), "hello{Enter}");
    const gate = (
      state.ask.mock.calls[0]?.[1] as { gate: () => Promise<boolean> }
    ).gate;
    let answered: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      answered = gate();
    });
    await screen.findByRole("dialog", { name: "Meet Frapp Intelligence" });
    await userEvent.keyboard("{Escape}");
    await expect(answered).resolves.toBe(false);
    expect(state.notNow).not.toHaveBeenCalled();
  });

  it("closes back to chat", async () => {
    render(<AskPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Close Frapp Intelligence" }),
    );
    expect(state.push).toHaveBeenCalledWith("/chat");
  });

  describe("the plus (Paul, 2026-12-19)", () => {
    beforeEach(() => {
      state.choices = [
        {
          kind: "event",
          id: "e1",
          name: "Formal",
          detail: "Saturday, February 6 · 8:00 PM",
          section: "coming",
        },
        {
          kind: "event",
          id: "e0",
          name: "Rush week",
          detail: "Monday, September 7 · 6:00 PM",
          section: "earlier",
        },
        {
          kind: "channel",
          id: "c1",
          name: "general",
          detail: null,
          section: null,
        },
      ];
    });

    async function attach(kind: string, name: string) {
      await userEvent.click(screen.getByRole("button", { name: "Attach" }));
      await userEvent.click(
        await screen.findByRole("menuitem", { name: kind }),
      );
      await userEvent.click(
        await screen.findByRole("option", { name: new RegExp(name) }),
      );
    }

    it("attaches an event and a chat, sends them with the question, then clears", async () => {
      render(<AskPage />);
      await attach("Event", "Formal");
      await attach("Chat", "general");
      expect(
        screen.getByRole("button", { name: "Remove Formal" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Remove general" }),
      ).toBeInTheDocument();
      await userEvent.type(field(), "who needs a ride{Enter}");
      expect(state.ask.mock.calls[0]?.[1]).toMatchObject({
        attached: [
          expect.objectContaining({ kind: "event", id: "e1", name: "Formal" }),
          expect.objectContaining({
            kind: "channel",
            id: "c1",
            name: "general",
          }),
        ],
      });
      expect(
        screen.queryByRole("button", { name: "Remove Formal" }),
      ).toBeNull();
    });

    it("lists events coming up, then earlier ones, under their headings", async () => {
      render(<AskPage />);
      await userEvent.click(screen.getByRole("button", { name: "Attach" }));
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Event" }),
      );
      expect(await screen.findByText("Coming up")).toBeInTheDocument();
      expect(screen.getByText("Earlier")).toBeInTheDocument();
      const names = screen.getAllByRole("option").map((row) => row.textContent);
      expect(names[0]).toContain("Formal");
      expect(names[1]).toContain("Rush week");
    });

    it("offers no Event or Task while the chapter has that part off", async () => {
      state.attachKinds = ["channel"];
      render(<AskPage />);
      await userEvent.click(screen.getByRole("button", { name: "Attach" }));
      expect(
        await screen.findByRole("menuitem", { name: "Chat" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Event" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Task" })).toBeNull();
    });

    it("takes a chip off with its X before sending", async () => {
      render(<AskPage />);
      await attach("Event", "Formal");
      await userEvent.click(
        screen.getByRole("button", { name: "Remove Formal" }),
      );
      await userEvent.type(field(), "anything new{Enter}");
      expect(state.ask.mock.calls[0]?.[1]).toMatchObject({ attached: [] });
    });

    it("shows what went with a question over its bubble", () => {
      state.exchanges = [
        turn({ attached: [{ kind: "event", id: "e1", name: "Formal" }] }),
      ];
      render(<AskPage />);
      expect(screen.getByRole("list", { name: "Attached" })).toHaveTextContent(
        "Formal",
      );
    });
  });

  describe("beside a page (#7997)", () => {
    const fullPage = vi.fn();
    const close = vi.fn();
    const opened = {
      kind: "event" as const,
      id: "e1",
      name: "Work Week Day 1",
    };
    const panel = (
      over: Partial<
        Parameters<typeof AskConversationPane>[0]["panel"] & object
      > = {},
    ) => (
      <AskConversationPane
        onClose={close}
        panel={{ opened, onFullPage: fullPage, back: null, ...over }}
      />
    );

    it("asks with the open page attached until its X takes it off", async () => {
      render(panel());
      expect(screen.getByText("Work Week Day 1")).toBeInTheDocument();
      await userEvent.type(field(), "add the fan to this{Enter}");
      expect(state.ask.mock.calls[0]?.[1]).toMatchObject({
        attached: [opened],
      });
      await userEvent.click(
        screen.getByRole("button", { name: "Remove Work Week Day 1" }),
      );
      expect(screen.queryByText("Work Week Day 1")).toBeNull();
      await userEvent.type(field(), "and the lights{Enter}");
      expect(state.ask.mock.calls[1]?.[1]).toMatchObject({ attached: [] });
    });

    it("brings a removed chip back once another record was opened", async () => {
      const { rerender } = render(panel());
      await userEvent.click(
        screen.getByRole("button", { name: "Remove Work Week Day 1" }),
      );
      const other = {
        kind: "event" as const,
        id: "e2",
        name: "Work Week Day 2",
      };
      rerender(panel({ opened: other }));
      expect(screen.getByText("Work Week Day 2")).toBeInTheDocument();
      rerender(panel());
      expect(screen.getByText("Work Week Day 1")).toBeInTheDocument();
    });

    it("is a side pane beside the page, and takes the page's room over it", () => {
      const side = ".fr\\:w-side-pane";
      const { container, unmount } = render(panel());
      expect(container.querySelector(side)).not.toBeNull();
      unmount();
      const over = render(panel({ back: { to: "Calendar", onBack: vi.fn() } }));
      expect(over.container.querySelector(side)).toBeNull();
      expect(screen.getByRole("button", { name: /Calendar/ })).toBeVisible();
    });

    it("opens the same thread as a full page, and closes", async () => {
      render(panel());
      await userEvent.click(screen.getByRole("button", { name: "Full page" }));
      expect(fullPage).toHaveBeenCalled();
      await userEvent.click(
        screen.getByRole("button", { name: "Close Frapp Intelligence" }),
      );
      expect(close).toHaveBeenCalled();
    });

    it("has no chip and no Full page on its own page", () => {
      render(<AskPage />);
      expect(screen.queryByRole("button", { name: "Full page" })).toBeNull();
      expect(screen.queryByText("Work Week Day 1")).toBeNull();
    });
  });
});
