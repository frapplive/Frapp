import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import {
  BLOCK_CONFIRM_LABEL,
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import {
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";
import { DIRECTORY_WORDS, useChannels } from "@repo/hooks";
import type { OutsidePersonCard } from "@repo/hooks/other-chapters";
import {
  directFixture,
  outsidePersonFixture,
  receivedRequestFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  REQUESTS_ALL,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { apiAround } from "@/test/between-chapters";
import { screenText } from "@/test/screen-text";
import { stackScreen } from "@/test/stack-screen";
import {
  channelPath,
  PLACE_PATHS,
  requestPath,
  SHELL_PATHS,
} from "../shell/places";
import { FrappUi } from "../ui/provider";
import { OutsidePersonScreen } from "./outside-person-screen";

/** Someone at another chapter, on the real hooks over an API that answers. */
const KAI = outsidePersonFixture();
const card = (over: Partial<OutsidePersonCard> = {}): OutsidePersonCard => ({
  ...KAI,
  class_year: 2027,
  bio: "Ask me about the mixer.",
  channel_id: null,
  blocked: false,
  ...over,
});

/** What the member has between chapters. */
let list: object;
let around: { data: unknown } | undefined;
let answer: { data?: unknown; error?: unknown; status?: number };
let tree: ReactTestRenderer | undefined;
const router = vi.mocked(useRouter)();
const { push } = router;

/** The shell reads the channels, and the conversations between chapters follow. */
const Shell = () => {
  useChannels();
  return null;
};

const settle = () => act(() => new Promise((answered) => setTimeout(answered)));
const OVER_REQUEST = [
  { name: "messages" },
  { name: "message-request", params: { request: "q-1" } },
];
const draw = async (
  openIn: string | null = null,
  openInRequest: string | null = null,
  below: { name: string; params?: object }[] = OVER_REQUEST,
) => {
  const { element } = stackScreen(
    below,
    <OutsidePersonScreen
      userId="kai"
      chapterId="delta"
      openIn={openIn}
      openInRequest={openInRequest}
    />,
  );
  const Around = await apiAround((path) =>
    path === "/v1/other-chapters/{chapterId}/people/{userId}"
      ? answer
      : path === "/v1/shared-conversations/{id}/people"
        ? around
        : path === "/v1/shared-conversations"
          ? { data: { councils: [], direct: [], ...list } }
          : path === "/v1/channels"
            ? { data: [] }
            : undefined,
  );
  await act(async () => {
    tree = create(
      <Around>
        <FrappUi>
          <Shell />
          {element}
        </FrappUi>
      </Around>,
    );
  });
  await settle();
  await settle();
};
const said = () => screenText(tree!).split("\n");
/** The bar's button is drawn by the shell, over every screen. */
const message = () =>
  tree!.root.findAll((node) => node.props.bar !== undefined)[0]!.props.bar
    .main as { label: string; onPress: () => void } | null;
/** What its "..." holds, or its one row's own button. */
const offered = () =>
  tree!.root
    .findAll((node) => Array.isArray(node.props.entries))
    .slice(0, 1)
    .flatMap((node) =>
      (node.props.entries as { label: string }[]).map(({ label }) => label),
    );

beforeEach(() => {
  vi.clearAllMocks();
  answer = { data: card() };
  around = undefined;
  list = {};
  keepNewMessageDraft("me", "chapter-1", { to: ["u1"], text: "Hi" });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("someone at another chapter", () => {
  it("says who they are, and their chapter and office", async () => {
    await draw();
    expect(said()).toEqual(
      expect.arrayContaining([
        "Kai Reyes",
        "Class of 2027",
        "Ask me about the mixer.",
        "ΔΝΡ",
        "Delta Nu Rho",
        "President",
      ]),
    );
    expect(said()).not.toContain("Online");
  });

  it("starts a message to them alone, with nothing to report or block yet", async () => {
    await draw();
    expect(offered()).toEqual([]);
    expect(message()!.label).toBe(DIRECTORY_WORDS.message);
    await act(async () => message()!.onPress());
    expect(readNewMessageDraft("me", "chapter-1")).toEqual({
      to: [],
      text: "",
      outside: KAI,
      // Not theirs to read: it waits for whoever it was for.
      aside: { to: ["u1"], text: "Hi" },
    });
    expect(push).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
  });

  it("opens the conversation there is, and offers Report and Block", async () => {
    list = { direct: [directFixture("sdm")] };
    answer = { data: card({ channel_id: "sdm" }) };
    await draw("ch-council");
    expect(offered()).toEqual([
      BETWEEN_WORDS.report,
      blockActionLabel("Kai Reyes"),
    ]);
    await act(async () => message()!.onPress());
    expect(push).toHaveBeenCalledWith(channelPath("sdm"));
  });

  it("opens the request they sent, which it can report and block over", async () => {
    list = {
      requests: { received: [receivedRequestFixture("q-1")], sent: [] },
    };
    await draw();
    expect(offered()).toEqual([
      BETWEEN_WORDS.report,
      blockActionLabel("Kai Reyes"),
    ]);
    await act(async () => message()!.onPress());
    expect(push).toHaveBeenCalledWith(requestPath("q-1"));
    act(() => tree!.unmount());
    // Opened from that request, it is already in front of them.
    await draw(null, "q-1");
    expect(message()).toBeNull();
  });

  describe("opened over their request", () => {
    const OTHER = receivedRequestFixture("q-2", {
      person: { ...receivedRequestFixture("q-2").person, user_id: "reid" },
    });
    const press = async (label: string) => {
      const node = tree!.root.find(
        (each) =>
          (each.type as unknown) === "Pressable" &&
          String(each.props.accessibilityLabel).startsWith(label),
      );
      await act(async () => node.props.onPress({ nativeEvent: {} }));
      await settle();
    };
    const choose = async (label: string) => {
      const [menu] = tree!.root.findAll((node) =>
        Array.isArray(node.props.entries),
      );
      const { onSelect } = (
        menu!.props.entries as { label: string; onSelect: () => void }[]
      ).find((entry) => entry.label === label)!;
      await act(async () => onSelect());
    };
    const block = async () => {
      await choose(blockActionLabel("Kai Reyes"));
      await press(BLOCK_CONFIRM_LABEL);
      await settle();
    };
    const report = async () => {
      await choose(BETWEEN_WORDS.report);
      await press(REPORT_REASON_OPTIONS[0]!.label);
      await press(REPORT_SEND_LABEL);
      await settle();
    };
    const waiting = (...received: object[]) => {
      list = { requests: { received, sent: [] } };
    };

    it.each([
      ["a report", report],
      ["a block", block],
    ])(
      "leaves it with %s, for Messages when no other waits",
      async (_, does) => {
        waiting(receivedRequestFixture("q-1"));
        await draw(null, "q-1");
        await does();
        // The card goes, and Messages is what is left of the rest.
        expect(router.back).toHaveBeenCalledOnce();
        expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(
          PLACE_PATHS.messages,
        );
        expect(router.replace).not.toHaveBeenCalled();
      },
    );

    it("leaves it for the others that wait, on the list under it or a new one", async () => {
      waiting(receivedRequestFixture("q-1"), OTHER);
      await draw(null, "q-1");
      await block();
      expect(router.back).toHaveBeenCalledOnce();
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(
        requestPath(REQUESTS_ALL),
      );
      act(() => tree!.unmount());
      vi.clearAllMocks();
      await draw(null, "q-1", [
        { name: "messages" },
        { name: "message-request", params: { request: REQUESTS_ALL } },
        { name: "message-request", params: { request: "q-1" } },
      ]);
      await block();
      expect(router.back).toHaveBeenCalledTimes(2);
      expect(router.replace).not.toHaveBeenCalled();
      expect(router.dismissTo).not.toHaveBeenCalled();
    });

    it("stays where it was opened from anything else", async () => {
      waiting(receivedRequestFixture("q-1"));
      await draw("ch-council", null, [{ name: "channel" }]);
      await block();
      expect(router.back).not.toHaveBeenCalled();
      expect(router.dismissTo).not.toHaveBeenCalled();
    });
  });

  it("has no Message to someone already asked", async () => {
    answer = { data: card({ reach: "sent" }) };
    await draw();
    expect(message()).toBeNull();
  });

  it("has no Message over their own conversation, nor once they are blocked", async () => {
    list = { direct: [directFixture("sdm")] };
    answer = { data: card({ channel_id: "sdm" }) };
    await draw("sdm");
    expect(message()).toBeNull();
    act(() => tree!.unmount());
    answer = { data: card({ channel_id: "sdm", blocked: true }) };
    await draw();
    expect(message()).toBeNull();
    expect(offered()).toEqual([
      BETWEEN_WORDS.report,
      unblockActionLabel("Kai Reyes"),
    ]);
  });

  it("says what a council's channel does of someone who can't be written to", async () => {
    answer = { error: { statusCode: 404 }, status: 404 };
    around = {
      data: {
        people: [
          sharedPersonFixture("kai", {
            name: "Kai Reyes",
            chapter_id: KAI.chapter.id,
          }),
        ],
        chapters: [KAI.chapter],
      },
    };
    await draw("ch-council");
    await settle();
    expect(said()).toEqual(
      expect.arrayContaining(["Kai Reyes", "Delta Nu Rho", "President"]),
    );
    expect(message()).toBeNull();
    expect(offered()).toEqual([]);
  });

  it("says they can't be found, or that they didn't load", async () => {
    answer = { error: { statusCode: 404 }, status: 404 };
    await draw();
    expect(said()).toContain(SHARED_NOT_FOUND_REFUSAL);
    expect(message()).toBeNull();
    act(() => tree!.unmount());
    answer = { error: { message: "down" } };
    await draw();
    expect(said()).toContain(BETWEEN_WORDS.personFailed);
  });
});
