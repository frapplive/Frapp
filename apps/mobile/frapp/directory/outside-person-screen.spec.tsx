import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import { DIRECTORY_WORDS, useChannels } from "@repo/hooks";
import type { OutsidePersonCard } from "@repo/hooks/other-chapters";
import {
  directFixture,
  outsidePersonFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { BETWEEN_WORDS, SHARED_NOT_FOUND_REFUSAL } from "@repo/validation";
import { apiAround } from "@/test/between-chapters";
import { screenText } from "@/test/screen-text";
import { channelPath, SHELL_PATHS } from "../shell/places";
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

let around: { data: unknown } | undefined;
let answer: { data?: unknown; error?: unknown; status?: number };
let tree: ReactTestRenderer | undefined;
const { push } = vi.mocked(useRouter)();

/** The shell reads the channels, and the conversations between chapters follow. */
const Shell = () => {
  useChannels();
  return null;
};

const settle = () => act(() => new Promise((answered) => setTimeout(answered)));
const draw = async (openIn: string | null = null) => {
  const Around = await apiAround((path) =>
    path === "/v1/other-chapters/{chapterId}/people/{userId}"
      ? answer
      : path === "/v1/shared-conversations/{id}/people"
        ? around
        : path === "/v1/shared-conversations"
          ? { data: { councils: [], direct: [directFixture("sdm")] } }
          : path === "/v1/channels"
            ? { data: [] }
            : undefined,
  );
  await act(async () => {
    tree = create(
      <Around>
        <FrappUi>
          <Shell />
          <OutsidePersonScreen userId="kai" chapterId="delta" openIn={openIn} />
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
    answer = { data: card({ channel_id: "sdm" }) };
    await draw("ch-council");
    expect(offered()).toEqual([
      BETWEEN_WORDS.report,
      blockActionLabel("Kai Reyes"),
    ]);
    await act(async () => message()!.onPress());
    expect(push).toHaveBeenCalledWith(channelPath("sdm"));
  });

  it("has no Message over their own conversation, nor once they are blocked", async () => {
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
