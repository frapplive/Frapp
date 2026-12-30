import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import {
  receivedRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  ERROR_CARD_WORDS,
  MESSAGES_PAGE_WORDS,
} from "@repo/validation";
import { apiAround } from "@/test/between-chapters";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { stackScreen } from "@/test/stack-screen";
import { requestPath } from "../shell/places";
import { FrappUi } from "../ui/provider";
import { RequestsScreen } from "./requests-screen";

/** The list of requests, on the real hooks over an API that answers by path. */
const KAI = receivedRequestFixture("q1");
const REID = receivedRequestFixture("q2", {
  person: {
    user_id: "reid",
    name: "Reid Quintero",
    avatar_url: null,
    title: "Social chair",
  },
  content: "Mixer on the 16th?",
  opened: true,
});

let answer: { data?: unknown; error?: unknown };
let tree: ReactTestRenderer | undefined;
const { push } = vi.mocked(useRouter)();
const holding = (received: object[]) => ({
  data: {
    ...sharedListFixture([], { councils: [], finder: "open" }),
    requests: { received, sent: [] },
  },
});

const settle = () => act(() => new Promise((answered) => setTimeout(answered)));
const draw = async () => {
  const Around = await apiAround((path) =>
    path === "/v1/shared-conversations" ? answer : undefined,
  );
  const { element } = stackScreen([{ name: "messages" }], <RequestsScreen />);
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
const rows = () =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      /^(Kai|Reid)/.test(String(node.props.accessibilityLabel)),
  );
const bar = () =>
  tree!.root.findAll((node) => node.props.bar !== undefined)[0]!.props.bar as {
    backTo: string;
    search: { onChange: (value: string) => void };
  };

beforeEach(() => {
  vi.clearAllMocks();
  answer = holding([KAI, REID]);
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the requests waiting", () => {
  it("lists who sent each, their letters and their words, new until it is opened", async () => {
    await draw();
    expect(said()).toEqual(
      expect.arrayContaining([
        BETWEEN_WORDS.requests,
        "Kai Reyes",
        "ΔΝΡ",
        "Can we split the bus?",
        "Reid Quintero",
        "Mixer on the 16th?",
      ]),
    );
    const [kai, reid] = rows().map((node) =>
      String(node.props.accessibilityLabel),
    );
    expect(kai).toContain(BETWEEN_WORDS.requestNew);
    expect(reid).not.toContain(BETWEEN_WORDS.requestNew);
    expect(bar().backTo).toBe(MESSAGES_PAGE_WORDS.title);
  });

  it("opens one, by a name that says nobody's, with nothing on a hold", async () => {
    await draw();
    const [kai] = rows();
    expect(kai!.props.onLongPress).toBeUndefined();
    expect(pressNames(tree!.root)).toContain("Request row");
    await act(async () => kai!.props.onPress());
    expect(push).toHaveBeenCalledWith(requestPath("q1"));
  });

  it("finds one by who sent it", async () => {
    await draw();
    await act(async () => bar().search.onChange("reid"));
    expect(rows()).toHaveLength(1);
    await act(async () => bar().search.onChange("zzz"));
    expect(said()).toContain(MESSAGES_PAGE_WORDS.noMatch);
  });

  it("says there are none, and what didn't load", async () => {
    answer = holding([]);
    await draw();
    expect(said()).toContain(BETWEEN_WORDS.noRequests);
    act(() => tree!.unmount());
    answer = { error: { statusCode: 500 } };
    await draw();
    expect(said()).toContain(BETWEEN_WORDS.requestsFailed);
    answer = holding([KAI]);
    const retry = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === ERROR_CARD_WORDS.retry,
    );
    await act(async () => retry.props.onPress());
    await settle();
    expect(said()).toContain("Kai Reyes");
  });

  it("holds the rows' place while they load", async () => {
    answer = new Promise(() => undefined) as never;
    await draw();
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === BETWEEN_WORDS.requestsLoading,
      ).length,
    ).toBeGreaterThan(0);
    expect(said()).not.toContain(BETWEEN_WORDS.noRequests);
  });
});
