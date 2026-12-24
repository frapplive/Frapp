import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  councilQuestion,
  type CouncilQuestion,
  type NeedsYouList,
  type NeedsYouRow,
} from "@repo/hooks";
import {
  CHANNELS_HOME_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
} from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/**
 * Needs you on the phone (#8301): what each kind of row opens, what its
 * press and hold offers, the tick and the x on a reminder, and the fold.
 * Which rows there are and their words are `@repo/hooks`' own specs.
 */
const data = vi.hoisted(() => ({
  list: null as NeedsYouList | null,
  asked: vi.fn(),
  servesChapter: true,
  collapsed: new Set<string>(),
  fold: vi.fn(),
  hide: vi.fn(),
  clear: vi.fn(),
  remind: vi.fn(),
  council: {
    asking: null as CouncilQuestion | null,
    open: vi.fn(),
    close: vi.fn(),
    answer: vi.fn(),
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("./use-home-reads", () => ({
  useHomeReads: () => ({
    events: data.servesChapter,
    tasks: data.servesChapter,
    known: true,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNeedsYou: (options: { tasks?: boolean }) => {
    data.asked(options);
    return data.list;
  },
  useNeedsYouState: () => "in",
  useNeedsYouWrites: () => ({
    hide: data.hide,
    clear: data.clear,
    remind: data.remind,
  }),
  useChapterAccent: () => null,
  useCouncilAnswer: () => data.council,
  useSidebarPreferences: () => ({ collapsed: data.collapsed }),
  useSetSidebarSectionCollapsed: () => ({ mutate: data.fold }),
}));

import { NeedsYou } from "./needs-you";
import { FrappUi } from "../ui/provider";

const place = { channelId: "social", messageId: "m-1", threadRootId: null };
const rows = {
  task: {
    kind: "task",
    key: "task:t-1",
    taskId: "t-1",
    title: "Book the bus",
    detail: "Due yesterday",
    day: "Yesterday",
    late: true,
  },
  bidVote: {
    kind: "bid-vote",
    key: "bid-vote:v-1",
    voteId: "v-1",
    title: "Bid vote · 3 left",
    detail: "Voting closes tomorrow at 8:00 PM",
    day: "Tomorrow",
  },
  poll: {
    ...place,
    kind: "poll",
    key: "poll:m-1",
    title: "Which night for formal?",
    detail: "Poll in social · closes tomorrow",
    day: "Tomorrow",
  },
  reminder: {
    ...place,
    messageId: "m-2",
    threadRootId: "m-root",
    kind: "reminder",
    key: "reminder:m-2",
    title: "Send the venue contract",
    detail: "Reminder · Jordan Park in exec",
    day: "Today",
    opens: true,
  },
  signup: {
    ...place,
    messageId: "m-3",
    kind: "signup",
    key: "signup:m-3",
    title: "Parents weekend setup",
    detail: "Sign-up in events",
    day: null,
  },
  council: {
    kind: "council",
    key: "council:link-1",
    linkId: "link-1",
    askedAt: "2026-12-23T12:00:00",
    askedBy: null,
    councilName: "Interfraternity Council",
    recruits: true,
    title: "Interfraternity Council",
    detail: "Council invite",
    day: null,
  },
  request: {
    kind: "council-request",
    key: "council-request:link-2",
    linkId: "link-2",
    askedAt: "2026-12-23T12:00:00",
    askedBy: null,
    chapterName: "Phi Gamma Delta",
    title: "Phi Gamma Delta",
    detail: "Asks to join",
    day: null,
  },
} satisfies Record<string, NeedsYouRow>;

let tree: ReactTestRenderer | null = null;
const opened: string[] = [];
const { find, press, longPress } = pressByLabel(() => tree!);

async function draw() {
  const node: ReactElement = (
    <FrappUi>
      <NeedsYou onOpenPath={(path) => opened.push(path)} />
    </FrappUi>
  );
  await act(async () => {
    tree = create(node);
  });
}
const said = () => screenText(tree!);

beforeEach(() => {
  data.list = { rows: [], reminders: [] };
  data.collapsed = new Set();
  data.servesChapter = true;
  opened.length = 0;
  data.council.asking = null;
  data.council.open.mockClear();
  data.council.answer.mockClear();
  for (const spy of [data.asked, data.fold, data.hide, data.clear, data.remind])
    spy.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

describe("Needs you (#8301)", () => {
  it("isn't there when nothing waits", async () => {
    data.list = null;
    await draw();
    expect(said()).not.toContain(CHANNELS_HOME_WORDS.needsYou);
  });

  it("shows three rows, then the rest, then three again", async () => {
    data.list = {
      rows: [rows.task, rows.poll, rows.reminder, rows.signup],
      reminders: [],
    };
    await draw();
    expect(said()).toContain(CHANNELS_HOME_WORDS.needsYou);
    expect(said()).toContain("Due yesterday");
    expect(said()).not.toContain(rows.signup.title);
    await press(CHANNELS_HOME_WORDS.showMore(1));
    expect(said()).toContain(rows.signup.title);
    await press(CHANNELS_HOME_WORDS.showLess);
    expect(said()).not.toContain(rows.signup.title);
  });

  it("opens a vote on bids, and offers no way to hide it (#7674)", async () => {
    data.list = { rows: [rows.bidVote], reminders: [] };
    await draw();
    expect(find(/^Bid vote/, "onLongPress")).toEqual([]);
    await press(/^Bid vote/);
    expect(opened).toEqual(["/bid-vote?vote=v-1"]);
  });

  it("opens the task, the card in its channel and the reply in its thread", async () => {
    data.list = { rows: [rows.task, rows.poll, rows.reminder], reminders: [] };
    await draw();
    await press(/^Book the bus/);
    await press(/^Which night/);
    await press(/^Send the venue/);
    expect(opened).toEqual([
      expect.stringContaining("t-1"),
      expect.stringMatching(/social.*m-1/),
      expect.stringMatching(/social.*m-root/),
    ]);
  });

  it("hides a card from its press and hold, and offers a task none", async () => {
    data.list = { rows: [rows.task, rows.poll], reminders: [] };
    await draw();
    expect(find(/^Book the bus/, "onLongPress")).toEqual([]);
    await longPress(/^Which night/);
    await press(CHANNELS_HOME_WORDS.hide);
    expect(data.hide).toHaveBeenCalledWith(rows.poll);
  });

  it("clears a due reminder from its tick", async () => {
    data.list = { rows: [rows.reminder], reminders: [] };
    await draw();
    await press(CHANNELS_HOME_WORDS.doneWith(rows.reminder.title));
    expect(data.clear).toHaveBeenCalledWith("m-2");
    expect(opened).toEqual([]);
  });

  it("keeps a reminder whose channel is gone clearable, opening nothing", async () => {
    data.list = { rows: [{ ...rows.reminder, opens: false }], reminders: [] };
    await draw();
    await longPress(/^Send the venue/);
    expect(said()).not.toContain(CHANNELS_HOME_WORDS.openMessage);
    await press(CHANNELS_HOME_WORDS.done);
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("keeps reminders to come under one line, each with an x", async () => {
    data.list = { rows: [], reminders: [rows.reminder] };
    await draw();
    expect(said()).not.toContain(rows.reminder.title);
    await press(CHANNELS_HOME_WORDS.remindersSet(1));
    expect(said()).toContain(rows.reminder.title);
    await press(CHANNELS_HOME_WORDS.clearReminderOf(rows.reminder.title));
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("opens a council's invite as a question, going nowhere", async () => {
    data.list = { rows: [rows.council], reminders: [] };
    await draw();
    await press(/^Interfraternity Council/);
    expect(data.council.open).toHaveBeenCalledWith(rows.council);
    expect(opened).toEqual([]);
  });

  it.each([
    [COUNCIL_INVITE_WORDS.join, "accepted"],
    [COUNCIL_INVITE_WORDS.decline, "declined"],
  ])("answers the invite with %s", async (word, answer) => {
    data.list = { rows: [rows.council], reminders: [] };
    data.council.asking = councilQuestion(rows.council);
    await draw();
    expect(said()).toContain("Join Interfraternity Council?");
    expect(said()).toContain(COUNCIL_INVITE_WORDS.sees(true)!);
    await press(word);
    expect(data.council.answer).toHaveBeenCalledWith(answer);
  });

  it("leaves the invite waiting on Not now", async () => {
    data.list = { rows: [rows.council], reminders: [] };
    data.council.asking = councilQuestion(rows.council);
    await draw();
    await press(COUNCIL_INVITE_WORDS.later);
    expect(data.council.close).toHaveBeenCalled();
    expect(data.council.answer).not.toHaveBeenCalled();
  });

  it("opens a chapter's request with who is asking", async () => {
    data.list = { rows: [rows.request], reminders: [] };
    await draw();
    await press(/^Phi Gamma Delta/);
    expect(data.council.open).toHaveBeenCalledWith(rows.request);
    data.council.asking = councilQuestion({
      ...rows.request,
      askedBy: {
        name: "Morgan Ellis",
        title: "President",
        school_email: "morgan@northfield.edu",
      },
    });
    await draw();
    expect(said()).toContain("Let Phi Gamma Delta join?");
    expect(said()).toContain("President · morgan@northfield.edu");
    await press(COUNCIL_REQUEST_WORDS.accept);
    expect(data.council.answer).toHaveBeenCalledWith("accepted");
  });

  it("folds with the member's other sections", async () => {
    data.list = { rows: [rows.poll], reminders: [] };
    data.collapsed = new Set(["needs-you"]);
    await draw();
    expect(said()).toContain(CHANNELS_HOME_WORDS.needsYou);
    expect(said()).not.toContain(rows.poll.title);
  });

  it("asks for no tasks in a council, which has none", async () => {
    data.servesChapter = false;
    await draw();
    expect(data.asked).toHaveBeenCalledWith({
      tasks: false,
      events: false,
    });
  });
});
