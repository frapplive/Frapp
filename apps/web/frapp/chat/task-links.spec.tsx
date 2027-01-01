import "fake-indexeddb/auto";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import type {
  DocumentMentionOption,
  EventMentionOption,
  TaskMention,
  TaskMentionOption,
} from "@repo/hooks";
import {
  COMPOSER_WORDS,
  recordMentionSuggestions,
  recordMentionToken,
  taskMentionSuggestions,
  taskMentionToken,
  type FrappLinkResolved,
  type RecordMentionTarget,
} from "@repo/validation";
import { loadDraft } from "@/lib/chat/offline-queue";
import { useChannelDraft } from "@/lib/chat/use-channel-draft";
import { Composer } from "./composer";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";
import { MessageBody } from "./message-body";
import { OnBackground } from "@repo/ui/web/message-words";

/**
 * The composer's `+` list, step 3e of #6450 (R6Composer, "Linking an event,
 * task or document": "Typing + lists what already exists. It lands in the
 * message as a pill."). Which tasks and in what order is
 * `taskMentionSuggestions`'s, and the label and token rules are
 * `@repo/validation`'s, specced there; this is the list around them, the
 * send and the edit, and the pill a message draws.
 */
const state = vi.hoisted(() => ({
  tasksOn: true,
  eventsOn: false,
  documentsOn: false,
  tasks: [] as TaskMentionOption[],
  events: [] as EventMentionOption[],
  documents: [] as DocumentMentionOption[],
  mention: undefined as TaskMention | null | undefined,
  /** What `/frapp-links/resolve` answered, by record id. */
  resolved: {} as Record<string, FrappLinkResolved | null | undefined>,
  labelFor: (() => "+Task") as (target: RecordMentionTarget) => string,
  refresh: (() => undefined) as (content: string) => void,
  now: new Date(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: false, provider: "" }),
  useRecordMention: ({ id }: { id: string }) => ({ data: state.resolved[id] }),
  useTaskMention: () => ({ data: state.mention }),
  useNowDate: () => state.now,
  useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: state.tasksOn,
    events: state.eventsOn,
    documents: state.documentsOn,
    any: state.tasksOn || state.eventsOn || state.documentsOn,
  }),
  useRecordMentionOptions: (query: string | null, now: Date) => ({
    options:
      query === null
        ? []
        : recordMentionSuggestions(
            {
              tasks: state.tasksOn
                ? taskMentionSuggestions(state.tasks, query)
                : [],
              events: state.eventsOn ? state.events : [],
              documents: state.documentsOn ? state.documents : [],
            },
            query,
            now,
          ),
    isLoading: false,
  }),
  useRecordMentionLabelFor: () => state.labelFor,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => state.refresh,
}));

/** Whose drafts the stored composer keeps (`useChatDraftScope`). */
const DRAFTS = { userId: "auth-alice" };
vi.mock("@/lib/chat/chat-scope", () => ({
  useChatDraftScope: () => DRAFTS,
}));

const RIDE = "11111111-1111-4111-8111-111111111111";
const RISK = "22222222-2222-4222-8222-222222222222";
const MEETING = "33333333-3333-4333-8333-333333333333";
const POLICY = "44444444-4444-4444-8444-444444444444";

const task = (
  id: string,
  title: string,
  extra: Partial<TaskMentionOption> = {},
): TaskMentionOption => ({
  id,
  title,
  done: false,
  due_date: null,
  due_at: null,
  status: "TODO",
  assignee_id: null,
  assignee_name: null,
  ...extra,
});

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 28, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  state.tasksOn = true;
  state.eventsOn = false;
  state.documentsOn = false;
  state.events = [
    {
      id: MEETING,
      name: "Risk committee meeting",
      start_time: "2026-12-01T19:00:00",
    },
  ];
  state.documents = [
    { id: POLICY, title: "Risk management policy", created_at: null },
  ];
  state.resolved = {};
  state.tasks = [
    task(RIDE, "Ride list for formal", { assignee_name: "Cole Hartman" }),
    task(RISK, "Risk policy sign-off", { done: true }),
  ];
  state.mention = undefined;
  state.labelFor = () => "+Task";
  state.refresh = vi.fn();
  state.now = new Date();
});
afterEach(cleanup);

const MENTIONS: ComposerMentions = {
  members: [{ user_id: "u1", display_name: "Riley Park", avatar_url: null }],
  roles: [],
  spacedNames: ["Riley Park"],
  titleOf: () => null,
  avatarFor: () => null,
  avatarTintFor: () => ({ fill: "#333", text: "#eee" }) as never,
};

function Harness({
  onSend = vi.fn(),
  onSaveEdit = vi.fn(async () => undefined),
  target = null,
  mentions = MENTIONS,
}: {
  onSend?: (...args: unknown[]) => void;
  onSaveEdit?: (...args: unknown[]) => Promise<void>;
  target?: ComposerTarget | null;
  mentions?: ComposerMentions | null;
}) {
  const [draft, setDraft] = useState("");
  return (
    <Composer
      placeholder="Message # general"
      draft={draft}
      onDraftChange={setDraft}
      target={target}
      onCancelTarget={() => undefined}
      onSend={onSend}
      onSaveEdit={onSaveEdit}
      onTyping={() => undefined}
      mentions={mentions}
    />
  );
}

/**
 * The composer as a conversation mounts it: its draft kept by
 * `useChannelDraft`, in the real table (fake-indexeddb).
 */
function StoredHarness({
  channelId,
  onSend,
}: {
  channelId: string;
  onSend?: (...args: unknown[]) => void;
}) {
  const kept = useChannelDraft(channelId);
  return (
    <Composer
      placeholder="Message # general"
      draft={kept.draft}
      onDraftChange={kept.setDraft}
      draftPicks={kept.picks}
      onDraftPicksChange={kept.setPicks}
      target={null}
      onCancelTarget={() => undefined}
      onSend={onSend ?? vi.fn()}
      onSaveEdit={vi.fn(async () => undefined)}
      onTyping={() => undefined}
      mentions={MENTIONS}
    />
  );
}

const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const list = () => screen.queryByRole("listbox", { name: / to link$/ });
const options = () =>
  within(list() as HTMLElement)
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("the composer's + list (R6Composer)", () => {
  it("lists the tasks the member can see, open ones first, each with who has it or Done", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "read this +");
    expect(options()).toEqual([
      "Ride list for formalCole Hartman",
      "Risk policy sign-offDone",
    ]);
    await user.type(field(), "ri");
    expect(options()).toEqual([
      "Ride list for formalCole Hartman",
      "Risk policy sign-offDone",
    ]);
    await user.type(field(), "d");
    expect(options()).toEqual(["Ride list for formalCole Hartman"]);
    // Nothing matches: not drawn, so Enter sends as ever.
    await user.type(field(), "zz");
    expect(list()).not.toBeInTheDocument();
  });

  it("opens on a + that starts a word only, and never beside an open @ list", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "2 +1 a+b ");
    expect(list()).not.toBeInTheDocument();
    await user.clear(field());
    await user.type(field(), "@ri");
    expect(
      screen.getByRole("listbox", { name: COMPOSER_WORDS.mentionList }),
    ).toBeInTheDocument();
    expect(list()).not.toBeInTheDocument();
  });

  it("is never offered while the chapter has Tasks off", async () => {
    state.tasksOn = false;
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "+ri");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("picks with Enter, writes + and the title, and sends the task's token in its place", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "read this before saturday +ri");
    await user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    expect(field().value).toBe(
      "read this before saturday +Ride list for formal ",
    );
    expect(list()).not.toBeInTheDocument();
    // Typing on after a pick never reopens the list on the pick's `+`,
    // even with words of its own title.
    await user.type(field(), "list");
    expect(list()).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    const body = `read this before saturday ${taskMentionToken(RIDE)} list`;
    expect(onSend).toHaveBeenCalledWith(body, [], [], []);
    expect(state.refresh).toHaveBeenCalledWith(body);
    expect(field().value).toBe("");
  });

  it("picks with Tab and a click alike; Escape closes it and Enter then sends", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "+ris");
    await user.keyboard("{Tab}");
    expect(field().value).toBe("+Risk policy sign-off ");
    expect(field()).toHaveFocus();
    await user.type(field(), "and +rid");
    await user.click(screen.getByRole("option", { name: /Ride list/ }));
    expect(field().value).toBe(
      "+Risk policy sign-off and +Ride list for formal ",
    );
    expect(field()).toHaveFocus();
    await user.type(field(), "+r");
    await user.keyboard("{Escape}");
    expect(list()).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      `${taskMentionToken(RISK)} and ${taskMentionToken(RIDE)} +r`,
      [],
      [],
      [],
    );
  });

  it("leaves a label the member changed as their words, which link nothing", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "+rid");
    await user.keyboard("{Enter}");
    await user.type(field(), "{Backspace}{Backspace}{Backspace}");
    await user.keyboard("{Escape}{Enter}");
    expect(onSend).toHaveBeenCalledWith("+Ride list for form", [], [], []);
  });

  it("shows an edit's tasks as their labels, and saves an unchanged one as the same token", async () => {
    state.labelFor = ({ id }) =>
      id === RIDE ? "+Ride list for formal" : "+Task";
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    render(
      <Harness
        onSaveEdit={onSaveEdit}
        target={{
          kind: "edit",
          messageId: "m1",
          text: `see ${taskMentionToken(RIDE)}`,
        }}
      />,
    );
    expect(field().value).toBe("see +Ride list for formal");
    await user.type(field(), " and +ris");
    await user.keyboard("{Enter}{Enter}");
    const saved = `see ${taskMentionToken(RIDE)} and ${taskMentionToken(RISK)}`;
    expect(onSaveEdit).toHaveBeenCalledWith("m1", saved, [], []);
    expect(state.refresh).toHaveBeenCalledWith(saved);
  });

  it("keeps a link picked in an edit before the chapter's names come in (#8791)", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    const target: ComposerTarget = {
      kind: "edit",
      messageId: "m1",
      text: "@Riley Park see",
      mentioned: ["u1"],
    };
    const { rerender } = render(
      <Harness
        onSaveEdit={onSaveEdit}
        target={target}
        mentions={{ ...MENTIONS, members: [] }}
      />,
    );
    await user.type(field(), " +ris");
    await user.keyboard("{Enter}");
    rerender(<Harness onSaveEdit={onSaveEdit} target={target} />);
    await user.keyboard("{Enter}");
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m1",
      `@Riley Park see ${taskMentionToken(RISK)}`,
      [{ user_id: "u1", label: "Riley Park" }],
      [],
    );
  });

  it("spends the picks with the send: the same words typed again link nothing", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "+rid");
    await user.keyboard("{Enter}{Enter}");
    expect(onSend).toHaveBeenLastCalledWith(taskMentionToken(RIDE), [], [], []);
    await user.type(field(), "+Ride list for formal");
    await user.keyboard("{Escape}{Enter}");
    expect(onSend).toHaveBeenLastCalledWith(
      "+Ride list for formal",
      [],
      [],
      [],
    );
  });

  it("links the copy picked last when a label is erased and picked again", async () => {
    state.tasks = [
      task(RIDE, "Clean kitchen", { assignee_name: "Cole Hartman" }),
      task(RISK, "Clean kitchen", { assignee_name: "Riley Park" }),
    ];
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "+clean");
    await user.keyboard("{Enter}");
    await user.clear(field());
    await user.type(field(), "+clean");
    await user.keyboard("{ArrowDown}{Enter}{Enter}");
    expect(onSend).toHaveBeenCalledWith(taskMentionToken(RISK), [], [], []);
  });

  it("sends the task's token for a draft that came back from storage (#6844)", async () => {
    // The page reloading, as far as the draft can tell: the composer and the
    // hook that keeps its draft are gone, and only the stored row is left.
    const onSend = vi.fn();
    const user = userEvent.setup();
    const first = render(<StoredHarness channelId="channel-a" />);
    await user.type(field(), "+rid");
    await user.keyboard("{Enter}");
    const words = field().value;
    expect(words).toBe("+Ride list for formal ");
    await waitFor(async () =>
      expect((await loadDraft(DRAFTS, "channel-a")).picks.links).toEqual([
        { kind: "task", id: RIDE, label: "+Ride list for formal" },
      ]),
    );
    first.unmount();

    render(<StoredHarness channelId="channel-a" onSend={onSend} />);
    await waitFor(() => expect(field().value).toBe(words));
    await user.click(field());
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith(taskMentionToken(RIDE), [], [], []);
    // Sent: the words and the picks are both spent.
    expect(field().value).toBe("");
    await waitFor(async () =>
      expect(await loadDraft(DRAFTS, "channel-a")).toEqual({
        body: "",
        picks: { people: [], links: [] },
      }),
    );
  });

  it("keeps each channel's picks with that channel's draft", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    const view = render(<StoredHarness channelId="channel-c" />);
    await user.type(field(), "+rid");
    await user.keyboard("{Enter}");
    await waitFor(async () =>
      expect((await loadDraft(DRAFTS, "channel-c")).body).not.toBe(""),
    );

    // Another channel, with the same label typed by hand: nothing picked.
    view.rerender(<StoredHarness channelId="channel-d" onSend={onSend} />);
    await waitFor(() => expect(field().value).toBe(""));
    await user.type(field(), "+Ride list for formal{Escape}{Enter}");
    expect(onSend).toHaveBeenCalledWith("+Ride list for formal", [], [], []);
  });

  it("lists tasks in a composer with no one to @, as the New message pane is", async () => {
    const user = userEvent.setup();
    render(<Harness mentions={null} />);
    await user.type(field(), "+rid");
    expect(options()).toEqual(["Ride list for formalCole Hartman"]);
    await user.type(field(), " @ri");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});

describe("events and documents in the + list (#6843)", () => {
  beforeEach(() => {
    state.eventsOn = true;
    state.documentsOn = true;
    state.now = new Date("2026-11-28T12:00:00");
  });

  it("lists an event with its day, then tasks, then a document, as the board does", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "read this before saturday +ri");
    expect(options()).toEqual([
      "Risk committee meetingTuesday, December 1",
      "Ride list for formalCole Hartman",
      "Risk policy sign-offDone",
      "Risk management policyDocument",
    ]);
  });

  it("offers no documents while Chapter Files is off, and no events while Events is", async () => {
    state.documentsOn = false;
    const user = userEvent.setup();
    const first = render(<Harness />);
    await user.type(field(), "+ris");
    expect(options()).toEqual([
      "Risk committee meetingTuesday, December 1",
      "Risk policy sign-offDone",
    ]);
    first.unmount();
    state.documentsOn = true;
    state.eventsOn = false;
    render(<Harness />);
    await user.type(field(), "+ris");
    expect(options()).toEqual([
      "Risk policy sign-offDone",
      "Risk management policyDocument",
    ]);
  });

  it("names the list for the kinds the chapter has on", async () => {
    const user = userEvent.setup();
    const all = render(<Harness />);
    await user.type(field(), "+");
    expect(list()).toHaveAccessibleName(
      COMPOSER_WORDS.linkList(["event", "task", "document"]),
    );
    expect(list()).toHaveAccessibleName("Events, tasks and documents to link");
    all.unmount();
    state.eventsOn = false;
    state.documentsOn = false;
    render(<Harness />);
    await user.type(field(), "+");
    expect(list()).toHaveAccessibleName("Tasks to link");
  });

  it("opens with Tasks off, as long as one kind is on", async () => {
    state.tasksOn = false;
    state.documentsOn = false;
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "+");
    expect(options()).toEqual(["Risk committee meetingTuesday, December 1"]);
  });

  it("writes + and the name for each pick, and sends each record's own token", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "+risk c");
    await user.keyboard("{Enter}");
    expect(field().value).toBe("+Risk committee meeting ");
    await user.type(field(), "see +risk man");
    await user.keyboard("{Enter}");
    expect(field().value).toBe(
      "+Risk committee meeting see +Risk management policy ",
    );
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      `${recordMentionToken("event", MEETING)} see ${recordMentionToken("document", POLICY)}`,
      [],
      [],
      [],
    );
  });

  it("shows an edit's event as its label, and saves it as the same token", async () => {
    state.labelFor = ({ kind }) => (kind === "event" ? "+Formal" : "+Task");
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    const sent = `be at ${recordMentionToken("event", MEETING)}`;
    render(
      <Harness
        onSaveEdit={onSaveEdit}
        target={{ kind: "edit", messageId: "m1", text: sent }}
      />,
    );
    expect(field().value).toBe("be at +Formal");
    await user.type(field(), " early");
    await user.keyboard("{Enter}");
    expect(onSaveEdit).toHaveBeenCalledWith("m1", `${sent} early`, [], []);
  });
});

describe("a linked event or document in a message (#6843)", () => {
  const body = (
    <MessageBody
      content={`be at ${recordMentionToken("event", MEETING)} and read ${recordMentionToken("document", POLICY)}.`}
      chips={() => false}
    />
  );

  it("draws each as a pill that opens it: the event with its day, the document as Document", () => {
    state.now = new Date("2026-11-28T12:00:00");
    state.resolved = {
      [MEETING]: {
        key: `event:${MEETING}`,
        state: "ok",
        title: "Risk committee meeting",
        date: "2026-12-01T19:00:00",
        author: null,
      },
      [POLICY]: {
        key: `document:${POLICY}`,
        state: "ok",
        title: "Risk management policy",
        date: null,
        author: null,
      },
    };
    render(body);
    const event = screen.getByRole("link", { name: /Risk committee meeting/ });
    expect(event).toHaveAttribute("href", `/events?event=${MEETING}`);
    expect(event.textContent).toBe(
      "Risk committee meeting\u00a0· Tuesday,\u00a0December\u00a01",
    );
    const doc = screen.getByRole("link", { name: /Risk management policy/ });
    expect(doc).toHaveAttribute("href", `/documents?document=${POLICY}`);
    expect(doc.textContent).toBe("Risk management policy\u00a0· Document");
  });

  it("reads a neutral word that opens nothing to a reader without access, and says when one is gone", () => {
    state.resolved = {
      [MEETING]: {
        key: `event:${MEETING}`,
        state: "hidden",
        title: null,
        date: null,
        author: null,
      },
      [POLICY]: null,
    };
    const { container } = render(body);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.textContent).toBe(
      "be at an\u00a0event and read Removed\u00a0document.",
    );
    expect(container.textContent).not.toContain("http");
  });

  it("shows the kind's word while the name is being read, never the address", () => {
    const { container } = render(body);
    expect(container.textContent).toBe("be at Event and read Document.");
  });
});

describe("a linked task in a message (R6Composer: lands as a pill)", () => {
  it("draws the title and its facts, and opens the task", () => {
    state.mention = {
      task_id: RIDE,
      state: "ok",
      title: "Ride list for formal",
      done: false,
      assignee_name: "Cole Hartman",
      due_at: null,
      due_date: null,
      status: "TODO",
      reminder_count: 0,
    } as TaskMention;
    render(
      <MessageBody
        content={`read ${taskMentionToken(RIDE)} please`}
        chips={() => false}
      />,
    );
    const pill = screen.getByRole("link", { name: /Ride list for formal/ });
    expect(pill).toHaveAttribute("href", `/events?task=${RIDE}`);
    expect(pill.textContent).toBe(
      "Ride list for formal\u00a0· Cole\u00a0Hartman",
    );
  });

  it("reads its due against the shared clock, so it turns overdue in place", () => {
    state.mention = {
      task_id: RIDE,
      state: "ok",
      title: "Ride list for formal",
      done: false,
      assignee_name: null,
      // Ahead on the real clock, past on the shared one.
      due_at: "2030-01-01T17:00:00.000Z",
      due_date: null,
      status: "TODO",
      reminder_count: 0,
    } as TaskMention;
    state.now = new Date("2030-01-02T17:00:00.000Z");
    render(
      <MessageBody content={taskMentionToken(RIDE)} chips={() => false} />,
    );
    const due = screen.getByRole("link").lastElementChild as HTMLElement;
    expect(due).toHaveClass("ui-record-pill-fact--ink-late");
  });

  it("paints an opaque fill over a chat background, a see-through one on plain", () => {
    state.mention = {
      task_id: RIDE,
      state: "ok",
      title: "Ride list for formal",
      done: false,
      assignee_name: null,
      due_at: null,
      due_date: null,
      status: "TODO",
      reminder_count: 0,
    } as TaskMention;
    const words = (
      <MessageBody content={taskMentionToken(RIDE)} chips={() => false} />
    );
    const { rerender } = render(words);
    const solid = "ui-record-pill-frame--fill-solid";
    expect(screen.getByRole("link")).not.toHaveClass(solid);
    rerender(
      <OnBackground.Provider value={true}>{words}</OnBackground.Provider>,
    );
    expect(screen.getByRole("link")).toHaveClass(solid);
  });

  it('reads "a task" and opens nothing for a reader who can\'t see it', () => {
    state.mention = { task_id: RIDE, state: "hidden" } as TaskMention;
    render(
      <MessageBody content={taskMentionToken(RIDE)} chips={() => false} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("a task")).toBeInTheDocument();
  });
});
