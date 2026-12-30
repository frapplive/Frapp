import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const told = vi.hoisted(() => vi.fn());
const toldAs = vi.hoisted(() => vi.fn());
const clearFailure = vi.hoisted(() => vi.fn());
const online = vi.hoisted(() => ({ is: true }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  tellAs: (track: string) => {
    toldAs(track);
    return told;
  },
  clearFailure,
  toast: () => 0,
}));
vi.mock("@repo/hooks/use-query-online", () => ({
  useQueryOnline: () => online.is,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { useRouter } from "expo-router";
import { CONVERSATION_READ_STATUS_LABEL } from "@repo/chat-core/channel-preview";
import {
  BLOCK_CONFIRM_LABEL,
  blockActionLabel,
} from "@repo/chat-core/block-copy";
import {
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";
import {
  directFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  backLabel,
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  CONTROL_WORDS,
  ERROR_CARD_WORDS,
  OFFLINE_WORD,
  recordMentionToken,
  REQUESTS_ALL,
} from "@repo/validation";
import { apiAround } from "@/test/between-chapters";
import { flatStyle } from "@/test/flat-style";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { stackScreen } from "@/test/stack-screen";
import {
  channelPath,
  otherPersonPath,
  PLACE_PATHS,
  requestPath,
} from "../shell/places";
import { FrappUi } from "../ui/provider";
import { RequestScreen } from "./request-screen";

/** One request, on the real hooks over an API that answers by path. */
const THEIRS = receivedRequestFixture("q1");
const OTHER = receivedRequestFixture("q2", {
  person: {
    user_id: "reid",
    name: "Reid Quintero",
    avatar_url: null,
    title: "Social chair",
  },
});
const MINE = sentRequestFixture("q3", { content: "Is the 16th free?" });
const TASK = recordMentionToken("task", "11111111-2222-4333-8444-555555555555");
const LINK = `see https://example.com/form for ${TASK}`;

type Answer = { data?: unknown; error?: unknown; status?: number };
let list: ReturnType<typeof sharedListFixture>;
let listAnswer: Answer | null;
let answers: Record<string, () => Answer | Promise<Answer>>;
let posted: string[];
let tree: ReactTestRenderer | undefined;
const router = vi.mocked(useRouter)();

const REQUEST = "/v1/shared-conversations/requests/{id}";
const REPORT = "/v1/chat/reports/requests";
const holding = (over: Partial<typeof list>) =>
  sharedListFixture([], { councils: [], finder: "open", ...over });

const settle = (ms = 0) =>
  act(() => new Promise((answered) => setTimeout(answered, ms)));

const OVER_LIST = [
  { name: "messages" },
  { name: "message-request", params: { request: REQUESTS_ALL } },
];
const draw = async (
  id: string,
  below: { name: string; params?: object }[] = [{ name: "messages" }],
) => {
  const Around = await apiAround((path) => {
    if (path === "/v1/channels") return { data: [] };
    if (path === "/v1/shared-conversations") {
      return listAnswer ?? { data: list };
    }
    const answer = answers[path];
    if (!answer) return undefined;
    posted.push(path);
    return answer();
  });
  const { element } = stackScreen(below, <RequestScreen requestId={id} />);
  await act(async () => {
    tree = create(
      <Around>
        <FrappUi>{element}</FrappUi>
      </Around>,
    );
  });
  await settle();
  await settle();
};

const said = () => screenText(tree!).split("\n");
const pressables = () =>
  tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
const pressable = (label: string) =>
  pressables().find((node) =>
    String(node.props.accessibilityLabel).startsWith(label),
  );
const press = async (label: string) => {
  const node = pressable(label);
  if (!node) throw new Error(`No button "${label}"`);
  await act(async () => node.props.onPress({ nativeEvent: {} }));
  await settle();
};
const ACCEPT = BETWEEN_WORDS.aboutRequest(BETWEEN_WORDS.accept, "Kai Reyes");
const DECLINE = BETWEEN_WORDS.aboutRequest(BETWEEN_WORDS.decline, "Kai Reyes");
const menu = () =>
  tree!.root
    .findAll((node) => Array.isArray(node.props.entries))
    .slice(0, 1)
    .flatMap(
      (node) => node.props.entries as { label: string; onSelect: () => void }[],
    );
/** The message's own row, as a finger and a screen reader meet it. */
const row = (words: string) =>
  pressables().find((node) =>
    String(node.props.accessibilityLabel).includes(words),
  )!;

beforeEach(() => {
  vi.clearAllMocks();
  online.is = true;
  listAnswer = null;
  posted = [];
  list = holding({ requests: { received: [THEIRS], sent: [MINE] } });
  answers = { [`${REQUEST}/open`]: () => ({ data: {} }) };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a request someone sent", () => {
  it("is their first message, under who they are, with Decline and Accept", async () => {
    await draw("q1");
    expect(said()).toEqual(
      expect.arrayContaining([
        "Kai Reyes",
        BETWEEN_WORDS.personLine("Treasurer", "Delta Nu Rho"),
        "Can we split the bus?",
        "Treasurer",
        BETWEEN_WORDS.decline,
        BETWEEN_WORDS.accept,
      ]),
    );
    expect(pressable(DECLINE)).toBeDefined();
    expect(pressable(ACCEPT)).toBeDefined();
    expect(pressNames(tree!.root)).toEqual(
      expect.arrayContaining([
        "Decline request",
        "Accept request",
        "request-pane: person",
      ]),
    );
    // Looked at, which is said to nobody else.
    expect(posted).toEqual([`${REQUEST}/open`]);
  });

  it("has no message box, and nothing to do to the message", async () => {
    await draw("q1");
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toEqual([]);
    const { onLongPress, accessibilityActions = [] } = row(
      "Can we split the bus?",
    ).props as {
      onLongPress?: unknown;
      accessibilityActions?: { name: string }[];
    };
    expect(onLongPress).toBeUndefined();
    expect(accessibilityActions.map(({ name }) => name)).toEqual([
      "open-profile",
    ]);
  });

  it("draws a link in it as words, which nothing opens", async () => {
    list = holding({
      requests: {
        received: [receivedRequestFixture("q1", { content: LINK })],
        sent: [],
      },
    });
    await draw("q1");
    expect(screenText(tree!)).toContain("https://example.com/form");
    // Nor is a record's address a pill, which would be this chapter's to read.
    expect(screenText(tree!)).toContain("a task");
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "link"),
    ).toEqual([]);
    const { accessibilityActions = [] } = row("example.com").props as {
      accessibilityActions?: { name: string }[];
    };
    expect(
      accessibilityActions.filter(({ name }) => name.startsWith("openLink")),
    ).toEqual([]);
  });

  it("opens their card from the line under the name, as this request's", async () => {
    await draw("q1");
    await press(BETWEEN_WORDS.personLine("Treasurer", "Delta Nu Rho"));
    expect(router.push).toHaveBeenCalledWith(
      otherPersonPath("kai", "delta", { openInRequest: "q1" }),
    );
  });

  it("stands where its conversation's first message will, under a header as tall", async () => {
    await draw("q1");
    const header = tree!.root.findByProps({ testID: "conversation-header" });
    await act(async () =>
      header.props.onLayout({ nativeEvent: { layout: { height: 111 } } }),
    );
    const { contentContainerStyle } = tree!.root.findByProps({
      testID: "request",
    }).props;
    // Under the header: its gap (8), then a conversation's own two ends (16).
    expect(flatStyle(contentContainerStyle).paddingTop).toBe(111 + 8 + 16);
    act(() => tree!.unmount());
    // The next one starts there, before its header is measured.
    await draw("q1");
    expect(
      flatStyle(
        tree!.root.findByProps({ testID: "request" }).props
          .contentContainerStyle,
      ).paddingTop,
    ).toBe(111 + 8 + 16);
  });

  it("names its way back by the list it was opened from", async () => {
    await draw("q1", OVER_LIST);
    expect(pressable(backLabel(BETWEEN_WORDS.requests))).toBeDefined();
    act(() => tree!.unmount());
    await draw("q1");
    expect(pressable(backLabel("Messages"))).toBeDefined();
  });

  it("can only be declined while the member is stopped, and neither offline", async () => {
    list = { ...list, stopped: { until: null } as never };
    await draw("q1");
    expect(pressable(ACCEPT)!.props.accessibilityHint).toBe(
      BETWEEN_WORDS.stoppedShort,
    );
    expect(pressable(DECLINE)!.props.accessibilityHint).toBeUndefined();
    act(() => tree!.unmount());
    online.is = false;
    await draw("q1");
    for (const label of [ACCEPT, DECLINE]) {
      expect(pressable(label)!.props.accessibilityHint).toBe(OFFLINE_WORD);
    }
  });
});

describe("accepting", () => {
  const conversation = directFixture("made", { request_id: "q1" });
  beforeEach(() => {
    answers[`${REQUEST}/accept`] = () => {
      list = holding({
        direct: [conversation],
        requests: {
          received: list.requests.received.filter(({ id }) => id !== "q1"),
          sent: [],
        },
      });
      return { data: conversation };
    };
  });

  it("puts the conversation in the request's place, with no slide", async () => {
    list.requests.received = [THEIRS, OTHER];
    await draw("q1", OVER_LIST);
    await press(ACCEPT);
    await settle(20);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(
      channelPath("made", undefined, { still: true }),
    );
    // Others wait on the list under it.
    expect(router.back).not.toHaveBeenCalled();
    // What was drawn stays until then.
    expect(said()).toContain("Can we split the bus?");
  });

  it("takes away the list under it once nothing waits there", async () => {
    await draw("q1", OVER_LIST);
    await press(ACCEPT);
    await settle(20);
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith(
      channelPath("made", undefined, { still: true }),
    );
    const [popped, placed] = [router.back, router.replace].map(
      (step) => vi.mocked(step).mock.invocationCallOrder[0]!,
    );
    expect(popped).toBeLessThan(placed!);
  });

  it("goes to the conversation when it was accepted on another device", async () => {
    list = holding({ direct: [conversation] });
    await draw("q1");
    expect(router.replace).toHaveBeenCalledWith(
      channelPath("made", undefined, { still: true }),
    );
    expect(told).not.toHaveBeenCalled();
  });

  it("dims both while it is out, and gives them back when it fails", async () => {
    let answer: (said: Answer) => void = () => undefined;
    answers[`${REQUEST}/accept`] = () =>
      new Promise<Answer>((done) => {
        answer = done;
      });
    await draw("q1");
    await press(ACCEPT);
    for (const label of [ACCEPT, DECLINE]) {
      expect(pressable(label)!.props.accessibilityState.busy).toBe(true);
    }
    await act(async () => answer({ error: { message: "down" } }));
    await settle();
    expect(told).toHaveBeenCalledWith(
      expect.stringContaining(BETWEEN_WORDS.acceptFailed),
      "failed",
      expect.any(Function),
    );
    expect(pressable(ACCEPT)!.props.accessibilityState.busy).toBe(false);
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("declining", () => {
  const dropped = (path: string) => {
    answers[path] = () => {
      list = holding({
        requests: {
          received: list.requests.received.filter(({ id }) => id !== "q1"),
          sent: [],
        },
      });
      return { data: { already_reported: false } };
    };
  };
  beforeEach(() => dropped(`${REQUEST}/decline`));

  it("asks first, says they won't be told, and offers Block and Report", async () => {
    await draw("q1");
    await press(DECLINE);
    expect(said()).toEqual(
      expect.arrayContaining([
        BETWEEN_WORDS.declineRequest("Kai Reyes"),
        BETWEEN_WORDS.declineLine("Kai Reyes"),
        BETWEEN_WORDS.blockSender("Kai Reyes"),
        BETWEEN_WORDS.report,
      ]),
    );
    await press(CONTROL_WORDS.cancel);
    expect(said()).not.toContain(BETWEEN_WORDS.declineRequest("Kai Reyes"));
    expect(posted).toEqual([`${REQUEST}/open`]);
  });

  const confirm = async () => {
    await press(DECLINE);
    const button = pressables().find(
      (node) => node.props.accessibilityLabel === BETWEEN_WORDS.decline,
    );
    await act(async () => button!.props.onPress());
    await settle(20);
  };

  it("goes back to the others that wait", async () => {
    list.requests.received = [THEIRS, OTHER];
    await draw("q1", OVER_LIST);
    await confirm();
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.dismissTo).not.toHaveBeenCalled();
    act(() => tree!.unmount());
    vi.clearAllMocks();
    // Opened from a notice, there is no list under it.
    list.requests.received = [THEIRS, OTHER];
    await draw("q1", [{ name: "(tabs)" }]);
    await confirm();
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(requestPath(REQUESTS_ALL));
    expect(told).not.toHaveBeenCalled();
  });

  it("goes to Messages when none is left", async () => {
    await draw("q1", OVER_LIST);
    await confirm();
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.dismissTo).toHaveBeenCalledWith(PLACE_PATHS.messages);
  });

  it("stays, and says so, when it doesn't go through", async () => {
    answers[`${REQUEST}/decline`] = () => ({ error: { message: "down" } });
    await draw("q1");
    await confirm();
    expect(told).toHaveBeenCalledWith(
      expect.stringContaining(BETWEEN_WORDS.declineFailed),
      "failed",
      expect.any(Function),
    );
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(said()).toContain(BETWEEN_WORDS.declineRequest("Kai Reyes"));

    // What it said is taken down as the answer is pressed again.
    clearFailure.mockClear();
    answers[`${REQUEST}/decline`] = () => new Promise(() => undefined);
    await confirm();
    expect(clearFailure).toHaveBeenCalledOnce();
    expect(toldAs).toHaveBeenCalledWith(clearFailure.mock.lastCall![0]);
  });

  it("blocks them instead, which answers it", async () => {
    await draw("q1");
    await press(DECLINE);
    await press(BETWEEN_WORDS.blockSender("Kai Reyes"));
    expect(said()).not.toContain(BETWEEN_WORDS.declineRequest("Kai Reyes"));
    await press(BLOCK_CONFIRM_LABEL);
    await settle(20);
    expect(posted).toContain(`${REQUEST}/decline`);
    expect(router.dismissTo).toHaveBeenCalledWith(PLACE_PATHS.messages);
  });

  it("reports it from its own menu, and stays when that is let go", async () => {
    dropped(REPORT);
    await draw("q1");
    expect(menu().map(({ label }) => label)).toEqual([
      BETWEEN_WORDS.report,
      blockActionLabel("Kai Reyes"),
    ]);
    await act(async () => menu()[0]!.onSelect());
    expect(said()).toContain(BETWEEN_WORDS.reportRequestLine);
    await press(CONTROL_WORDS.cancel);
    expect(router.dismissTo).not.toHaveBeenCalled();
    await act(async () => menu()[0]!.onSelect());
    await press(REPORT_REASON_OPTIONS[0]!.label);
    await press(REPORT_SEND_LABEL);
    await settle(20);
    expect(posted).toContain(REPORT);
    expect(router.dismissTo).toHaveBeenCalledWith(PLACE_PATHS.messages);
  });
});

describe("a request the member sent", () => {
  it("is what they wrote, sent, with why they can't write more", async () => {
    await draw("q3");
    expect(said()).toEqual(
      expect.arrayContaining([
        "Kai Reyes",
        BETWEEN_WORDS.personLine("Treasurer", "Delta Nu Rho"),
        "Is the 16th free?",
        CONVERSATION_READ_STATUS_LABEL.sent,
        BETWEEN_WORDS.requestSent("Kai Reyes"),
      ]),
    );
    expect(pressable(ACCEPT)).toBeUndefined();
    expect(pressable(DECLINE)).toBeUndefined();
    // Nothing to report: they wrote none of it.
    expect(menu()).toEqual([]);
    // Nobody hears it was looked at.
    expect(posted).toEqual([]);
  });

  it("draws nothing the server might say of how it stands", async () => {
    await draw("q3");
    const waiting = screenText(tree!);
    act(() => tree!.unmount());
    list.requests.sent = [
      { ...MINE, opened: undefined, answered: "declined" } as never,
    ];
    await draw("q3");
    expect(screenText(tree!)).toBe(waiting);
  });
});

describe("a request that isn't there", () => {
  it("is said to be gone, with nothing to answer", async () => {
    await draw("nowhere");
    await settle(20);
    expect(said()).toContain(BETWEEN_WORDS.requestGone);
    expect(tree!.root.findAllByProps({ testID: "drop" })).toEqual([]);
  });

  it("holds the header, the words and the foot while it loads", async () => {
    listAnswer = new Promise(() => undefined) as never;
    await draw("q1");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === CHANNEL_VIEW_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAllByProps({ testID: "drop" }).length,
    ).toBeGreaterThan(0);
    expect(pressable(ACCEPT)).toBeUndefined();
  });

  it("says when it didn't load, and tries again", async () => {
    listAnswer = { error: { statusCode: 500 } };
    await draw("q1");
    expect(said()).toContain(BETWEEN_WORDS.requestFailed);
    listAnswer = null;
    await press(ERROR_CARD_WORDS.retry);
    await settle();
    expect(said()).toContain("Can we split the bus?");
  });
});
