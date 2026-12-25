import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  councilQuestion,
  type CouncilQuestion,
  type NeedsYouList,
  type NeedsYouRow,
} from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import {
  CHANNELS_HOME_WORDS,
  CHAPTER_TAB_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  EMPTY_PLACES,
  ERROR_CARD_WORDS,
  NEW_ACTION_LABELS,
  PHOTOS_COPY,
  SHELL_WORDS,
} from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";

/**
 * What needs the member, as notes (#9142): what each kind opens, what a hold
 * offers, and what its box does, on the page with all of them, then the two
 * on top of the Chapter tab with the tab around them. Which notes there are
 * and their words are `@repo/hooks`' own specs.
 */
const data = vi.hoisted(() => ({
  list: null as NeedsYouList | null,
  asked: vi.fn(),
  servesChapter: true,
  state: "in" as "coming" | "in" | "missing",
  retry: vi.fn(),
  held: false,
  setup: null as { title: string; list: { progress: string } } | null,
  look: { kind: "chapter", permissions: [] as string[] },
  memberships: [] as unknown[],
  tick: vi.fn(),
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
vi.mock("../shell/use-home-reads", () => ({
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
  useNeedsYouState: () => data.state,
  useNeedsYouRetry: () => ({ retrying: false, retry: data.retry }),
  useNeedsYouWrites: () => ({
    hide: data.hide,
    clear: data.clear,
    remind: data.remind,
  }),
  useChapterAccent: () => null,
  useCouncilAnswer: () => data.council,
  useNeedsYouTicks: (rows: readonly NeedsYouRow[]) => ({
    rows: rows.map((row) => ({ row, done: false })),
    tick: data.tick,
  }),
  useSetupRow: () => data.setup,
  useSetupRowState: () => "in",
  useHideSetup: () => vi.fn(),
  useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  useListChapters: () => ({ data: data.memberships }),
  usePermissionList: () => data.look.permissions,
}));
vi.mock("@repo/hooks/chapter-tiles", () => ({
  useChapterTiles: () => tiles,
}));
vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    useShellLook: () =>
      shellLook(
        { name: "Northfield", enabled_modules: {}, kind: data.look.kind },
        data.look.permissions,
      ),
  };
});
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: data.held ? "ended" : null }),
}));
vi.mock("../council/council-notice", () => ({ CouncilNotice: () => null }));
vi.mock("../shell/chapter-doors", async (original) => ({
  ...(await original<object>()),
  useChapterDoors: () => ({
    places: ["directory", "resources", "photos", "recruitment"].map(
      (place) => ({
        key: place,
        label: place,
        symbol: "folder",
        path: `/${place}`,
        place,
      }),
    ),
    settings: null,
  }),
}));
vi.mock("../shell/new-actions", () => ({
  useNewActionKeys: () =>
    data.look.permissions.includes("members:invite") ? ["invite"] : [],
}));
const select = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/select-chapter", () => ({ useSelectChapter: () => select }));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ chapterId: "c1" }),
}));

import { useRouter } from "expo-router";
import { albumPath, DIRECTORY_INVITE_PATH, SHELL_PATHS } from "../shell/places";
import { FrappUi } from "../ui/provider";
import { ChapterTab } from "./chapter-tab";
import { NeedsScreen } from "./needs-screen";

const tiles = vi.hoisted(() => ({
  directory: { line: "23 members", faces: [], empty: false },
  resources: { line: "Chapter meeting", empty: false },
  photos: {
    line: "Founders Day, 48 photos",
    prints: [],
    albumId: "a-1",
    empty: false,
  },
  recruitment: {
    line: "12 prospects, 4 to follow up",
    toFollowUp: 4,
    empty: false,
  },
}));

const place = { channelId: "social", messageId: "m-1", threadRootId: null };
const rows = {
  task: {
    kind: "task",
    key: "task:t-1",
    taskId: "t-1",
    title: "Book the bus",
    detail: "Due yesterday",
    late: true,
    tick: {} as never,
  },
  bidVote: {
    kind: "bid-vote",
    key: "bid-vote:v-1",
    voteId: "v-1",
    title: "Bid vote · 3 left",
    detail: "Voting closes tomorrow at 8:00 PM",
  },
  poll: {
    ...place,
    kind: "poll",
    key: "poll:m-1",
    title: "Which night for formal?",
    detail: "Poll in social · closes tomorrow",
  },
  reminder: {
    ...place,
    messageId: "m-2",
    threadRootId: "m-root",
    kind: "reminder",
    key: "reminder:m-2",
    title: "Send the venue contract",
    detail: "Reminder · Jordan Park in exec",
    opens: true,
  },
  signup: {
    ...place,
    messageId: "m-3",
    kind: "signup",
    key: "signup:m-3",
    title: "Parents weekend setup",
    detail: "Sign-up in events",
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
  },
} satisfies Record<string, NeedsYouRow>;

let tree: ReactTestRenderer | null = null;
const router = vi.mocked(useRouter)();
const opened = () =>
  vi.mocked(router.push).mock.calls.map(([path]) => String(path));
const { find, press, longPress } = pressByLabel(() => tree!);

async function draw(page: ReactElement = <NeedsScreen />) {
  await act(async () => {
    tree?.unmount();
    tree = create(<FrappUi>{page}</FrappUi>);
  });
}
const said = () => screenText(tree!);

beforeEach(() => {
  data.list = { rows: [], reminders: [] };
  data.servesChapter = true;
  data.held = false;
  data.state = "in";
  data.setup = null;
  data.look = { kind: "chapter", permissions: [] };
  data.memberships = [];
  vi.mocked(router.push).mockClear();
  data.council.asking = null;
  data.council.open.mockClear();
  data.council.answer.mockClear();
  for (const spy of [data.asked, data.tick, data.hide, data.clear, data.remind])
    spy.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

describe("Needs you, the page of all of them", () => {
  it("says so with a picture when nothing waits", async () => {
    await draw();
    expect(said()).toContain(EMPTY_PLACES.needsYou.line);
  });

  it("says a read failed over what did load, and reads it again", async () => {
    data.state = "missing";
    await draw();
    expect(said()).not.toContain(EMPTY_PLACES.needsYou.line);
    expect(said()).toContain(CHANNELS_HOME_WORDS.needsYouFailed);
    data.list = { rows: [rows.task], reminders: [] };
    await draw();
    expect(said()).toContain(rows.task.title);
    await press(ERROR_CARD_WORDS.retry);
    expect(data.retry).toHaveBeenCalled();
  });

  it("has First steps among them, as the tab counts it", async () => {
    data.setup = { title: "First steps", list: { progress: "1 of 4 done" } };
    data.list = { rows: [rows.task, rows.poll], reminders: [] };
    await draw(<ChapterTab />);
    expect(said()).toContain(CHAPTER_TAB_WORDS.seeAll(3));
    await draw();
    expect(said()).toContain("1 of 4 done");
  });

  it("opens a vote on bids, and offers no way to hide it (#7674)", async () => {
    data.list = { rows: [rows.bidVote], reminders: [] };
    await draw();
    expect(find(/^Bid vote/, "onLongPress")).toEqual([]);
    await press(/^Bid vote/);
    expect(opened()).toEqual(["/bid-vote?vote=v-1"]);
  });

  it("opens the task, the card in its channel and the reply in its thread", async () => {
    data.list = { rows: [rows.task, rows.poll, rows.reminder], reminders: [] };
    await draw();
    // One push a visit, so each is a visit of its own.
    for (const title of [/^Book the bus/, /^Which night/, /^Send the venue/]) {
      await draw();
      await press(title);
    }
    expect(opened()).toEqual([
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
    expect(opened()).toEqual([]);
  });

  it("keeps a reminder whose channel is gone clearable, opening nothing", async () => {
    data.list = { rows: [{ ...rows.reminder, opens: false }], reminders: [] };
    await draw();
    await longPress(/^Send the venue/);
    expect(said()).not.toContain(CHANNELS_HOME_WORDS.openMessage);
    await press(CHANNELS_HOME_WORDS.done);
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("ticks a task from its box, and opens nothing", async () => {
    data.list = { rows: [rows.task], reminders: [] };
    await draw();
    await press(TASK_VIEW_WORDS.tick(rows.task.title));
    expect(data.tick).toHaveBeenCalledWith({ row: rows.task, done: false });
    expect(opened()).toEqual([]);
  });

  it("gives a task no box while the chapter can't write", async () => {
    data.list = { rows: [rows.task], reminders: [] };
    data.held = true;
    await draw();
    expect(find(TASK_VIEW_WORDS.tick(rows.task.title))).toEqual([]);
  });

  it("keeps reminders to come under their own heading, each with a box that takes it back", async () => {
    data.list = { rows: [], reminders: [rows.reminder] };
    await draw();
    expect(said()).toContain(CHANNELS_HOME_WORDS.remindersSet(1));
    expect(find(CHANNELS_HOME_WORDS.doneWith(rows.reminder.title))).toEqual([]);
    await press(CHANNELS_HOME_WORDS.clearReminderOf(rows.reminder.title));
    expect(data.clear).toHaveBeenCalledWith("m-2");
  });

  it("opens a council's invite as a question, going nowhere", async () => {
    data.list = { rows: [rows.council], reminders: [] };
    await draw();
    await press(/^Interfraternity Council/);
    expect(data.council.open).toHaveBeenCalledWith(rows.council);
    expect(opened()).toEqual([]);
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

  it("asks for no tasks in a council, which has none", async () => {
    data.servesChapter = false;
    await draw();
    expect(data.asked).toHaveBeenCalledWith({
      tasks: false,
      events: false,
    });
  });
});

describe("the Chapter tab", () => {
  it("lays the first two notes on top, and opens the rest", async () => {
    data.list = { rows: [rows.task, rows.poll, rows.signup], reminders: [] };
    await draw(<ChapterTab />);
    expect(said()).toContain(rows.task.title);
    expect(said()).toContain(rows.poll.title);
    expect(said()).not.toContain(rows.signup.title);
    await press(CHAPTER_TAB_WORDS.seeAll(3));
    expect(opened()).toEqual([SHELL_PATHS.needsYou]);
  });

  it("offers no page of the rest with none left over, and says what is only set", async () => {
    data.list = { rows: [rows.task], reminders: [] };
    await draw(<ChapterTab />);
    expect(said()).not.toContain("See all");
    data.list = { rows: [], reminders: [rows.reminder] };
    await draw(<ChapterTab />);
    await press(CHANNELS_HOME_WORDS.remindersSet(1));
    expect(opened()).toEqual([SHELL_PATHS.needsYou]);
  });

  it("puts First steps before the rest, and opens it (#6563)", async () => {
    data.setup = { title: "First steps", list: { progress: "1 of 4 done" } };
    data.list = { rows: [rows.task, rows.poll], reminders: [] };
    await draw(<ChapterTab />);
    expect(said()).toContain("1 of 4 done");
    expect(said()).not.toContain(rows.poll.title);
    await press(/^First steps/);
    expect(opened()).toEqual([SHELL_PATHS.setup]);
  });

  it("says what each place has in it, and opens it", async () => {
    await draw(<ChapterTab />);
    for (const { line } of Object.values(tiles)) expect(said()).toContain(line);
    await press("directory, 23 members");
    expect(opened()).toEqual(["/directory"]);
  });

  it("invites from the bar for someone who can, and adds photos for anyone else", async () => {
    data.look.permissions = ["members:invite"];
    await draw(<ChapterTab />);
    await press(NEW_ACTION_LABELS.invite);
    expect(opened()).toEqual([DIRECTORY_INVITE_PATH]);
    data.look.permissions = [];
    await draw(<ChapterTab />);
    await press(PHOTOS_COPY.addPhotos);
    expect(opened().at(-1)).toBe(albumPath("a-1", { add: true }));
  });

  it("switches chapters from its name, only for someone in several", async () => {
    await draw(<ChapterTab />);
    expect(find(SHELL_WORDS.switchChapter)).toEqual([]);
    data.memberships = [
      membership("c1", "Northfield"),
      membership("c2", "Eastbrook"),
    ];
    await draw(<ChapterTab />);
    await press(SHELL_WORDS.switchChapter);
    await press(/^Eastbrook/);
    expect(select).toHaveBeenCalledWith("c2");
    // They stay on the tab, which is now the other chapter's.
    expect(opened()).toEqual([]);
  });

  it("has a door to a council they are in", async () => {
    data.memberships = [
      membership("c1", "Northfield"),
      membership("c3", "Interfraternity Council", "council"),
    ];
    await draw(<ChapterTab />);
    await press(/^Interfraternity Council/);
    expect(select).toHaveBeenCalledWith("c3");
  });

  it("goes quiet once drawn", async () => {
    data.list = { rows: [rows.task, rows.poll, rows.signup], reminders: [] };
    await expectSettles(
      <FrappUi>
        <ChapterTab />
      </FrappUi>,
    );
  });
});

const membership = (id: string, name: string, kind = "chapter") => ({
  chapter_id: id,
  chapter: { id, name, university: "State University", kind },
});
