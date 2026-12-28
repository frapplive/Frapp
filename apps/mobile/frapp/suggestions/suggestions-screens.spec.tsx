import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

/**
 * Suggestions for Frapp on the phone (#8869): the list, New suggestion's
 * sheet and one suggestion's own screen, over a board in memory
 * (`@repo/hooks/suggestion-fixtures`), so a press is followed to what was
 * sent and back to what shows. The model's own rules are in
 * `packages/hooks`' specs; web's page is `suggestions-page.spec.tsx`.
 */
const state = vi.hoisted(() => ({ copy: vi.fn() }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// Frapp's mark, a picture Metro loads and Vite would try to parse.
vi.mock("@/frapp/chat/system-avatar", () => ({ systemAvatar: () => 1 }));
vi.mock("@repo/ui/phone/copy", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  copyText: state.copy,
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  fakeSuggestionServer,
  suggestionCommentFixture,
  suggestionFixture,
  suggestionPersonFixture,
  SUGGESTION_VIEWER,
} from "@repo/hooks/suggestion-fixtures";
import {
  SUGGESTION_TITLE_MAX,
  SUGGESTION_WORDS as WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import { SuggestionScreen } from "@/frapp/suggestions/suggestion-screen";
import { SuggestionsScreen } from "@/frapp/suggestions/suggestions-screen";
import { MoreMenu } from "@repo/ui/phone/menu";
import { FrappUi } from "@/frapp/ui/provider";
import { dismissToast, Toaster } from "@repo/ui/phone/toast";
import { TopPlace } from "@repo/ui/phone/top-name";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";

type Server = ReturnType<typeof fakeSuggestionServer>;
const router = vi.mocked(useRouter)();

// The board's answers land while `act` waits, which React asks to be told of.
beforeAll(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

let tree: ReactTestRenderer | undefined;
const provided = (server: Server, screen: React.ReactElement) => (
  <FrappClientProvider
    client={server.client as never}
    chapterId="chapter-1"
    userId="me"
  >
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <FrappUi>
        {screen}
        <Toaster />
      </FrappUi>
    </QueryClientProvider>
  </FrappClientProvider>
);
const draw = async (server: Server, screen: React.ReactElement) => {
  await act(async () => {
    tree = create(provided(server, screen));
  });
  await settle();
  return server;
};
/** The reads and writes under way land, and what they change is drawn. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
/** Long enough for a search or a title to be looked up. */
const typed = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });

const { find, press: pressNow, longPress } = pressByLabel(() => tree!);
const press = async (label: string | RegExp) => {
  await pressNow(label);
  await settle();
};
const text = () => screenText(tree!);
const field = (label: string) => find(label, "onChangeText")[0]!;
const type = async (label: string, words: string) => {
  await act(async () => field(label).props.onChangeText(words));
};

const devin = suggestionPersonFixture("devin", "Devin Okafor");
const board = (
  options: Parameters<typeof fakeSuggestionServer>[0] = {},
): Server =>
  fakeSuggestionServer({
    suggestions: [
      suggestionFixture("1", {
        title: "Dark icons",
        details: "The white one glares at night.",
        upvotes: 12,
        thread: [
          suggestionCommentFixture("c1", { body: "same here" }),
          suggestionCommentFixture("c2", {
            body: "on it",
            from_team: true,
            person: null,
          }),
        ],
      }),
      suggestionFixture("2", {
        title: "Carpool list",
        mine: true,
        author: SUGGESTION_VIEWER,
        state: "building",
      }),
    ],
    ...options,
  });

beforeEach(() => {
  vi.clearAllMocks();
  dropAllKeptDrafts();
});
afterEach(() => {
  act(() => {
    dismissToast();
  });
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the list (#8869)", () => {
  it("shows what every chapter asks for, and names nobody elsewhere", async () => {
    await draw(board(), <SuggestionsScreen />);
    expect(find(/^Dark icons\. Another chapter/)).not.toHaveLength(0);
    expect(find(/^Carpool list\. You.*Building/)).not.toHaveLength(0);
    expect(text()).not.toContain(WORDS.views.unanswered);
    // The whole name is cut on most iPhones.
    expect(text()).not.toContain(WORDS.title);
    expect(text()).toContain(WORDS.titleShort);
  });

  it("upvotes from the row without opening it, and opens it on a tap", async () => {
    const server = await draw(board(), <SuggestionsScreen />);
    await press("Upvote, 12 upvotes");
    expect(server.row("1")?.upvoted).toBe(true);
    expect(find("Your upvote, 13 upvotes")).not.toHaveLength(0);
    expect(router.push).not.toHaveBeenCalled();
    await press(/^Dark icons\./);
    expect(router.push).toHaveBeenCalledWith("/suggestion?id=1");
  });

  it("searches in the bar, and says when nothing is found", async () => {
    await draw(board(), <SuggestionsScreen />);
    await type("Search 2 suggestions", "carpool");
    await typed();
    await settle();
    expect(find(/^Carpool list\./)).not.toHaveLength(0);
    expect(find(/^Dark icons\./)).toHaveLength(0);
    await type("Search 2 suggestions", "zebra");
    await typed();
    await settle();
    expect(text()).toContain('Nothing for "zebra"');
  });

  it("offers the first one to a board with none, and nothing to sort", async () => {
    await draw(board({ suggestions: [] }), <SuggestionsScreen />);
    expect(text()).toContain(EMPTY_PLACES.suggestions.line);
    expect(find(/^Search/, "onChangeText")).toHaveLength(0);
    await press(EMPTY_PLACES.suggestions.add);
    expect(field(WORDS.titleLabel)).toBeDefined();
  });

  it("offers it to Frapp's team too, whose board opens on Unanswered (#9088)", async () => {
    await draw(board({ team: true, suggestions: [] }), <SuggestionsScreen />);
    expect(text()).not.toContain(WORDS.noneUnanswered);
    expect(find(EMPTY_PLACES.suggestions.add)).toHaveLength(1);
  });

  it("says why when it couldn't be read, and reads it again", async () => {
    const server = board();
    server.refuse("GET /v1/suggestions");
    await draw(server, <SuggestionsScreen />);
    expect(text()).toContain(WORDS.loadFailed);
    await press(/try again/i);
    expect(find(/^Dark icons\./)).not.toHaveLength(0);
  });

  it("opens Frapp's team on Unanswered, by name, chapter and reach", async () => {
    await draw(
      board({
        team: true,
        suggestions: [
          suggestionFixture("1", {
            title: "Dark icons",
            upvote_chapters: 5,
            author: { ...devin, chapter_name: "Lakeview" },
          }),
        ],
      }),
      <SuggestionsScreen />,
    );
    expect(text()).toContain(WORDS.views.unanswered);
    expect(text()).toContain("Devin Okafor, Lakeview · 5\u00a0chapters");
  });

  it("goes quiet once drawn (#8114)", () =>
    expectSettles(provided(board(), <SuggestionsScreen />)));
});

describe("New suggestion", () => {
  const open = async (server: Server) => {
    await draw(server, <SuggestionsScreen />);
    await press(WORDS.add);
    return server;
  };

  it("says who will see your name, posts it, and opens it", async () => {
    const server = await open(board());
    expect(text()).toContain("Northfield and Frapp see your name.");
    await type(WORDS.titleLabel, "Split the dues");
    await press(WORDS.post);
    expect(server.writes()).toMatchObject([
      { method: "POST", body: { title: "Split the dues", details: null } },
    ]);
    expect(router.push).toHaveBeenCalledWith("/suggestion?id=made-1");
    expect(find(WORDS.titleLabel, "onChangeText")).toHaveLength(0);
  });

  it("wraps a long one so all of it can be read back, and stops at the most", async () => {
    await open(board());
    expect(field(WORDS.titleLabel).props).toMatchObject({
      multiline: true,
      maxLength: SUGGESTION_TITLE_MAX,
      placeholder: WORDS.titlePlaceholder,
    });
    await type(WORDS.titleLabel, "Split the\ndues");
    expect(field(WORDS.titleLabel).props.value).toBe("Split the dues");
  });

  it("shows the ones already asking for it, to upvote instead", async () => {
    const server = await open(board({ matches: ["1"] }));
    await type(WORDS.titleLabel, "dark icon");
    await typed();
    await settle();
    expect(text()).toContain(WORDS.matches);
    const upvotes = find("Upvote, 12 upvotes");
    await act(async () => upvotes.at(-1)!.props.onPress());
    await settle();
    expect(server.row("1")?.upvoted).toBe(true);
    expect(field(WORDS.titleLabel).props.value).toBe("dark icon");
  });

  it("stays open with what was typed when the post fails", async () => {
    const server = await open(board());
    server.refuse("POST /v1/suggestions");
    await type(WORDS.titleLabel, "Split the dues");
    await press(WORDS.post);
    expect(field(WORDS.titleLabel).props.value).toBe("Split the dues");
    expect(text()).toContain(WORDS.postFailed);
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("one suggestion", () => {
  it("says what it asks for and what every chapter says about it", async () => {
    await draw(board(), <SuggestionScreen id="1" />);
    expect(text()).toContain("The white one glares at night.");
    expect(text()).toContain("same here");
    expect(text()).toContain("Another chapter");
    expect(text()).toContain("Frapp");
  });

  // Its menu stood in the page, under the status mark in the corner.
  it("holds its menu at the top of the page, clear of the status mark", async () => {
    await draw(board(), <SuggestionScreen id="1" />);
    const top = tree!.root.findByType(TopPlace);
    expect(top.props.place).toBe(WORDS.one);
    expect(top.props.entries.length).toBeGreaterThan(0);
    expect(tree!.root.findAllByType(MoreMenu)).toHaveLength(1);
  });

  it("sends a comment, and keeps the words when it fails", async () => {
    const server = await draw(board(), <SuggestionScreen id="1" />);
    server.refuse("POST /v1/suggestions/{id}/comments");
    await type(WORDS.comment, "me too");
    await press(WORDS.send);
    expect(field(WORDS.comment).props.value).toBe("me too");
    expect(text()).toContain(WORDS.commentFailed);
    await press(WORDS.send);
    expect(field(WORDS.comment).props.value).toBe("");
    expect(server.row("1")?.thread.at(-1)?.body).toBe("me too");
  });

  it("holding a comment opens its own menu", async () => {
    await draw(board(), <SuggestionScreen id="1" />);
    await longPress(/same here$/);
    await settle();
    await press(WORDS.menuCopyText);
    expect(state.copy.mock.calls[0]?.[0]).toBe("same here");
  });

  it("deletes yours only once you say so, then goes back", async () => {
    const server = await draw(board(), <SuggestionScreen id="2" />);
    await press(`More for ${WORDS.one}`);
    await press(WORDS.menuDelete);
    expect(text()).toContain(WORDS.deleteTitle);
    expect(server.row("2")).toBeDefined();
    await press(WORDS.menuDelete);
    expect(server.row("2")).toBeUndefined();
    expect(router.back).toHaveBeenCalled();
    expect(text()).toContain(WORDS.deleted);
  });

  it("opens into the form when the list's Edit sent it there", async () => {
    const server = await draw(
      board(),
      <SuggestionScreen id="2" editOnArrival />,
    );
    expect(field(WORDS.titleLabel).props.value).toBe("Carpool list");
    await type(WORDS.titleLabel, "Carpool list for events");
    await press(WORDS.save);
    expect(server.row("2")?.title).toBe("Carpool list for events");
    expect(text()).toContain(WORDS.edited);
  });

  it("never opens someone else's into the form", async () => {
    await draw(board(), <SuggestionScreen id="1" editOnArrival />);
    expect(find(WORDS.titleLabel, "onChangeText")).toHaveLength(0);
  });

  it("reports to Frapp, with the reason picked", async () => {
    const server = await draw(board(), <SuggestionScreen id="1" />);
    await press(`More for ${WORDS.one}`);
    await press(WORDS.menuReport);
    await press("Spam");
    await press("Send report");
    expect(server.writes()).toMatchObject([
      { path: "/v1/suggestions/{id}/reports", body: { reason: "spam" } },
    ]);
    expect(text()).toContain(WORDS.reportSent);
  });

  it("says one that isn't there is gone, with nothing to write in", async () => {
    await draw(board(), <SuggestionScreen id="nope" />);
    expect(text()).toContain(WORDS.gone);
    expect(find(WORDS.comment, "onChangeText")).toHaveLength(0);
  });

  it("goes quiet once drawn (#8114)", () =>
    expectSettles(provided(board(), <SuggestionScreen id="1" />)));
});

describe("Frapp's team on one suggestion", () => {
  const chapters = [8, 3, 2, 1, 1].map((upvotes, at) => ({
    name: `Chapter ${at + 1}`,
    upvotes,
  }));
  const team = () =>
    board({
      team: true,
      suggestions: [
        suggestionFixture("1", {
          title: "Dark icons",
          upvotes: 15,
          upvote_chapters: 5,
          chapters,
        }),
        suggestionFixture("2", {
          title: "Night mode",
          upvote_chapters: 1,
          chapters: chapters.slice(0, 1),
        }),
      ],
    });

  it("sees chapters, not an upvote of its own: four, then the rest", async () => {
    await draw(team(), <SuggestionScreen id="1" />);
    expect(find("Upvote, 15 upvotes")).toHaveLength(0);
    expect(text()).toContain("Chapter 4");
    expect(text()).not.toContain("Chapter 5");
    await press("1 more chapter");
    expect(text()).toContain("Chapter 5");
  });

  it("answers as Frapp, and marks what it is building", async () => {
    const server = await draw(team(), <SuggestionScreen id="1" />);
    await type(WORDS.answer, "Soon");
    await press(WORDS.send);
    expect(server.row("1")?.answered).toBe(true);
    await press(`More for ${WORDS.one}`);
    await press(WORDS.menuBuilding);
    expect(server.row("1")?.state).toBe("building");
    expect(text()).toContain(WORDS.states.building);
  });

  it("merges into the one it picks, and moves there", async () => {
    const server = await draw(team(), <SuggestionScreen id="2" />);
    await press(`More for ${WORDS.one}`);
    await press(WORDS.menuMerge);
    await press(/^Dark icons/);
    expect(text()).toContain('move to "Dark icons"');
    await press(WORDS.merge);
    expect(server.row("2")).toBeUndefined();
    expect(router.setParams).toHaveBeenCalledWith({ id: "1" });
  });
});
