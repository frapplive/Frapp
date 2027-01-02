import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  REPORT_FORM_PROMPT,
  REPORT_REASON_BLANK,
} from "@repo/chat-core/report-copy";
import { FrappClientProvider } from "@repo/hooks";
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
import { inShell, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";

/**
 * Suggestions for Frapp on the web (#8869): the page as it is, over a board
 * in memory, so a press is followed all the way to what was sent and back to
 * what shows. The model's own rules are `packages/hooks`' specs.
 */

const state = vi.hoisted(() => ({
  form: "wide" as "wide" | "narrow" | "rail",
  toast: vi.fn(),
  copy: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/ui/web/copy", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  copyText: state.copy,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

const { SuggestionsPage } = await import("./suggestions-page");
const { SuggestionRecord } = await import("./suggestion-record");

/** Where the window opens. */
let at = "/suggestions";

const devin = suggestionPersonFixture("devin", "Devin Okafor");

beforeEach(() => {
  state.form = "wide";
  at = "/suggestions";
  for (const mock of [state.toast, state.copy]) mock.mockReset();
});

function draw(server: ReturnType<typeof fakeSuggestionServer>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  inShell({
    at,
    form: state.form,
    draw: ({ address }) =>
      recordAt(address)?.kind === "suggestions" ? (
        <SuggestionsPage />
      ) : (
        <SuggestionRecord />
      ),
    wrapper: ({ children }) => (
      <FrappClientProvider
        client={server.client as never}
        chapterId="chapter-1"
        userId="me"
      >
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </FrappClientProvider>
    ),
  });
  return server;
}

const board = (
  options: Parameters<typeof fakeSuggestionServer>[0] = {},
): ReturnType<typeof fakeSuggestionServer> =>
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

const row = (title: string) =>
  screen.findByRole("link", { name: new RegExp(`^${title}\\.`) });
const pane = () => screen.getByRole("region", { name: WORDS.one });
const menuOf = async (within_: HTMLElement, name: string | RegExp) => {
  await userEvent.click(within(within_).getByRole("button", { name }));
  return screen.findByRole("menu");
};
const choose = (menu: HTMLElement, name: string) =>
  userEvent.click(within(menu).getByRole("menuitem", { name }));
const param = (name: string) =>
  new URLSearchParams(window.location.search).get(name);

describe("the board on the web (#8869)", () => {
  it("lists what every chapter asks for, and names nobody elsewhere", async () => {
    draw(board());
    expect(await row("Dark icons")).toHaveAccessibleName(/Another chapter/);
    expect(await row("Carpool list")).toHaveAccessibleName(/You · /);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      WORDS.title,
    );
    expect(
      screen.queryByRole("tab", { name: /Unanswered/ }),
    ).not.toBeInTheDocument();
  });

  it("upvotes from the row without opening it", async () => {
    const server = draw(board());
    await row("Dark icons");
    const upvote = screen.getByRole("button", { name: "Upvote, 12 upvotes" });
    expect(upvote).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(upvote);
    expect(
      await screen.findByRole("button", { name: "Upvote, 13 upvotes" }),
    ).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(server.row("1")?.upvoted).toBe(true));
    expect(param("suggestion")).toBeNull();
  });

  it("opens one beside the list at its own address, and closes back", async () => {
    draw(board());
    await userEvent.click(await row("Dark icons"));
    expect(param("suggestion")).toBe("1");
    expect(
      await within(pane()).findByText("The white one glares at night."),
    ).toBeInTheDocument();
    expect(within(pane()).getByText("same here")).toBeInTheDocument();
    expect(within(pane()).getByText("Frapp")).toBeInTheDocument();
    expect(spotOf(pane())).toBe("side");
    expect(spotOf(await row("Carpool list"))).toBe("middle");
    await userEvent.click(
      within(pane()).getByRole("button", { name: /^Close/ }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: WORDS.one }),
      ).not.toBeInTheDocument(),
    );
    expect(param("suggestion")).toBeNull();
    // The board has no row in the sidebar, so a link to it goes back to Chat.
    expect(screen.getAllByRole("button", { name: /^(Close|Back to)/ })).toEqual(
      [screen.getByRole("button", { name: "Back to Chat" })],
    );
  });

  it("takes the list's place in a narrow window", async () => {
    state.form = "narrow";
    at = "/suggestions?suggestion=1";
    draw(board());
    await within(pane()).findByText("same here");
    expect(spotOf(pane())).toBe("middle");
    expect(spotOf(screen.getByText(WORDS.title))).toBeNull();
    await userEvent.click(
      within(pane()).getByRole("button", { name: `Back to ${WORDS.title}` }),
    );
    expect(await row("Carpool list")).toBeInTheDocument();
  });

  it("says a link to one that isn't there leads nowhere", async () => {
    at = "/suggestions?suggestion=nope";
    draw(board());
    expect(await screen.findByText(WORDS.gone)).toBeInTheDocument();
    expect(screen.queryByLabelText(WORDS.comment)).not.toBeInTheDocument();
  });

  it("searches as it is typed, and says when nothing is found", async () => {
    draw(board());
    await row("Dark icons");
    const search = screen.getByPlaceholderText("Search 2 suggestions");
    await userEvent.type(search, "carpool");
    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: /^Dark icons\./ }),
      ).not.toBeInTheDocument(),
    );
    expect(await row("Carpool list")).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, "zebra");
    expect(await screen.findByText('Nothing for "zebra"')).toBeInTheDocument();
  });

  it("holds no view during a search, and a view pressed ends it", async () => {
    draw(board());
    await row("Dark icons");
    const search = screen.getByPlaceholderText("Search 2 suggestions");
    const held = () => screen.queryByRole("tab", { selected: true });
    expect(held()).toHaveAccessibleName(WORDS.views.top);
    await userEvent.type(search, "zebra");
    expect(await screen.findByText('Nothing for "zebra"')).toBeInTheDocument();
    expect(held()).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: WORDS.views.yours }));
    expect(search).toHaveValue("");
    expect(held()).toHaveAccessibleName(WORDS.views.yours);
    expect(await row("Carpool list")).toBeInTheDocument();
  });

  it("goes by its short name in a phone's window", async () => {
    state.form = "rail";
    draw(board());
    await row("Dark icons");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      new RegExp(`^${WORDS.titleShort}$`),
    );
  });

  it("offers the first one to a board with none, and nothing to sort", async () => {
    draw(board({ suggestions: [] }));
    await screen.findByText(EMPTY_PLACES.suggestions.line);
    await userEvent.click(
      screen.getByRole("button", { name: EMPTY_PLACES.suggestions.add }),
    );
    expect(param("panel")).toBe("new");
  });

  it("says why when the list couldn't be read, and reads it again", async () => {
    const server = board();
    server.refuse("GET /v1/suggestions");
    draw(server);
    expect(await screen.findByText(WORDS.loadFailed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await row("Dark icons")).toBeInTheDocument();
  });
});

describe("writing on it", () => {
  const add = async () =>
    userEvent.click(
      await screen.findByRole("button", { name: "New suggestion" }),
    );

  it("posts one, then opens it", async () => {
    const server = draw(board());
    await add();
    const post = screen.getByRole("button", { name: WORDS.post });
    expect(post).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(
      screen.getByRole("textbox", { name: WORDS.titleLabel }),
      "Split the dues",
    );
    expect(
      screen.getByText(/Northfield and Frapp see your name/),
    ).toBeVisible();
    await userEvent.click(post);
    expect(
      await within(
        await screen.findByRole("region", { name: WORDS.one }),
      ).findByRole("heading", { level: 2, name: "Split the dues" }),
    ).toBeInTheDocument();
    expect(server.writes()).toMatchObject([
      { method: "POST", body: { title: "Split the dues", details: null } },
    ]);
    expect(param("panel")).toBeNull();
  });

  it("shows the ones already asking for it, to upvote instead", async () => {
    const server = draw(board({ matches: ["1", "2"] }));
    await add();
    await userEvent.type(
      screen.getByRole("textbox", { name: WORDS.titleLabel }),
      "dark icon",
    );
    const heading = await screen.findByText(WORDS.matches);
    const section = heading.closest("section")!;
    // One already under way says so.
    expect(
      within(section).getAllByRole("button", { name: WORDS.states.building }),
    ).toHaveLength(1);
    await userEvent.click(
      within(section).getByRole("button", { name: "Upvote, 12 upvotes" }),
    );
    await waitFor(() => expect(server.row("1")?.upvoted).toBe(true));
    expect(param("panel")).toBe("new");
  });

  it("reads one already asking for it in the same pane, and keeps what was typed", async () => {
    draw(board({ matches: ["1"] }));
    await add();
    const title = () => screen.getByRole("textbox", { name: WORDS.titleLabel });
    expect(spotOf(title())).toBe("side");
    await userEvent.type(title(), "dark icon");
    const section = (await screen.findByText(WORDS.matches)).closest(
      "section",
    )!;
    await userEvent.click(
      within(section).getByRole("link", { name: /^Dark icons/ }),
    );
    expect(await within(pane()).findByText("same here")).toBeInTheDocument();
    expect(spotOf(pane())).toBe("side");
    expect(spotOf(screen.getByText(WORDS.title))).toBe("middle");
    await userEvent.click(
      within(pane()).getByRole("button", { name: /^Back to/ }),
    );
    await waitFor(() => expect(title()).toHaveValue("dark icon"));
    expect(param("panel")).toBe("new");
  });

  it("stops at the longest a suggestion can be, as the phone does", async () => {
    draw(board());
    await add();
    expect(
      screen.getByRole("textbox", { name: WORDS.titleLabel }),
    ).toHaveAttribute("maxlength", String(SUGGESTION_TITLE_MAX));
  });

  it("asks before it drops what was typed", async () => {
    draw(board());
    await add();
    await userEvent.type(
      screen.getByRole("textbox", { name: WORDS.titleLabel }),
      "Half a tho",
    );
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    expect(
      await screen.findByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
    expect(param("panel")).toBe("new");
  });

  it("comments under Enter, and keeps the words when it fails", async () => {
    at = "/suggestions?suggestion=1";
    const server = draw(board());
    const box = await screen.findByRole("textbox", { name: WORDS.comment });
    server.refuse("POST /v1/suggestions/{id}/comments");
    await userEvent.type(box, "me too{Enter}");
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining(WORDS.commentFailed),
        }),
      ),
    );
    expect(box).toHaveValue("me too");
    await userEvent.type(box, "{Enter}");
    expect(await within(pane()).findByText("me too")).toBeInTheDocument();
    expect(box).toHaveValue("");
  });

  it("edits yours from its menu, and deletes it only once you say so", async () => {
    at = "/suggestions?suggestion=2";
    const server = draw(board());
    await within(pane()).findByRole("heading", { name: "Carpool list" });
    await choose(await menuOf(pane(), `More for ${WORDS.one}`), WORDS.menuEdit);
    const title = await screen.findByRole("textbox", {
      name: WORDS.titleLabel,
    });
    expect(title).toHaveValue("Carpool list");
    await userEvent.type(title, " for events");
    await userEvent.click(screen.getByRole("button", { name: WORDS.save }));
    await within(
      await screen.findByRole("region", { name: WORDS.one }),
    ).findByRole("heading", { name: "Carpool list for events" });
    expect(within(pane()).getByText(/Edited/)).toBeInTheDocument();
    expect(param("edit")).toBeNull();

    await choose(
      await menuOf(pane(), `More for ${WORDS.one}`),
      WORDS.menuDelete,
    );
    const ask = await screen.findByRole("dialog", { name: WORDS.deleteTitle });
    expect(server.row("2")).toBeDefined();
    await userEvent.click(
      within(ask).getByRole("button", { name: WORDS.menuDelete }),
    );
    await waitFor(() => expect(param("suggestion")).toBeNull());
    expect(server.row("2")).toBeUndefined();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: WORDS.deleted }),
    );
  });

  it("edits one from its row while the New form is open", async () => {
    at = "/suggestions?panel=new";
    draw(board());
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: await row("Carpool list"),
    });
    await choose(await screen.findByRole("menu"), WORDS.menuEdit);
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: WORDS.titleLabel }),
      ).toHaveValue("Carpool list"),
    );
    expect(param("panel")).toBeNull();
  });

  it("sends a report to Frapp once a reason is picked", async () => {
    at = "/suggestions?suggestion=1";
    const server = draw(board());
    await within(pane()).findByText("same here");
    await choose(
      await menuOf(pane(), `More for ${WORDS.one}`),
      WORDS.menuReport,
    );
    const form = await screen.findByRole("dialog", {
      name: WORDS.reportSuggestion,
    });
    await userEvent.click(
      within(form).getByRole("button", {
        name: `${REPORT_FORM_PROMPT} ${REPORT_REASON_BLANK}`,
      }),
    );
    await userEvent.click(await screen.findByRole("option", { name: "Spam" }));
    await userEvent.click(
      within(form).getByRole("button", { name: "Send report" }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: WORDS.reportSent }),
      ),
    );
    expect(server.writes()).toMatchObject([
      { path: "/v1/suggestions/{id}/reports", body: { reason: "spam" } },
    ]);
  });
});

describe("Frapp's team", () => {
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
          author: { ...devin, chapter_name: "Lakeview" },
        }),
        suggestionFixture("2", { title: "Night mode", upvote_chapters: 1 }),
      ],
    });

  it("opens on what it hasn't answered, with the name and the chapter", async () => {
    draw(team());
    expect(await row("Dark icons")).toHaveAccessibleName(
      /Devin Okafor, Lakeview/,
    );
    expect(screen.getByRole("tab", { name: /Unanswered/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("5 chapters")).toBeInTheDocument();
  });

  it("folds its views in a phone's window, and says a search is over them all", async () => {
    state.form = "rail";
    // jsdom lays nothing out: every element is as wide as the phone.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const width = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(375);
    onTestFinished(() => {
      width.mockRestore();
      vi.unstubAllGlobals();
    });
    draw(team());
    await row("Dark icons");
    const views = () =>
      screen.getByRole("button", { name: /Suggestions for Frapp/ });
    expect(views()).toHaveTextContent(WORDS.views.unanswered);
    await userEvent.type(screen.getByPlaceholderText(/^Search/), "dark");
    expect(views()).toHaveTextContent(WORDS.allViews);
  });

  it("decides by chapters: four bars, then the rest", async () => {
    at = "/suggestions?suggestion=1";
    draw(team());
    const upvotes = await within(pane()).findByRole("region", {
      name: WORDS.upvotes,
    });
    expect(within(upvotes).getAllByRole("listitem")).toHaveLength(4);
    await userEvent.click(
      within(upvotes).getByRole("button", { name: "1 more chapter" }),
    );
    expect(within(upvotes).getAllByRole("listitem")).toHaveLength(5);
  });

  it("answers as Frapp, and marks what it is building", async () => {
    at = "/suggestions?suggestion=1";
    const server = draw(team());
    const box = await screen.findByRole("textbox", { name: WORDS.answer });
    await userEvent.type(box, "Soon{Enter}");
    await waitFor(() => expect(server.row("1")?.answered).toBe(true));
    await choose(
      await menuOf(pane(), `More for ${WORDS.one}`),
      WORDS.menuBuilding,
    );
    expect(await within(pane()).findByText("Building")).toBeInTheDocument();
  });

  it("merges into the one it picks, and lands there", async () => {
    at = "/suggestions?suggestion=2";
    const server = draw(team());
    await within(pane()).findByRole("heading", { name: "Night mode" });
    await choose(
      await menuOf(pane(), `More for ${WORDS.one}`),
      WORDS.menuMerge,
    );
    const pick = await screen.findByRole("dialog", { name: WORDS.mergeTitle });
    await userEvent.click(
      await within(pick).findByRole("button", { name: /Dark icons/ }),
    );
    const ask = await screen.findByRole("dialog", {
      name: WORDS.mergeConfirmTitle,
    });
    expect(ask).toHaveTextContent('move to "Dark icons"');
    await userEvent.click(
      within(ask).getByRole("button", { name: WORDS.merge }),
    );
    await waitFor(() => expect(param("suggestion")).toBe("1"));
    expect(server.row("2")).toBeUndefined();
  });
});

describe("a comment's menu", () => {
  it("copies the words, and reports the comment, not the suggestion", async () => {
    at = "/suggestions?suggestion=1";
    const server = draw(board());
    await within(pane()).findByText("same here");
    const comments = within(pane()).getByRole("list", { name: "2 comments" });
    const [first] = within(comments).getAllByRole("listitem");
    await choose(await menuOf(first!, /^More for/), WORDS.menuCopyText);
    expect(state.copy.mock.calls[0]?.[0]).toBe("same here");
    await act(async () => {});
    await choose(await menuOf(first!, /^More for/), WORDS.menuBlock);
    const ask = await screen.findByRole("dialog", { name: WORDS.blockTitle });
    await userEvent.click(
      within(ask).getByRole("button", { name: WORDS.block }),
    );
    await waitFor(() =>
      expect(server.writes()).toMatchObject([
        { path: "/v1/suggestions/{id}/block", body: { comment_id: "c1" } },
      ]),
    );
  });
});
