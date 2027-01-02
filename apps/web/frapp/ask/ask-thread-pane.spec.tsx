import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AskExchange,
  AskThreadPlace,
  AskThreadReading,
} from "@repo/hooks";
import {
  createAskFieldStore,
  type AskFieldStore,
} from "@repo/hooks/ask-attach";
import {
  ASK_COPY,
  OFFLINE_WORD,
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
  rate: vi.fn<(rating: string) => void>(),
  rating: null as "up" | "down" | null,
  reason: null as string | null,
  turnOn: vi.fn<() => Promise<boolean>>(),
  notNow: vi.fn<() => Promise<void>>(),
  report: vi.fn<(input: object) => Promise<{ already_reported: boolean }>>(),
  signal: vi.fn<(askId: string, signal: string) => void>(),
  title: null as string | null,
  reading: "ready" as AskThreadReading,
  offline: false,
  readAgain: vi.fn<() => void>(),
  draft: "",
  field: null as AskFieldStore | null,
  keepDraft: vi.fn<(words: string) => void>(),
  from: null as { kind: "channel" | "event" | "task"; id: string } | null,
  searched: false,
  place: null as AskThreadPlace | null,
}));
const toast = vi.hoisted(() => vi.fn());
const copyText = vi.hoisted(() => vi.fn());
const copied = vi.hoisted(() => vi.fn());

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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/ui/web/copy", async () => {
  const { useCopyState } = await import("@repo/hooks/use-copy-state");
  return {
    copyText,
    useCopying: () =>
      useCopyState(async (value, target) => {
        copied(await value(), target);
      }, 2000),
  };
});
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
  useViewerUserId: () => "u-me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("@repo/hooks/use-chat", () => ({ useChannels: () => ({ data: [] }) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/messages",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("../shell/open-channel", () => ({
  useOpenChannel: () => ({ channelId: null }),
}));
vi.mock("./ask-threads-pane", () => ({ AskThreadsPane: () => null }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  // The chips are the real ones; only the lists the plus offers are set here.
  ...(await importOriginal<typeof import("@repo/hooks")>().then(
    ({ askChipsShown, useAskAttachments }) => ({
      askChipsShown,
      useAskAttachments,
    }),
  )),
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
    title: state.title,
    from: state.from,
    searched: state.searched,
    reading: state.reading,
    readAgain: state.readAgain,
    draft: () => state.draft,
    field: state.field,
    keepDraft: state.keepDraft,
    place: () => state.place,
    keepPlace: (place: AskThreadPlace) => {
      state.place = place;
    },
  }),
  // The shared rule names the record (`useAskOpenedRecord`, its own spec).
  useAskOpenedRecord: (opened: { kind: string; id: string } | null) =>
    opened ? { ...opened, name: `${opened.kind} ${opened.id}` } : null,
  useAskSuggestions: () => ({ suggestions: state.suggestions }),
  useActStatus: (options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : ["task"],
  }),
  useMinutesMeetings: () => ({ byId: new Map() }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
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

vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));

import { AskPanel } from "./ask-panel";
import { AskThreadPane } from "./ask-thread-pane";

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

type PaneProps = Parameters<typeof AskThreadPane>[0];

/** What the panel gives the pane (`./ask-panel`). */
const ways = {
  onAllThreads: vi.fn<() => void>(),
  onNew: vi.fn<() => void>(),
  onClose: vi.fn<() => void>(),
};
const VIEW: PaneProps["view"] = { kind: "thread", key: "k1" };
const pane = (over: Partial<PaneProps> = {}) => (
  <AskThreadPane view={VIEW} beside={null} back={null} {...ways} {...over} />
);

const field = () => screen.getByRole("textbox", { name: "What do you need?" });
const send = () => screen.getByRole("button", { name: "Send" });

describe("a thread with Frapp Intelligence (3E4, #8548)", () => {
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
    state.title = null;
    state.reading = "ready";
    state.offline = false;
    state.draft = "";
    state.field = createAskFieldStore();
    state.from = null;
    state.searched = false;
    state.place = null;
    for (const mock of [
      state.ask,
      state.retry,
      state.rate,
      state.turnOn,
      state.notNow,
      state.report,
      state.signal,
      state.readAgain,
      state.keepDraft,
      ways.onAllThreads,
      ways.onNew,
      ways.onClose,
      toast,
      copyText,
    ])
      mock.mockReset();
    state.ask.mockResolvedValue(undefined);
    state.retry.mockResolvedValue(undefined);
    state.turnOn.mockResolvedValue(true);
    state.report.mockResolvedValue({ already_reported: false });
  });

  it("opens on the greeting, the field and the suggestions, the request among them, with no New thread button and no name yet (R11Start)", async () => {
    state.suggestions = [
      { text: "When and where is Chapter on Sunday?", request: false },
      { text: "Make a task for me", request: true },
    ] as AskSuggestion[];
    render(pane());
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent("Frapp Intelligence");
    expect(title.parentElement).toHaveTextContent(/^Frapp Intelligence$/);
    expect(field()).toHaveFocus();
    expect(screen.queryByRole("button", { name: "New thread" })).toBeNull();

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
    render(pane());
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
    const { rerender } = render(pane());
    expect(screen.getByText(ASK_STARTER.answer)).toBeInTheDocument();
    expect(screen.queryByText(ASK_STARTER.answer_act)).toBeNull();
    expect(screen.getByText(ASK_STARTER.channel)).toBeInTheDocument();

    state.starterMode = "greeting";
    rerender(pane());
    expect(screen.queryByText(ASK_STARTER.answer)).toBeNull();
    expect(screen.queryByText(ASK_STARTER.channel)).toBeNull();
  });

  it("sends what is typed on Enter, through the consent gate", async () => {
    render(pane());
    expect(send()).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(field(), "who owes hours{Enter}");
    expect(state.ask).toHaveBeenCalledWith(
      "who owes hours",
      expect.objectContaining({
        gate: expect.any(Function),
        // Kept with the member's threads (#7369).
        save: true,
      }),
    );
    expect(field()).toHaveValue("");
  });

  it("names an open thread under the title, and offers All threads and New thread (#8548)", async () => {
    state.title = "who still owes hours";
    state.exchanges = [turn()];
    render(pane());
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent(/^Frapp Intelligence$/);
    expect(title.parentElement).toHaveTextContent("who still owes hours");
    await userEvent.click(screen.getByRole("button", { name: "All threads" }));
    expect(ways.onAllThreads).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "New thread" }));
    expect(ways.onNew).toHaveBeenCalled();
  });

  it("keeps what is typed with the thread, and has it back when opened again", async () => {
    state.draft = "dues dead";
    render(pane());
    expect(field()).toHaveValue("dues dead");
    await userEvent.type(field(), "l");
    expect(state.keepDraft).toHaveBeenLastCalledWith("dues deadl");
    await userEvent.type(field(), "ine{Enter}");
    // Sent words never wait in the field.
    expect(state.keepDraft).toHaveBeenLastCalledWith("");
  });

  describe("its field, back from All threads with words left in it (#8753)", () => {
    afterEach(() => vi.restoreAllMocks());

    it("is as tall as the words, and watched, so a narrower window sizes it again", () => {
      vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(77);
      const watch = vi.spyOn(window.ResizeObserver.prototype, "observe");
      state.draft = "who still owes hours\nand who is done";
      state.exchanges = [turn()];
      const panel = {} as Parameters<typeof AskPanel>[0]["panel"];
      const at = (view: Parameters<typeof AskPanel>[0]["view"]) => (
        <AskPanel view={view} panel={panel} back={null} />
      );
      const { rerender } = render(at(VIEW));
      const before = field();
      rerender(at({ kind: "threads", from: VIEW.key }));
      expect(before).not.toBeInTheDocument();
      rerender(at(VIEW));
      expect(field().style.height).toBe("77px");
      // By identity: the matcher would take the first field for this one.
      expect(watch.mock.calls.some(([node]) => node === field())).toBe(true);
    });
  });

  it("closes on Escape, and takes the focus back when it is opened again", async () => {
    const { rerender } = render(pane());
    (document.activeElement as HTMLElement).blur();
    rerender(pane({ view: { ...VIEW } }));
    expect(field()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(ways.onClose).toHaveBeenCalled();
  });

  describe("while a kept thread is read back (#8548)", () => {
    beforeEach(() => {
      state.title = "who still owes hours";
    });

    it("holds the thread's shape and its field, with Send waiting", async () => {
      state.reading = "loading";
      render(pane());
      expect(
        screen.getByRole("status", { name: "Loading this thread" }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Jordan/)).toBeNull();
      await userEvent.type(field(), "and last week{Enter}");
      expect(send()).toHaveAttribute("aria-disabled", "true");
      expect(state.ask).not.toHaveBeenCalled();
      expect(field()).toHaveValue("and last week");
    });

    it("says it couldn't open, with Try again", async () => {
      state.reading = "failed";
      render(pane());
      expect(
        screen.getByText("This thread couldn't open."),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(state.readAgain).toHaveBeenCalled();
    });

    it("says it is gone, with nothing to type in, and Escape still closes it", async () => {
      state.reading = "gone";
      render(pane());
      expect(
        screen.getByText("This thread is no longer here."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).toBeNull();
      await userEvent.keyboard("{Escape}");
      expect(ways.onClose).toHaveBeenCalled();
    });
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
    render(pane());
    expect(screen.getByText(/No longer waiting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Think harder" })).toBeNull();
  });

  it("keeps Copy and the sources on an answer read back, with nothing to report or rate", () => {
    state.exchanges = [
      turn({ kept: true, askId: null, answer: answer({ ask_id: null }) }),
    ];
    render(pane());
    expect(screen.getByRole("button", { name: "Copy answer" })).toBeVisible();
    expect(screen.getByRole("button", { name: "1 source" })).toBeVisible();
    for (const name of ["Good answer", "More for this answer"])
      expect(screen.queryByRole("button", { name })).toBeNull();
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
    render(pane());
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
    const { container } = render(pane());
    const turns = container.querySelectorAll<HTMLElement>("[data-ask-turn]");
    expect(turns).toHaveLength(2);
    // Until then the newest turn was held a view tall, which pushed every
    // turn above it off the top however short the thread was.
    expect(turns[1]!.style.minHeight).toBe("");
  });

  it("draws an answer: the question, how long it thought, its marker, its source, and the quiet row (R11Answer)", async () => {
    state.exchanges = [turn()];
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
    await userEvent.click(screen.getByRole("button", { name: "Copy answer" }));
    expect(copied).toHaveBeenCalledWith("Formal is April 11.", "Copy answer");
    // The button itself says it took (#8600).
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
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
    render(pane());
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
    render(pane());
    expect(
      screen.getByRole("button", { name: "Bad answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "More for this answer" }),
    ).toBeInTheDocument();
  });

  it("still asks why after a thumbs down when the answer was reported from its menu", async () => {
    state.exchanges = [turn()];
    const view = render(pane());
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
    view.rerender(pane());
    expect(screen.getByText("What went wrong?")).toBeInTheDocument();
    // Already reported: no second offer to send it.
    expect(
      screen.queryByRole("button", {
        name: "Send this answer to the Frapp team",
      }),
    ).toBeNull();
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
    render(pane());
    expect(
      screen.getByText("Frapp Intelligence is off for you."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
    render(pane());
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
      render(pane());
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
      render(pane());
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
      render(pane());
      await userEvent.click(screen.getByRole("button", { name: "Attach" }));
      expect(
        await screen.findByRole("menuitem", { name: "Chat" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Event" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Task" })).toBeNull();
    });

    // The review of #8548: All threads and back dropped it.
    it("keeps what is attached when the pane goes to All threads and back", async () => {
      const first = render(pane());
      await attach("Event", "Formal");
      first.unmount();
      render(pane());
      expect(
        screen.getByRole("button", { name: "Remove Formal" }),
      ).toBeInTheDocument();
    });

    it("takes a chip off with its X before sending", async () => {
      render(pane());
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
      render(pane());
      expect(screen.getByRole("list", { name: "Attached" })).toHaveTextContent(
        "Formal",
      );
    });
  });

  it("holds Send while offline, with the words kept", async () => {
    state.offline = true;
    render(pane());
    const typed = screen.getByRole("textbox", { name: ASK_COPY.placeholder });
    await userEvent.type(typed, "When is formal?{Enter}");
    const send = screen.getByRole("button", { name: ASK_COPY.send });
    expect(send).toHaveAccessibleDescription(OFFLINE_WORD);
    expect(send).toHaveAttribute("aria-disabled", "true");
    expect(state.ask).not.toHaveBeenCalled();
    expect(typed).toHaveValue("When is formal?");
  });

  it("keeps what was written before a question was stopped, over Try again", () => {
    state.exchanges = [
      turn({
        phase: "failed",
        answer: null,
        preview: "Formal moved",
        failure: { message: ASK_COPY.stopped, retryable: true },
      }),
    ];
    render(pane());
    const words = screen.getByText("Formal moved");
    const stopped = screen.getByText(ASK_COPY.stopped);
    expect(
      words.compareDocumentPosition(stopped) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: ASK_COPY.try_again }),
    ).toBeInTheDocument();
  });

  describe("where it opens (#8548)", () => {
    const SCROLLER = ".fr\\:overflow-y-auto";
    const view = (container: HTMLElement) =>
      container.querySelector<HTMLElement>(SCROLLER)!;
    /** A turn of 2,000 in a view of 500, which moves up as the view scrolls. */
    const tall = () => {
      vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(2000);
      vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
        function (this: Element) {
          const scrolled = this.closest(SCROLLER);
          const inside = scrolled !== null && scrolled !== this;
          return new DOMRect(0, inside ? -scrolled.scrollTop : 0, 0, 0);
        },
      );
    };
    const scrollTo = (element: HTMLElement, top: number) => {
      element.scrollTop = top;
      fireEvent.scroll(element);
    };
    afterEach(() => vi.restoreAllMocks());

    it("is the place the member left it, and a new question takes it from there", () => {
      state.exchanges = [turn()];
      const first = render(pane());
      scrollTo(view(first.container), 900);
      // Up is the member's own move, so it lets go of the newest words.
      scrollTo(view(first.container), 420);
      expect(state.place).toEqual({ top: 420, atEnd: false });
      first.unmount();

      const again = render(pane());
      expect(view(again.container).scrollTop).toBe(420);
      tall();
      state.exchanges = [turn(), turn({ id: "t2", question: "and then?" })];
      again.rerender(pane());
      expect(view(again.container).scrollTop).toBe(1500);
    });

    it("holds still under a card's open form, until a question asked since is answered", () => {
      tall();
      state.exchanges = [turn()];
      state.place = { top: 300, atEnd: true };
      const drawn = render(pane());
      const form = document.createElement("div");
      form.setAttribute("data-form-in-card", "");
      form.append(document.createElement("input"));
      const element = view(drawn.container);
      element.append(form);
      element.scrollTop = 700;
      state.exchanges = [
        turn(),
        turn({ id: "t2", phase: "working", answer: null }),
      ];
      form.querySelector("input")!.focus();
      drawn.rerender(pane());
      expect(element.scrollTop).toBe(700);
      // Asked from the field, it is brought into view.
      drawn.container.querySelector("textarea")!.focus();
      state.exchanges = [
        turn(),
        turn({ id: "t3", phase: "working", answer: null }),
      ];
      drawn.rerender(pane());
      expect(element.scrollTop).toBe(1500);
    });

    it("is its newest words when that is where it was left", () => {
      tall();
      state.exchanges = [turn()];
      state.place = { top: 300, atEnd: true };
      const { container } = render(pane());
      expect(view(container).scrollTop).toBe(1500);
    });
  });

  describe("beside a page (#7997)", () => {
    const event = { kind: "event", id: "e1" } as const;

    it("asks with the open page attached until its X takes it off", async () => {
      render(pane({ beside: event }));
      expect(screen.getByText("event e1")).toBeInTheDocument();
      await userEvent.type(field(), "add the fan to this{Enter}");
      expect(state.ask.mock.calls[0]?.[1]).toMatchObject({
        attached: [{ ...event, name: "event e1" }],
      });
      await userEvent.click(
        screen.getByRole("button", { name: "Remove event e1" }),
      );
      expect(screen.queryByText("event e1")).toBeNull();
      await userEvent.type(field(), "and the lights{Enter}");
      expect(state.ask.mock.calls[1]?.[1]).toMatchObject({ attached: [] });
    });

    it("brings a removed chip back once another record was opened", async () => {
      const { rerender } = render(pane({ beside: event }));
      await userEvent.click(
        screen.getByRole("button", { name: "Remove event e1" }),
      );
      rerender(pane({ beside: { kind: "event", id: "e2" } }));
      expect(screen.getByText("event e2")).toBeInTheDocument();
      rerender(pane({ beside: event }));
      expect(screen.getByText("event e1")).toBeInTheDocument();
    });

    it("keeps the record it was started from, whatever the page opens after", () => {
      state.from = { kind: "task", id: "t1" };
      render(pane({ beside: event }));
      expect(screen.getByText("task t1")).toBeInTheDocument();
      expect(screen.queryByText("event e1")).toBeNull();
    });

    it("asks about the whole chapter when Search started it, not the page's record", () => {
      state.searched = true;
      render(pane({ beside: event }));
      expect(screen.queryByText("event e1")).toBeNull();
    });

    it("is a side pane beside the page, and takes the page's room over it", async () => {
      const side = ".fr\\:w-side-pane";
      const { container, unmount } = render(pane());
      expect(container.querySelector(side)).not.toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: "Close Frapp Intelligence" }),
      );
      expect(ways.onClose).toHaveBeenCalled();
      unmount();
      const over = render(pane({ back: { to: "Calendar", onBack: vi.fn() } }));
      expect(over.container.querySelector(side)).toBeNull();
      expect(screen.getByRole("button", { name: /Calendar/ })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Close Frapp Intelligence" }),
      ).toBeNull();
    });
  });
});
