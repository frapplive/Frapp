import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const told = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  tellAs: () => told,
}));

import { useRouter } from "expo-router";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import { useChannels } from "@repo/hooks";
import {
  outsidePersonFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { BETWEEN_WORDS, ERROR_CARD_WORDS } from "@repo/validation";
import { apiAround } from "@/test/between-chapters";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { otherChapterPath, requestPath, SHELL_PATHS } from "../shell/places";
import { FrappUi } from "../ui/provider";
import { OtherChapterScreen } from "./other-chapter-screen";
import { OtherChaptersScreen } from "./other-chapters-screen";

/**
 * The other chapters and one of them, on the real hooks over an API that
 * answers by path.
 */
const KAI = outsidePersonFixture();
const DELTA = KAI.chapter;
const SCHOOL = { id: "school", name: "Westfield University" };
const ALPHA = {
  id: "alpha",
  name: "Alpha Theta Rho",
  mark_text: "ΑΘΡ",
  color: "#D9776F",
  kind: "chapter",
};
const inSchool = (chapter: object) => ({ ...chapter, school: SCHOOL });

const DOWN = { error: { message: "down" } };
let answers: Record<string, unknown>;
let kind: "chapter" | "council";
let finder: "none" | "unchecked" | "open";
let list: { received: object[]; sent: object[] };

let tree: ReactTestRenderer | undefined;
const { push, dismissTo, replace } = vi.mocked(useRouter)();

/** New message under it reads the channels, which the requests follow. */
const Shell = () => {
  useChannels();
  return null;
};

const settle = (ms = 0) =>
  act(() => new Promise((answered) => setTimeout(answered, ms)));
const draw = async (screen: React.ReactElement) => {
  const Around = await apiAround((path) => {
    if (path === "/v1/chapters/current") return { data: { id: "mine", kind } };
    if (path === "/v1/shared-conversations") {
      return {
        data: {
          ...sharedListFixture([], { finder, councils: [] }),
          requests: list,
        },
      };
    }
    return answers[path] as { data: unknown } | undefined;
  });
  await act(async () => {
    tree = create(
      <Around>
        <FrappUi>
          <Shell />
          {screen}
        </FrappUi>
      </Around>,
    );
  });
  await settle();
  await settle();
};
const said = () => screenText(tree!).split("\n");
const press = async (label: string) => {
  const node = tree!.root.find(
    (each) =>
      (each.type as unknown) === "Pressable" &&
      String(each.props.accessibilityLabel).startsWith(label),
  );
  await act(async () => node.props.onPress());
};

/** The bar's search is drawn by the shell, over every screen. */
const search = () => {
  const screens = tree!.root.findAll((node) => node.props.bar !== undefined);
  return screens[0]!.props.bar.search as {
    placeholder: string;
    onChange: (value: string) => void;
  } | null;
};
const type = async (words: string) => {
  await act(async () => search()!.onChange(words));
  // As long as the name typed takes to settle.
  await settle(250);
  await settle();
};

beforeEach(() => {
  vi.clearAllMocks();
  kind = "chapter";
  finder = "open";
  list = { received: [], sent: [] };
  answers = {
    "/v1/other-chapters": {
      data: { state: "open", chapters: [inSchool(ALPHA), inSchool(DELTA)] },
    },
    "/v1/other-chapters/people": { data: { people: [KAI] } },
    "/v1/other-chapters/{chapterId}": {
      data: {
        chapter: DELTA,
        school: SCHOOL,
        exec: [KAI],
        officers: [
          outsidePersonFixture({
            user_id: "reid",
            name: "Reid Quintero",
            title: "Social chair",
          }),
        ],
        members: [
          outsidePersonFixture({
            user_id: "ana",
            name: "Ana Flores",
            title: null,
            reach: "request",
          }),
        ],
      },
    },
  };
  keepNewMessageDraft("me", "chapter-1", { to: [], text: "Mixer on Friday?" });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the other chapters", () => {
  it("lists them, and opens one", async () => {
    await draw(<OtherChaptersScreen />);
    expect(said()).toEqual(
      expect.arrayContaining([
        BETWEEN_WORDS.otherChapters,
        "ΑΘΡ",
        "Alpha Theta Rho",
        "Delta Nu Rho",
      ]),
    );
    // A press is never recorded under a chapter's name.
    expect(pressNames(tree!.root).join()).not.toContain("Alpha Theta Rho");
    await press("Delta Nu Rho");
    expect(push).toHaveBeenCalledWith(otherChapterPath("delta"));
  });

  it("is called Chapters by a council", async () => {
    kind = "council";
    await draw(<OtherChaptersScreen />);
    expect(said()[0]).toBe(BETWEEN_WORDS.chapters);
  });

  it("finds chapters and people by name, and puts a person in To", async () => {
    await draw(<OtherChaptersScreen />);
    expect(search()!.placeholder).toBe(BETWEEN_WORDS.search);
    await type("delta");
    const lines = said();
    expect(lines).not.toContain("Alpha Theta Rho");
    expect(lines.indexOf("Delta Nu Rho")).toBeLessThan(
      lines.indexOf(BETWEEN_WORDS.people),
    );
    expect(lines).toContain("President, Delta Nu Rho");
    await press("Kai Reyes");
    expect(readNewMessageDraft("me", "chapter-1")).toEqual({
      to: [KAI],
      text: "Mixer on Friday?",
    });
    expect(dismissTo).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
  });

  it("keeps the chapters a name finds when the people can't be searched", async () => {
    answers["/v1/other-chapters/people"] = DOWN;
    await draw(<OtherChaptersScreen />);
    await type("delta");
    expect(said()).toEqual(
      expect.arrayContaining(["Delta Nu Rho", BETWEEN_WORDS.peopleFailed]),
    );
  });

  it("says Frapp hasn't checked the chapter, with nothing to search", async () => {
    finder = "unchecked";
    answers["/v1/other-chapters"] = {
      data: { state: "unchecked", chapters: [] },
    };
    await draw(<OtherChaptersScreen />);
    expect(said()).toContain(BETWEEN_WORDS.unchecked);
    expect(search()).toBeNull();
  });

  it("says when there are none, and when they didn't load", async () => {
    answers["/v1/other-chapters"] = { data: { state: "open", chapters: [] } };
    await draw(<OtherChaptersScreen />);
    expect(said()).toContain(BETWEEN_WORDS.noChapters);
    act(() => tree!.unmount());

    answers["/v1/other-chapters"] = DOWN;
    await draw(<OtherChaptersScreen />);
    expect(said()).toContain(BETWEEN_WORDS.chaptersFailed);
    answers["/v1/other-chapters"] = {
      data: { state: "open", chapters: [inSchool(DELTA)] },
    };
    await press(ERROR_CARD_WORDS.retry);
    await settle();
    expect(said()).toContain("Delta Nu Rho");
  });
});

describe("another chapter", () => {
  it("shows its people under its name and school, and puts one in To", async () => {
    await draw(<OtherChapterScreen chapterId="delta" />);
    const lines = said();
    expect(lines).toEqual(
      expect.arrayContaining([
        "Westfield University",
        "Delta Nu Rho",
        BETWEEN_WORDS.execBoard,
        "Kai Reyes",
        "President",
        BETWEEN_WORDS.officers,
        "Reid Quintero",
        "Social chair",
      ]),
    );
    // Whoever does no job is last, by their name alone.
    expect(lines.slice(lines.indexOf(BETWEEN_WORDS.members), -1)).toEqual([
      BETWEEN_WORDS.members,
      "Ana Flores",
    ]);
    // Its letters are on its own card, and not again on every face.
    expect(lines.filter((line) => line === "ΔΝΡ")).toHaveLength(1);
    await press("Reid Quintero");
    expect(readNewMessageDraft("me", "chapter-1").to).toMatchObject([
      { user_id: "reid" },
    ]);
    expect(dismissTo).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
  });

  it("writes to the whole exec board, with what was being written to someone else behind it", async () => {
    const page = answers["/v1/other-chapters/{chapterId}"] as { data: object };
    const ANDRE = outsidePersonFixture({
      user_id: "andre",
      name: "Andre Hargrove",
    });
    page.data = { ...page.data, exec: [KAI, ANDRE] };
    const words = { to: ["maya"], text: "Dues are in" };
    keepNewMessageDraft("me", "chapter-1", words);
    await draw(<OtherChapterScreen chapterId="delta" />);
    const all = said().indexOf(BETWEEN_WORDS.messageAll);
    expect(said()[all - 1]).toBe(BETWEEN_WORDS.execBoard);
    expect(pressNames(tree!.root)).toContain(BETWEEN_WORDS.messageAll);
    await press(BETWEEN_WORDS.messageAll);
    expect(readNewMessageDraft("me", "chapter-1")).toEqual({
      to: [KAI, ANDRE],
      text: "",
      fromAll: true,
      aside: words,
    });
    expect(dismissTo).toHaveBeenCalledExactlyOnceWith(SHELL_PATHS.newMessage);
  });

  it.each([
    ["one of them", [{}]],
    ["one who can't be in a group", [{}, { can_group: false }]],
    ["the member among them", [{}, { user_id: "me" }]],
    ["more than a group holds", Array.from({ length: 20 }, () => ({}))],
  ])("has no Message all with %s", async (_, exec) => {
    const page = answers["/v1/other-chapters/{chapterId}"] as { data: object };
    page.data = {
      ...page.data,
      exec: exec.map((over, at) =>
        outsidePersonFixture({ user_id: `exec-${at}`, ...over }),
      ),
    };
    await draw(<OtherChapterScreen chapterId="delta" />);
    expect(said()).toContain(BETWEEN_WORDS.execBoard);
    expect(said()).not.toContain(BETWEEN_WORDS.messageAll);
  });

  it("opens the request there is with someone, in New message's place", async () => {
    const draft = readNewMessageDraft("me", "chapter-1");
    list.sent = [sentRequestFixture("q1")];
    await draw(<OtherChapterScreen chapterId="delta" />);
    await press("Kai Reyes");
    // Back from it is where New message was opened from, not this chapter.
    expect(dismissTo).toHaveBeenCalledWith(SHELL_PATHS.newMessage);
    expect(replace).toHaveBeenCalledWith(requestPath("q1"));
    act(() => tree!.unmount());
    list = { received: [receivedRequestFixture("q2")], sent: [] };
    await draw(<OtherChapterScreen chapterId="delta" />);
    await press("Kai Reyes");
    expect(replace).toHaveBeenLastCalledWith(requestPath("q2"));
    expect(readNewMessageDraft("me", "chapter-1")).toBe(draft);
  });

  it("says someone was asked already when there is no request to open", async () => {
    const page = answers["/v1/other-chapters/{chapterId}"] as { data: object };
    page.data = {
      ...page.data,
      exec: [outsidePersonFixture({ reach: "sent" })],
    };
    await draw(<OtherChapterScreen chapterId="delta" />);
    await press("Kai Reyes");
    expect(told).toHaveBeenCalledWith(BETWEEN_WORDS.alreadyAsked);
    expect(dismissTo).not.toHaveBeenCalled();
    expect(readNewMessageDraft("me", "chapter-1").to).toEqual([]);
  });

  it("says nobody is there once it can't be reached, and what failed when it might be", async () => {
    answers["/v1/other-chapters/{chapterId}"] = {
      error: { statusCode: 404 },
      status: 404,
    };
    await draw(<OtherChapterScreen chapterId="delta" />);
    expect(said()).toContain(BETWEEN_WORDS.noPeople);
    act(() => tree!.unmount());
    answers["/v1/other-chapters/{chapterId}"] = DOWN;
    await draw(<OtherChapterScreen chapterId="delta" />);
    expect(said()).toContain(BETWEEN_WORDS.chapterFailed);
  });
});
