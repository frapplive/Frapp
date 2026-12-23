import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import {
  ACCOUNT_PAGE_WORDS,
  FrappClientProvider,
  SIGN_IN_WORDS,
} from "@repo/hooks";
import {
  choiceByHand,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { ARCHETYPES } from "@repo/org-archetypes";
import { timing } from "@repo/theme/tokens";
import {
  ERROR_CARD_WORDS,
  FIND_CHAPTER_WORDS as WORDS,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
} from "@repo/validation";

/**
 * Find your chapter on web (#8311): `/join` with no invite, for an account
 * with no chapter. One search over what is already waiting, then the other
 * ways in; every state the phone's `find-chapter.tsx` has. Chapters, schools
 * and people are made up (the TV show Greek's).
 */
const row = (over: Record<string, unknown> = {}) => ({
  id: "dir-1",
  org_letters: "ΚΤΓ",
  org_name: "Kappa Tau Gamma",
  archetype: "ifc",
  chapter_designation: "Alpha",
  university: "Cyprus-Rhodes University",
  university_short: "CRU",
  founded_year: 1990,
  default_colors: null,
  website: null,
  on_frapp: false,
  ...over,
});
const KAPPA_TAU = "Kappa Tau Gamma · Alpha";

const state = vi.hoisted(() => ({
  session: "signed-in" as "checking" | "signed-in" | "failed",
  email: "rusty@cru.edu",
  recheck: vi.fn(),
  chapters: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  offers: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
  },
  school: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
  },
  permissions: ["chat:view"] as string[],
  rows: [] as unknown[],
  searchError: false,
  // One object until the next failure, as react-query keeps it. A server
  // that failed: trying again can work.
  searchFailure: { statusCode: 503 },
  // No answer yet, or an earlier query's answer kept while this one's is out.
  searchPending: false,
  searchStale: false,
  asked: [] as string[],
  // What the debounce has let through so far; null lets every key through.
  settled: null as string | null,
  waits: [] as number[],
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  signOut: vi.fn(async () => undefined),
  askToDelete: vi.fn(),
  refetch: vi.fn(async () => undefined),
  leaving: null as null | "sign-out" | "delete",
  leaveFailed: null as null | ((line: string, signOutFailed?: boolean) => void),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace, push: state.push }),
  useSearchParams: () => state.params,
  // The Window's Toaster reads it.
  usePathname: () => null,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useListChapters: () => state.chapters,
  usePendingInvites: () => state.offers,
  useMySchoolChapters: () => state.school,
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    isLoading: false,
  }),
  useDebouncedValue: (value: string, wait: number) => {
    state.waits.push(wait);
    return state.settled ?? value;
  },
  useChapterDirectorySearch: (
    query: string,
    options?: { enabled?: boolean },
  ) => {
    // As the real one: a search that is switched off asks nothing.
    if (options?.enabled === false) {
      return {
        data: undefined,
        isError: false,
        isPending: true,
        isFetching: false,
        isPlaceholderData: false,
        error: null,
        refetch: state.refetch,
      };
    }
    state.asked.push(query);
    return {
      data: state.searchError || state.searchPending ? undefined : state.rows,
      isError: state.searchError,
      isPending: state.searchPending,
      isFetching: state.searchPending || state.searchStale,
      isPlaceholderData: state.searchStale,
      error: state.searchError ? state.searchFailure : null,
      refetch: state.refetch,
    };
  },
}));
vi.mock("../join/join-session", () => ({
  useJoinSession: () => ({
    state: state.session,
    user:
      state.session === "signed-in" ? { id: "u1", email: state.email } : null,
    recheck: state.recheck,
  }),
}));
vi.mock("../../gate/use-leave-account", () => ({
  useLeaveAccount: ({
    onFailed,
  }: {
    onFailed: (line: string, signOutFailed?: boolean) => void;
  }) => {
    state.leaveFailed = onFailed;
    return {
      signOut: state.signOut,
      askToDelete: state.askToDelete,
      leaving: state.leaving,
      confirmDialog: null,
    };
  },
}));

const { FindChapter } = await import("./find-chapter");

const OMEGA_CHI = {
  id: "ch-oxd",
  name: "Omega Chi Delta",
  org_letters: null,
  member_count: 38,
};
const INVITE = {
  token: "tok-9",
  chapter_id: "ch-zbz",
  chapter_name: "Zeta Beta Zeta",
  invited_by: "Casey Cartwright",
};

beforeEach(() => {
  vi.clearAllMocks();
  holdFoundingChoice(null);
  state.session = "signed-in";
  state.email = "rusty@cru.edu";
  state.chapters = {
    data: [],
    isPending: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  };
  state.offers = { data: [], isPending: false, isError: false };
  state.school = { data: [], isPending: false, isError: false };
  state.permissions = ["chat:view"];
  state.rows = [row()];
  state.searchError = false;
  state.searchPending = false;
  state.searchStale = false;
  state.asked = [];
  state.settled = null;
  state.waits = [];
  state.leaving = null;
  state.params = new URLSearchParams();
  window.history.replaceState(null, "", "/join");
});
afterEach(cleanup);

const searchBox = () =>
  screen.getByRole("searchbox", { name: WORDS.searchLabel });

async function type(text = "Kappa") {
  await userEvent.type(searchBox(), text);
}

/** The words of every row on the page, in order. */
const rowTitles = () =>
  within(screen.getByRole("main"))
    .getAllByRole("listitem")
    // A result's name holds spaces that may not break (`directoryRowTitle`).
    .map((item) =>
      (item.querySelector("button, a")?.textContent ?? "").replace(
        /\u00A0/g,
        " ",
      ),
    );

describe("Find your chapter on web", () => {
  describe("while it reads what is waiting", () => {
    it("draws row-shaped bars under a search that can't be typed in yet", () => {
      state.chapters = { ...state.chapters, data: undefined, isPending: true };
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      expect(searchBox()).toBeDisabled();
      const loading = screen.getByRole("status", { name: WORDS.title });
      expect(loading).toHaveAttribute("aria-busy", "true");
      expect(loading.querySelectorAll('[role="listitem"]')).toHaveLength(2);
      expect(screen.queryByText(WORDS.pasteLink)).toBeNull();
    });

    it("holds the same way while the session, the invites or the school are still being read", () => {
      state.session = "checking";
      const { rerender } = render(<FindChapter />);
      expect(searchBox()).toBeDisabled();

      state.session = "signed-in";
      state.offers = { data: undefined, isPending: true, isError: false };
      rerender(<FindChapter />);
      expect(searchBox()).toBeDisabled();

      state.offers = { data: [], isPending: false, isError: false };
      state.school = { data: undefined, isPending: true, isError: false };
      rerender(<FindChapter />);
      expect(searchBox()).toBeDisabled();
    });

    it("says the chapters didn't load, and Try again reads them again", async () => {
      state.chapters = {
        ...state.chapters,
        data: undefined,
        isError: true,
        // A server that failed: trying again can work.
        error: { statusCode: 503 },
      };
      render(<FindChapter />);
      expect(screen.getByRole("alert")).toHaveTextContent(
        ERROR_CARD_WORDS.title,
      );
      expect(screen.queryByRole("searchbox")).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
      );
      expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
    });

    it("still has the account's way out when the chapters didn't load", async () => {
      state.chapters = {
        ...state.chapters,
        data: undefined,
        isError: true,
        error: { statusCode: 503 },
      };
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.account }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: new RegExp(SHELL_WORDS.signOut) }),
      );
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });

    it("says so when the session couldn't be asked, and asks again", async () => {
      state.session = "failed";
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
      );
      expect(state.recheck).toHaveBeenCalledTimes(1);
    });

    it("a failed read of the invites or the school still draws the page", () => {
      state.offers = { data: undefined, isPending: false, isError: true };
      state.school = { data: undefined, isPending: false, isError: true };
      render(<FindChapter />);
      expect(searchBox()).toBeEnabled();
      expect(rowTitles()).toEqual([
        WORDS.pasteLink,
        START_COUNCIL_ENTRY.action,
      ]);
    });
  });

  describe("with nothing waiting", () => {
    it("opens on the title and the search, the cursor in it", () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      expect(searchBox()).toHaveFocus();
      expect(searchBox()).toHaveAttribute(
        "placeholder",
        WORDS.searchPlaceholder,
      );
    });

    it('has one group, of the two other ways in ("4 of the same buttons"), and no house', () => {
      render(<FindChapter />);
      expect(
        within(screen.getByRole("main")).getAllByRole("list"),
      ).toHaveLength(1);
      expect(rowTitles()).toEqual([
        WORDS.pasteLink,
        START_COUNCIL_ENTRY.action,
      ]);
      expect(document.querySelector("[data-house-state]")).toBeNull();
    });

    it("Start a council opens its page on this site (#5933)", () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("link", { name: START_COUNCIL_ENTRY.action }),
      ).toHaveAttribute("href", "/start-council");
    });

    it("Paste an invite link opens the paste form over the page, and opens the link", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.pasteLink }),
      );
      const dialog = screen.getByRole("dialog", { name: WORDS.pasteLink });
      const field = within(dialog).getByRole("textbox", {
        name: JOIN_WORDS.pasteLabel,
      });
      expect(field).toHaveFocus();
      await userEvent.type(field, "https://app.frapp.live/join?token=abc123");
      await userEvent.click(
        within(dialog).getByRole("button", { name: JOIN_WORDS.pasteOpen }),
      );
      expect(state.replace).toHaveBeenCalledWith("/join?token=abc123");
    });

    it("says what is wrong with a pasted link that isn't one, and Close puts the form away", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.pasteLink }),
      );
      const dialog = screen.getByRole("dialog", { name: WORDS.pasteLink });
      await userEvent.click(
        within(dialog).getByRole("button", { name: JOIN_WORDS.pasteOpen }),
      );
      expect(
        within(dialog).getByText(JOIN_WORDS.pasteWrong),
      ).toBeInTheDocument();
      expect(state.replace).not.toHaveBeenCalled();
      await userEvent.click(
        within(dialog).getByRole("button", { name: WORDS.close }),
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
  });

  describe('the account\'s menu ("Giant delete account and sign out instead of a … menu")', () => {
    it("has no Sign out or Delete account on the page: both are the bar's menu's", () => {
      render(<FindChapter />);
      expect(screen.queryByText(SHELL_WORDS.signOut)).toBeNull();
      expect(screen.queryByText(ACCOUNT_PAGE_WORDS.deleteAccount)).toBeNull();
      expect(
        screen.getByRole("button", { name: WORDS.account }),
      ).toBeInTheDocument();
    });

    it("opens from the bar's Account: Sign out with the email under it, then Delete account last", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.account }),
      );
      const items = screen.getAllByRole("menuitem");
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent(SHELL_WORDS.signOut);
      expect(items[0]).toHaveTextContent("rusty@cru.edu");
      expect(items[1]).toHaveTextContent(ACCOUNT_PAGE_WORDS.deleteAccount);
      expect(items[1]!.className).toContain("fr:text-bad");
    });

    it("Sign out ends the session", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.account }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: new RegExp(SHELL_WORDS.signOut) }),
      );
      expect(state.signOut).toHaveBeenCalledTimes(1);
      expect(state.askToDelete).not.toHaveBeenCalled();
    });

    it("takes the search out of the address as the account leaves: Back can't hand it to the next one", async () => {
      const { rerender } = render(<FindChapter />);
      await type("Kappa Tau");
      expect(window.location.search).not.toBe("");
      // Signing out, or deleting the account, is under way.
      state.leaving = "sign-out";
      rerender(<FindChapter />);
      expect(window.location.pathname).toBe("/join");
      expect(window.location.search).toBe("");
    });

    it("says so in an error toast when signing out fails, and Try again signs out again", async () => {
      render(<FindChapter />);
      act(() => state.leaveFailed?.("", true));
      await vi.waitFor(() =>
        expect(said.toast).toHaveBeenCalledWith(
          expect.objectContaining({
            tone: "error",
            line: TERMS_PROMPT_COPY.signOutFailed,
            track: "find-chapter: leaving failed",
          }),
        ),
      );
      said.toast.mock.lastCall?.[0].retry?.();
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });

    it("Try again after a failed delete asks the question again, never deletes unasked", async () => {
      render(<FindChapter />);
      act(() => state.leaveFailed?.("Couldn't delete it."));
      await vi.waitFor(() =>
        expect(said.toast).toHaveBeenCalledWith(
          expect.objectContaining({
            tone: "error",
            line: "Couldn't delete it.",
          }),
        ),
      );
      said.toast.mock.lastCall?.[0].retry?.();
      expect(state.askToDelete).toHaveBeenCalledTimes(1);
      expect(state.signOut).not.toHaveBeenCalled();
    });

    it("Delete account asks first", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.account }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", {
          name: ACCOUNT_PAGE_WORDS.deleteAccount,
        }),
      );
      expect(state.askToDelete).toHaveBeenCalledTimes(1);
      expect(state.signOut).not.toHaveBeenCalled();
    });
  });

  describe("with an invite waiting", () => {
    beforeEach(() => {
      state.offers = { data: [INVITE], isPending: false, isError: false };
    });

    it("lists it under Invited, and Join opens its house", async () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.invited }),
      ).toBeInTheDocument();
      expect(screen.getByText("Zeta Beta Zeta")).toBeInTheDocument();
      expect(
        screen.getByText(JOIN_WORDS.inviteFrom("Casey Cartwright")),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
      );
      expect(state.push).toHaveBeenCalledWith("/join?token=tok-9");
    });

    it("gives each invite its own Join", () => {
      state.offers = {
        ...state.offers,
        data: [
          INVITE,
          {
            ...INVITE,
            token: "tok-10",
            chapter_id: "ch-2",
            chapter_name: "Iota Kappa Iota",
          },
        ],
      };
      render(<FindChapter />);
      expect(
        screen.getAllByRole("button", { name: JOIN_WORDS.joinInvite }),
      ).toHaveLength(2);
    });

    it("leaves the cursor out of the search: the invite is what the page is for", () => {
      render(<FindChapter />);
      expect(searchBox()).toBeEnabled();
      expect(searchBox()).not.toHaveFocus();
    });
  });

  describe("with chapters on Frapp at the person's school", () => {
    beforeEach(() => {
      state.school = { data: [OMEGA_CHI], isPending: false, isError: false };
    });

    it("lists each under At your school with its member count, the cursor out of the search", () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.atYourSchool }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Omega Chi Delta" }),
      ).toBeInTheDocument();
      expect(screen.getByText(WORDS.members(38))).toBeInTheDocument();
      expect(searchBox()).not.toHaveFocus();
    });

    it("leaves out a chapter whose invite is already waiting", () => {
      state.offers = {
        data: [{ ...INVITE, chapter_id: OMEGA_CHI.id }],
        isPending: false,
        isError: false,
      };
      render(<FindChapter />);
      expect(
        screen.queryByRole("heading", { name: WORDS.atYourSchool }),
      ).toBeNull();
      expect(
        screen.getByRole("heading", { name: WORDS.invited }),
      ).toBeInTheDocument();
    });

    it("a row opens the chapter's card, which leads to pasting its link", async () => {
      render(<FindChapter />);
      await userEvent.click(
        screen.getByRole("button", { name: "Omega Chi Delta" }),
      );
      const card = screen.getByRole("dialog", { name: "Omega Chi Delta" });
      expect(within(card).getByText(WORDS.onFrappLine)).toBeInTheDocument();
      await userEvent.click(
        within(card).getByRole("button", { name: WORDS.pasteLink }),
      );
      expect(
        within(screen.getByRole("dialog", { name: WORDS.pasteLink })).getByRole(
          "textbox",
          { name: JOIN_WORDS.pasteLabel },
        ),
      ).toBeInTheDocument();
    });
  });

  describe("typing in the search", () => {
    it("asks nothing under the directory's minimum, and keeps the page as it was", async () => {
      render(<FindChapter />);
      await type("K");
      expect(state.asked).toEqual([]);
      expect(rowTitles()).toEqual([
        WORDS.pasteLink,
        START_COUNCIL_ENTRY.action,
      ]);
    });

    it("keeps what is typed in the address, in place, and takes it out when the search is cleared", async () => {
      const entries = window.history.length;
      render(<FindChapter />);
      await type("Kappa Tau");
      expect(window.location.pathname).toBe("/join");
      expect(new URLSearchParams(window.location.search).get("q")).toBe(
        "Kappa Tau",
      );
      expect(window.history.length).toBe(entries);
      await userEvent.clear(searchBox());
      expect(window.location.search).toBe("");
    });

    it("opens on the search as it was left when the address carries it (back from the founder's path)", () => {
      state.params = new URLSearchParams("q=Kappa");
      render(<FindChapter />);
      expect(searchBox()).toHaveValue("Kappa");
      expect(state.asked.at(-1)).toBe("Kappa");
      expect(screen.getByText(KAPPA_TAU)).toBeInTheDocument();
      expect(screen.queryByText(WORDS.pasteLink)).toBeNull();
    });

    it("puts the other ways in away while there are results, and ends on Add with what was typed", async () => {
      state.rows = [row(), row({ id: "dir-2", chapter_designation: "Beta" })];
      render(<FindChapter />);
      await type("Kappa");
      expect(state.asked.at(-1)).toBe("Kappa");
      expect(screen.queryByText(WORDS.pasteLink)).toBeNull();
      expect(screen.queryByText(START_COUNCIL_ENTRY.action)).toBeNull();
      expect(rowTitles()).toEqual([
        KAPPA_TAU,
        "Kappa Tau Gamma · Beta",
        WORDS.add("Kappa"),
      ]);
      expect(
        screen.getAllByText("Cyprus-Rhodes University").length,
      ).toBeGreaterThan(0);
    });

    it("draws row-shaped bars before the first answer, never a line that grows into the list (#3436)", async () => {
      state.searchPending = true;
      render(<FindChapter />);
      await type();
      const loading = screen.getByRole("status", { name: WORDS.searching });
      expect(loading).toHaveAttribute("aria-busy", "true");
      expect(loading.querySelectorAll('[role="listitem"]')).toHaveLength(2);
      expect(screen.queryByTestId("find-results")).toBeNull();
    });

    it("offers Add under the bars too: a slow search never holds up a chapter that isn't listed", async () => {
      state.searchPending = true;
      render(<FindChapter />);
      await type();
      expect(rowTitles().at(-1)).toBe(WORDS.add("Kappa"));
    });

    it('asks the directory what typing settled on, after the search\'s wait, not every key ("No debouncing")', async () => {
      // Nothing has settled yet: every key is still inside the wait.
      state.settled = "";
      const page = render(<FindChapter />);
      await type("Kappa");
      expect(state.waits.every((wait) => wait === timing.searchDebounce)).toBe(
        true,
      );
      expect(state.asked.filter((asked) => asked.length > 0)).toEqual([]);
      // The wait is over on "Kappa": that, and only that, is asked.
      state.settled = "Kappa";
      page.rerender(<FindChapter />);
      expect([...new Set(state.asked.filter((asked) => asked))]).toEqual([
        "Kappa",
      ]);
    });

    it("keeps the last answer on screen, dimmed, while the next one loads (#3436)", async () => {
      state.searchStale = true;
      render(<FindChapter />);
      await type();
      const results = screen.getByTestId("find-results");
      expect(results).toHaveAttribute("aria-busy", "true");
      expect(results.className).toContain("fr:opacity-in-flight");
      expect(screen.getByText(KAPPA_TAU)).toBeInTheDocument();
      expect(
        screen.queryByRole("status", { name: WORDS.searching }),
      ).toBeNull();
    });

    it("drops the dim once the answer is this query's", async () => {
      render(<FindChapter />);
      await type();
      const results = screen.getByTestId("find-results");
      expect(results).toHaveAttribute("aria-busy", "false");
      expect(results.className).not.toContain("fr:opacity-in-flight");
    });

    it("says no chapter by that name only once this query is answered, and still offers Add", async () => {
      state.rows = [];
      state.searchStale = true;
      const { rerender } = render(<FindChapter />);
      await type("Zeta");
      const unanswered = screen.getByTestId("find-nothing");
      expect(unanswered).toHaveAttribute("aria-hidden", "true");
      expect(unanswered.className).toContain("fr:invisible");

      state.searchStale = false;
      rerender(<FindChapter />);
      const answered = screen.getByTestId("find-nothing");
      expect(answered).toHaveTextContent(WORDS.nothing);
      expect(answered).not.toHaveAttribute("aria-hidden");
      expect(answered.className).not.toContain("fr:invisible");
      expect(
        screen.getByRole("button", { name: WORDS.add("Zeta") }),
      ).toBeInTheDocument();
    });

    it("dims the last answer as soon as more is typed, before the directory is asked again", async () => {
      const page = render(<FindChapter />);
      await type("Kappa");
      expect(screen.getByTestId("find-results")).toHaveAttribute(
        "aria-busy",
        "false",
      );
      // More typed, the wait still running: these rows answered "Kappa".
      state.settled = "Kappa";
      await type(" T");
      const results = screen.getByTestId("find-results");
      expect(results).toHaveAttribute("aria-busy", "true");
      expect(results.className).toContain("fr:opacity-in-flight");
      expect(screen.getByText(KAPPA_TAU)).toBeInTheDocument();
      // The wait over, this query answered: the dim goes.
      state.settled = null;
      page.rerender(<FindChapter />);
      expect(screen.getByTestId("find-results")).toHaveAttribute(
        "aria-busy",
        "false",
      );
    });

    it("never says no chapter by that name of words still being typed", async () => {
      state.rows = [];
      render(<FindChapter />);
      await type("Zeta");
      expect(screen.getByTestId("find-nothing")).not.toHaveAttribute(
        "aria-hidden",
      );
      state.settled = "Zeta";
      await type(" Xi");
      const unanswered = screen.getByTestId("find-nothing");
      expect(unanswered).toHaveAttribute("aria-hidden", "true");
      expect(unanswered.className).toContain("fr:invisible");
    });

    it("starts from the bars after the search was cleared, never the answer to the search before", async () => {
      render(<FindChapter />);
      await type("Sigma");
      expect(screen.getByTestId("find-results")).toBeInTheDocument();
      // Cleared and typed again inside the wait: "Sigma" is still what was
      // last asked, and its answer is still in hand.
      state.settled = "Sigma";
      await userEvent.clear(searchBox());
      await type("Ka");
      expect(
        screen.getByRole("status", { name: WORDS.searching }),
      ).toBeInTheDocument();
      expect(screen.queryByTestId("find-results")).toBeNull();
      expect(rowTitles()).toEqual([WORDS.add("Ka")]);
    });

    it("says the search isn't working when it fails, offers to try again, and still offers Add", async () => {
      state.searchError = true;
      render(<FindChapter />);
      await type();
      expect(screen.getByRole("alert")).toHaveTextContent(WORDS.searchFailed);
      expect(rowTitles()).toEqual([WORDS.add("Kappa")]);
      await userEvent.click(
        screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
      );
      expect(state.refetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("a chapter the directory knows", () => {
    it("opens the card of one already on Frapp, which leads to joining, never founding", async () => {
      state.rows = [row({ on_frapp: true })];
      render(<FindChapter />);
      await type();
      await userEvent.click(screen.getByRole("button", { name: KAPPA_TAU }));
      const card = screen.getByRole("dialog", { name: KAPPA_TAU });
      expect(
        within(card).getByText("Cyprus-Rhodes University"),
      ).toBeInTheDocument();
      expect(within(card).getByText(WORDS.onFrappLine)).toBeInTheDocument();
      await userEvent.click(
        within(card).getByRole("button", { name: WORDS.pasteLink }),
      );
      expect(
        screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
      ).toHaveFocus();
      expect(state.push).not.toHaveBeenCalled();
      expect(heldFoundingChoice()).toBeNull();
    });

    it("Close puts the card away, the search still typed", async () => {
      state.rows = [row({ on_frapp: true })];
      render(<FindChapter />);
      await type();
      await userEvent.click(screen.getByRole("button", { name: KAPPA_TAU }));
      await userEvent.click(screen.getByRole("button", { name: WORDS.close }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(searchBox()).toHaveValue("Kappa");
    });

    it("Start on one not on Frapp holds it and goes to the founder's path", async () => {
      render(<FindChapter />);
      await type();
      await userEvent.click(screen.getByText(WORDS.start));
      expect(heldFoundingChoice()).toMatchObject({
        directoryId: "dir-1",
        matchedOrgName: "Kappa Tau Gamma",
        archetype: "ifc",
        identity: {
          name: "Kappa Tau Gamma",
          university: "Cyprus-Rhodes University",
          designation: "Alpha",
        },
      });
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("its row starts it too, and says so", async () => {
      render(<FindChapter />);
      await type();
      await userEvent.click(
        screen.getByRole("button", {
          name: `${WORDS.startLabel(KAPPA_TAU)}, Cyprus-Rhodes University`,
        }),
      );
      expect(heldFoundingChoice()).toMatchObject({ directoryId: "dir-1" });
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("gives a long name a second line: the chapter at its end is never cut off", async () => {
      state.rows = [row(), row({ id: "dir-2", on_frapp: true })];
      render(<FindChapter />);
      await type();
      const names = screen.getAllByText(KAPPA_TAU);
      expect(names).toHaveLength(2);
      for (const name of names) {
        expect(name.className).toContain("fr:line-clamp-2");
        expect(name.className).not.toContain("fr:truncate");
      }
    });
  });

  describe("a chapter the directory doesn't know (\"'Not listed' makes no sense\")", () => {
    async function toAdd(typed = "Kappa Tau") {
      state.rows = [];
      render(<FindChapter />);
      await type(typed);
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.add(typed) }),
      );
    }
    const field = (name: string) => screen.getByRole("textbox", { name });
    const next = () => screen.getByRole("button", { name: WORDS.next });

    it("Add opens Add your chapter with the organization typed in and the cursor on the chapter", async () => {
      await toAdd();
      expect(
        screen.getByRole("heading", { name: WORDS.addTitle }),
      ).toBeInTheDocument();
      expect(field(WORDS.org)).toHaveValue("Kappa Tau");
      expect(field(WORDS.chapter)).toHaveFocus();
      expect(field(WORDS.org)).toHaveAttribute("placeholder", WORDS.orgExample);
      expect(field(WORDS.school)).toHaveAttribute(
        "placeholder",
        WORDS.schoolExample,
      );
      // The account's menu is Find's, not this step's.
      expect(screen.queryByRole("button", { name: WORDS.account })).toBeNull();
    });

    it("writes a search typed in lower case as a name there", async () => {
      await toAdd("kappa tau gamma");
      expect(field(WORDS.org)).toHaveValue("Kappa Tau Gamma");
    });

    it("holds Continue, saying why, until the organization, the school and the type are in", async () => {
      await toAdd();
      const held = () =>
        expect(next()).toHaveAttribute("aria-disabled", "true");
      held();
      expect(next()).toHaveAccessibleDescription(WORDS.missing);
      await userEvent.click(next());
      expect(state.push).not.toHaveBeenCalled();

      await userEvent.type(field(WORDS.school), "Cyprus-Rhodes University");
      held();

      await userEvent.click(
        screen.getByRole("button", {
          name: `${WORDS.kind} ${WORDS.kindExample}`,
        }),
      );
      await userEvent.click(
        screen.getByRole("option", { name: ARCHETYPES.ifc.label }),
      );
      expect(next()).not.toHaveAttribute("aria-disabled");

      // The chapter is optional; the organization is not.
      await userEvent.clear(field(WORDS.org));
      held();
      await userEvent.type(field(WORDS.org), "Kappa Tau Gamma");
      expect(next()).not.toHaveAttribute("aria-disabled");
      expect(state.push).not.toHaveBeenCalled();
    });

    it("Continue holds the chapter typed by hand and goes to the founder's path", async () => {
      await toAdd("Kappa Tau Gamma");
      await userEvent.type(field(WORDS.chapter), "Alpha");
      await userEvent.type(field(WORDS.school), "Cyprus-Rhodes University");
      await userEvent.click(
        screen.getByRole("button", {
          name: `${WORDS.kind} ${WORDS.kindExample}`,
        }),
      );
      await userEvent.click(
        screen.getByRole("option", { name: ARCHETYPES.npc.label }),
      );
      await userEvent.click(next());
      expect(heldFoundingChoice()).toMatchObject({
        directoryId: null,
        archetype: "npc",
        identity: {
          name: "Kappa Tau Gamma",
          designation: "Alpha",
          university: "Cyprus-Rhodes University",
        },
      });
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("Enter in a field presses Continue once it can be", async () => {
      await toAdd("Kappa Tau Gamma");
      await userEvent.click(
        screen.getByRole("button", {
          name: `${WORDS.kind} ${WORDS.kindExample}`,
        }),
      );
      await userEvent.click(
        screen.getByRole("option", { name: ARCHETYPES.ifc.label }),
      );
      await userEvent.type(field(WORDS.school), "Cyprus-Rhodes{Enter}");
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("comes back from Add your chapter to the search as it was typed", async () => {
      await toAdd();
      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      expect(
        await screen.findByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      expect(searchBox()).toHaveValue("Kappa Tau");
      expect(heldFoundingChoice()).toBeNull();
    });

    const address = () => new URLSearchParams(window.location.search);

    it("has an address of its own, over the search's: the browser's Back lands on the search", async () => {
      await toAdd();
      expect(window.location.pathname).toBe("/join");
      expect(address().get("q")).toBe("Kappa Tau");
      expect(address().has("add")).toBe(true);

      window.history.back();
      expect(
        await screen.findByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      expect(searchBox()).toHaveValue("Kappa Tau");
      expect(address().has("add")).toBe(false);
      expect(address().get("q")).toBe("Kappa Tau");

      // And Forward is the form again.
      window.history.forward();
      expect(
        await screen.findByRole("heading", { name: WORDS.addTitle }),
      ).toBeInTheDocument();
    });

    it("keeps what was typed there when Back goes to the search and Add opens it again", async () => {
      await toAdd("kappa tau");
      await userEvent.clear(field(WORDS.org));
      await userEvent.type(field(WORDS.org), "Kappa Tau Gamma");
      await userEvent.type(field(WORDS.school), "Cyprus-Rhodes University");
      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      await userEvent.click(
        await screen.findByRole("button", { name: WORDS.add("kappa tau") }),
      );
      // The same search: the form as it was left, its organization too.
      expect(field(WORDS.org)).toHaveValue("Kappa Tau Gamma");
      expect(field(WORDS.school)).toHaveValue("Cyprus-Rhodes University");

      // Another search: its words are the organization, the rest stays.
      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      await screen.findByRole("heading", { name: WORDS.title });
      await userEvent.clear(searchBox());
      await type("omega chi");
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.add("omega chi") }),
      );
      expect(field(WORDS.org)).toHaveValue("Omega Chi");
      expect(field(WORDS.school)).toHaveValue("Cyprus-Rhodes University");
    });

    it("opens on the form as it was left when the address carries it (back from the founder's colour step)", async () => {
      // The page was taken down while `/found` was open: the form is read
      // back from the choice it made.
      holdFoundingChoice(
        choiceByHand({
          org: "Kappa Tau Gamma",
          chapter: "Eta Tau",
          school: "Cyprus-Rhodes University",
          archetype: "ifc",
        }),
      );
      state.params = new URLSearchParams("q=kappa+tau&add=1");
      window.history.replaceState(null, "", "/join?q=kappa+tau&add=1");
      state.rows = [];
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.addTitle }),
      ).toBeInTheDocument();
      expect(field(WORDS.org)).toHaveValue("Kappa Tau Gamma");
      expect(field(WORDS.chapter)).toHaveValue("Eta Tau");
      expect(field(WORDS.school)).toHaveValue("Cyprus-Rhodes University");
      expect(next()).not.toHaveAttribute("aria-disabled", "true");

      // Its Back is the search, in place when nothing here pushed the form.
      const entries = window.history.length;
      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      expect(
        await screen.findByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      expect(searchBox()).toHaveValue("kappa tau");
      expect(address().has("add")).toBe(false);
      expect(window.history.length).toBe(entries);
    });

    it("opens the form for what was searched when the address carries it and nothing was chosen", () => {
      state.params = new URLSearchParams("q=omega+chi&add=1");
      window.history.replaceState(null, "", "/join?q=omega+chi&add=1");
      render(<FindChapter />);
      expect(field(WORDS.org)).toHaveValue("Omega Chi");
      expect(field(WORDS.chapter)).toHaveValue("");
    });
  });

  describe("a member here for another chapter", () => {
    beforeEach(() => {
      state.chapters = {
        ...state.chapters,
        data: [{ chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } }],
      };
    });

    it("is offered their own chapter back and the paste, never the search or founding", async () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.anotherTitle }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(
        screen.getByRole("heading", { name: WORDS.yours }),
      ).toBeInTheDocument();
      expect(rowTitles()).toEqual(["Kappa Tau Gamma", WORDS.pasteLink]);
      expect(screen.queryByText(START_COUNCIL_ENTRY.action)).toBeNull();
      await userEvent.click(
        screen.getByRole("button", {
          name: JOIN_WORDS.open("Kappa Tau Gamma"),
        }),
      );
      expect(state.replace).toHaveBeenCalledWith("/messages");
    });

    it("still sees an invite waiting for them", () => {
      state.offers = { data: [INVITE], isPending: false, isError: false };
      render(<FindChapter />);
      expect(
        screen.getByRole("heading", { name: WORDS.invited }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
      ).toBeInTheDocument();
    });

    it("goes straight to their chapter when they came from sign-in with nothing waiting (#3850)", async () => {
      state.params = new URLSearchParams("from=sign-in");
      render(<FindChapter />);
      await waitFor(() =>
        expect(state.replace).toHaveBeenCalledWith("/messages"),
      );
      // On their way: the page stays as it loads, never their rows.
      expect(screen.queryByRole("heading", { name: WORDS.yours })).toBeNull();
    });

    it("keeps the page for one who came from sign-in with an invite waiting", () => {
      state.params = new URLSearchParams("from=sign-in");
      state.offers = { data: [INVITE], isPending: false, isError: false };
      render(<FindChapter />);
      expect(state.replace).not.toHaveBeenCalled();
      expect(
        screen.getByRole("heading", { name: WORDS.invited }),
      ).toBeInTheDocument();
    });
  });

  describe("an Apple account that hid its email (#5775)", () => {
    beforeEach(() => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
    });

    it("says why first, and Sign in another way signs out", async () => {
      render(<FindChapter />);
      expect(
        screen.getByRole("region", { name: SIGN_IN_WORDS.relayCardTitle }),
      ).toHaveTextContent(SIGN_IN_WORDS.relayCardLine);
      expect(searchBox()).not.toHaveFocus();
      const ways = screen
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter(Boolean);
      expect(ways).toEqual([SIGN_IN_WORDS.signInAnotherWay, WORDS.pasteLink]);
      await userEvent.click(
        screen.getByRole("button", { name: SIGN_IN_WORDS.signInAnotherWay }),
      );
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });

    it("shows an invite waiting for the account instead", () => {
      state.offers = { data: [INVITE], isPending: false, isError: false };
      render(<FindChapter />);
      expect(
        screen.queryByRole("region", { name: SIGN_IN_WORDS.relayCardTitle }),
      ).toBeNull();
      expect(
        screen.getByRole("heading", { name: WORDS.invited }),
      ).toBeInTheDocument();
    });

    it("gives way to the results once something is typed", async () => {
      render(<FindChapter />);
      await type();
      expect(
        screen.queryByRole("region", { name: SIGN_IN_WORDS.relayCardTitle }),
      ).toBeNull();
      expect(screen.getByText(KAPPA_TAU)).toBeInTheDocument();
    });
  });

  describe('the search\'s place ("Typing moves the search card around as results change")', () => {
    it("sits in the page's head, outside what scrolls, with the results under it", async () => {
      render(<FindChapter />);
      await type();
      const head = searchBox().closest("header");
      expect(head).not.toBeNull();
      expect(
        within(head!).getByRole("heading", { name: WORDS.title }),
      ).toBeInTheDocument();
      // The head never scrolls; the results are in the part that does.
      expect(head!.className).toContain("fr:overflow-hidden");
      const scrolls = screen
        .getByTestId("find-results")
        .closest(".fr\\:overflow-y-auto");
      expect(scrolls).not.toBeNull();
      expect(scrolls!.contains(searchBox())).toBe(false);
      expect(head!.contains(scrolls)).toBe(false);
      expect(
        head!.compareDocumentPosition(scrolls!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("is the same mounted field, drawn the same, while an answer is out, when it arrives and while the next loads", async () => {
      state.searchPending = true;
      const { rerender } = render(<FindChapter />);
      await type("Kap");
      const field = searchBox();
      const head = field.closest("header")!;
      const drawn = head.className;
      const box = field.parentElement!.className;

      state.searchPending = false;
      rerender(<FindChapter />);
      expect(screen.getByTestId("find-results")).toBeInTheDocument();
      expect(searchBox()).toBe(field);

      state.searchStale = true;
      rerender(<FindChapter />);
      await userEvent.type(field, "pa");
      expect(searchBox()).toBe(field);
      expect(field).toHaveFocus();
      expect(field).toHaveValue("Kappa");

      state.rows = [];
      state.searchStale = false;
      rerender(<FindChapter />);
      expect(screen.getByTestId("find-nothing")).toBeInTheDocument();
      expect(searchBox()).toBe(field);
      expect(head.isConnected).toBe(true);
      expect(head.className).toBe(drawn);
      expect(field.parentElement!.className).toBe(box);
    });
  });

  // The page is two of the funnel's steps: arriving is the way in, and
  // searching is finding the chapter. Add your chapter is describing it.
  describe("the start funnel (#8874)", () => {
    // A router for the page's links to follow, as the app's own gives them:
    // without one a link is the browser's to follow, which jsdom can't.
    const followed = vi.fn();
    const links = { push: followed, prefetch: async () => undefined };
    const funnelled = () => {
      const funnel = fakeStartFunnel();
      const page = () => (
        <RouterContext.Provider value={links as never}>
          <FrappClientProvider client={funnel.client}>
            <FindChapter />
          </FrappClientProvider>
        </RouterContext.Provider>
      );
      const { rerender } = render(page());
      return { ...funnel, rerender: () => rerender(page()) };
    };
    const arrived = [
      "start-choose-way-in",
      { outcome: "reached", has_chapter: false },
    ];
    const refused = [
      "start-choose-way-in",
      { outcome: "failed", reason: "wrong_link", has_chapter: false },
    ];
    const went = (way: string, has_chapter = false) => [
      "start-choose-way-in",
      { outcome: "finished", way, has_chapter },
    ];
    const reached = (step: string) => [`start-${step}`, { outcome: "reached" }];
    const finished = (step: string) => [
      `start-${step}`,
      { outcome: "finished" },
    ];
    const picked = (how: string) => [
      "start-find-chapter",
      { outcome: "finished", how },
    ];
    const onFrapp = [
      "start-find-chapter",
      { outcome: "failed", reason: "already_on_frapp" },
    ];
    // Nothing typed, picked or read may leave the device.
    const words = /kappa|tau|gamma|alpha|cyprus|rhodes|cru|rusty|casey|zeta/i;
    const paste = async (link: string) => {
      const box = screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel });
      await userEvent.clear(box);
      await userEvent.type(box, link);
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.pasteOpen }),
      );
    };

    it("counts arriving once the page is read, and once however often it draws", () => {
      state.chapters = { ...state.chapters, data: undefined, isPending: true };
      const funnel = funnelled();
      expect(funnel.events()).toEqual([]);

      state.chapters = { ...state.chapters, data: [], isPending: false };
      funnel.rerender();
      funnel.rerender();
      expect(funnel.events()).toEqual([arrived]);
    });

    it("counts an invite taken, never whose or where", async () => {
      state.offers = { data: [INVITE], isPending: false, isError: false };
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
      );
      expect(funnel.events()).toEqual([arrived, went("invite")]);
      expect(funnel.sent()).not.toMatch(/tok-9|ch-zbz/);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts Start a council as it leaves the page", async () => {
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("link", { name: START_COUNCIL_ENTRY.action }),
      );
      expect(followed).toHaveBeenCalledWith(
        "/start-council",
        expect.anything(),
      );
      expect(funnel.events()).toEqual([arrived, went("start-council")]);
    });

    it("counts a pasted link when it opens and when it is refused, not the box", async () => {
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.pasteLink }),
      );
      await paste("https://example.com/rusty");
      expect(funnel.events()).toEqual([arrived, refused]);

      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([arrived, refused, went("paste-link")]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("says a member here for another chapter already has one", () => {
      state.chapters = {
        ...state.chapters,
        data: [{ chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } }],
      };
      const funnel = funnelled();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "reached", has_chapter: true }],
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts nothing for a member on the way past to their chapter", () => {
      state.params = new URLSearchParams("from=sign-in");
      state.chapters = {
        ...state.chapters,
        data: [{ chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } }],
      };
      expect(funnelled().events()).toEqual([]);
    });

    it("counts a failed read of their chapters once, with the reason, and no arrival at ways in it can't offer", () => {
      state.chapters = {
        ...state.chapters,
        data: undefined,
        isError: true,
        error: { statusCode: 503, message: "Casey's chapters" },
      };
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "failed", reason: "server" }],
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("sends nothing before the session is known to be signed in", () => {
      state.session = "checking";
      expect(funnelled().events()).toEqual([]);
    });

    it("counts the search as reached once enough is typed to ask, however much more is", async () => {
      const funnel = funnelled();
      await type("K");
      expect(funnel.events()).toEqual([arrived]);
      await type("appa Tau");
      await userEvent.clear(searchBox());
      await type("Kappa");
      expect(funnel.events()).toEqual([arrived, reached("find-chapter")]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts a listed chapter's Start as the way in taken and the chapter found, and sends none of its words", async () => {
      const funnel = funnelled();
      await type();
      await userEvent.click(screen.getByText(WORDS.start));
      expect(state.push).toHaveBeenCalledWith("/found");
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        went("start-chapter"),
        picked("directory"),
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts a chapter added by hand as its own step, finished at Continue", async () => {
      state.rows = [];
      const funnel = funnelled();
      await type("Kappa Tau Gamma");
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.add("Kappa Tau Gamma") }),
      );
      const added = [
        arrived,
        reached("find-chapter"),
        went("start-chapter"),
        picked("by-hand"),
        reached("describe-chapter"),
      ];
      expect(funnel.events()).toEqual(added);

      await userEvent.type(
        screen.getByRole("textbox", { name: WORDS.school }),
        "Cyprus-Rhodes University",
      );
      await userEvent.click(
        screen.getByRole("button", {
          name: `${WORDS.kind} ${WORDS.kindExample}`,
        }),
      );
      await userEvent.click(
        screen.getByRole("option", { name: ARCHETYPES.ifc.label }),
      );
      await userEvent.click(screen.getByRole("button", { name: WORDS.next }));
      expect(state.push).toHaveBeenCalledWith("/found");
      expect(funnel.events()).toEqual([...added, finished("describe-chapter")]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts Back from Add your chapter as at the search again, not at the ways in again", async () => {
      state.rows = [];
      const funnel = funnelled();
      await type("Kappa Tau");
      await userEvent.click(
        screen.getByRole("button", { name: WORDS.add("Kappa Tau") }),
      );
      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      await screen.findByRole("heading", { name: WORDS.title });
      expect(funnel.events().slice(-2)).toEqual([
        reached("describe-chapter"),
        reached("find-chapter"),
      ]);
      expect(
        funnel.events().filter(([name]) => name === "start-choose-way-in"),
      ).toEqual([arrived, went("start-chapter")]);
    });

    it("back from the founder's colour step on the form, counts the form, and the ways in only once Back shows them", async () => {
      holdFoundingChoice(
        choiceByHand({
          org: "Kappa Tau Gamma",
          chapter: "Eta Tau",
          school: "Cyprus-Rhodes University",
          archetype: "ifc",
        }),
      );
      state.params = new URLSearchParams("q=kappa+tau&add=1");
      window.history.replaceState(null, "", "/join?q=kappa+tau&add=1");
      state.rows = [];
      const funnel = funnelled();
      expect(funnel.events()).toEqual([reached("describe-chapter")]);

      await userEvent.click(screen.getByRole("button", { name: WORDS.back }));
      await screen.findByRole("heading", { name: WORDS.title });
      expect(funnel.events()).toEqual([
        reached("describe-chapter"),
        arrived,
        reached("find-chapter"),
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts a searched chapter already on Frapp as a stop, and the link pasted from its card as a way in", async () => {
      state.rows = [row({ on_frapp: true })];
      const funnel = funnelled();
      await type();
      await userEvent.click(screen.getByRole("button", { name: KAPPA_TAU }));
      await userEvent.click(
        within(screen.getByRole("dialog", { name: KAPPA_TAU })).getByRole(
          "button",
          { name: WORDS.pasteLink },
        ),
      );
      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        onFrapp,
        went("paste-link"),
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });

    it("counts no stop for a chapter at their school: nobody searched for it", async () => {
      state.school = { data: [OMEGA_CHI], isPending: false, isError: false };
      const funnel = funnelled();
      await userEvent.click(
        screen.getByRole("button", { name: /Omega Chi Delta/ }),
      );
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(funnel.events()).toEqual([arrived]);
    });

    it("counts a search that fails once, not once a render", async () => {
      state.searchError = true;
      const funnel = funnelled();
      await type();
      funnel.rerender();
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        ["start-find-chapter", { outcome: "failed", reason: "server" }],
      ]);
      expect(funnel.sent()).not.toMatch(words);
    });
  });
});
