import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  session: {} as Record<string, unknown>,
  recheck: vi.fn(),
  chapters: undefined as unknown,
  offers: undefined as unknown,
  councils: undefined as unknown,
  search: undefined as unknown,
  asked: vi.fn(),
  schools: undefined as unknown,
  view: null as unknown,
  replace: vi.fn(),
  push: vi.fn(),
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace, push: state.push }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePendingInvites: () => state.offers,
}));
vi.mock("@repo/hooks/council-chapter-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWaitingCouncilInvites: () => state.councils,
}));
vi.mock("@repo/hooks/use-schools", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMySchoolChapters: () => ({ data: [] }),
  useSchoolSearch: () => state.schools,
}));
vi.mock("@repo/hooks/use-chapter-directory", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterDirectorySearch: (
    query: string,
    options?: { enabled?: boolean },
  ) => {
    if (options?.enabled !== false) state.asked(query);
    return state.search;
  },
}));
vi.mock("@repo/hooks/use-start-funnel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useStartFunnel: () => () => true,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDeleteAccount: () => ({ mutateAsync: state.deleteAccount }),
}));
vi.mock("@/lib/auth/session", () => ({ signOutCurrentSession: state.signOut }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("../use-start-session", () => ({
  useStartSession: () => ({ ...state.session, recheck: state.recheck }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import {
  choiceFromDirectoryRow,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { timing } from "@repo/theme/tokens";
import {
  DELETE_ACCOUNT_WORDS,
  ERROR_CARD_WORDS,
  mintJoinUrl,
  PRODUCTION_APP_ORIGIN,
  START_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { HOME_PATH } from "../../routes";
import { FindPage } from "./find-page";

const FIRST_ASK = {
  data: undefined as unknown,
  isPending: true,
  isError: false,
  isPlaceholderData: false,
  error: null as unknown,
  refetch: vi.fn(async () => undefined),
};
const answer = (rows: unknown[]) => ({
  ...FIRST_ASK,
  data: rows,
  isPending: false,
});
const failed = () => ({
  ...FIRST_ASK,
  isPending: false,
  isError: true,
  error: { status: 500 },
  refetch: vi.fn(async () => undefined),
});
const read = (data: unknown, error: unknown = null) => ({
  data,
  isPending: data === undefined && error === null,
  isError: error !== null,
  isFetching: false,
  error,
  refetch: vi.fn(async () => undefined),
});

/* Made up, from the TV show Greek. */
const KTG = "Kappa Tau Gamma";
const NEW = {
  id: "dir-ec",
  org_letters: "KTG",
  org_name: KTG,
  archetype: "ifc",
  chapter_designation: "Epsilon Chi",
  university: "Cyprus-Rhodes University",
  university_short: "CRU",
  founded_year: 1920,
  default_colors: null,
  website: null,
  on_frapp: false,
};
const NEW_ROW = `${KTG}, Epsilon Chi · Cyprus-Rhodes University, ${START_WORDS.notOnFrapp}`;
const ON = {
  ...NEW,
  id: "dir-zeta",
  chapter_designation: "Zeta",
  university: "Lakeview College",
  on_frapp: true,
};
const ON_ROW = `${KTG}, Zeta · Lakeview College, ${START_WORDS.onFrapp}`;
const INVITE = {
  token: "tok-north",
  chapter_id: "ch-north",
  chapter_name: KTG,
  invited_by: "Rusty",
};
const INVITE_ROW = `${KTG}, ${START_WORDS.inviteFrom("Rusty")}`;
/** Two of the schools on Frapp's own list. */
const CRU = {
  id: "s-cru",
  name: "Cyprus-Rhodes University",
  short_name: "CRU",
};
const CYPHER = {
  id: "s-cypher",
  name: "Cypher College",
  short_name: "Cypher College",
};
const CRU_ROW = "Cyprus-Rhodes University, CRU";
const TOKEN = "Abc123Abc123Abc123Abc123Abc12345";
const EMAIL = "casey@cru.edu";

const queries = new QueryClient();
const open = () =>
  render(<FindPage />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    ),
  });
const button = (name: string) => screen.queryByRole("button", { name });
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const title = () => screen.queryByRole("heading")?.textContent ?? null;
const search = () =>
  screen.getByRole<HTMLInputElement>("searchbox", {
    name: START_WORDS.findTitle,
  });
const field = (name: string) =>
  screen.getByRole<HTMLInputElement>("textbox", { name });
/** Types into the search, and waits until the directory has been asked. */
async function look(words: string) {
  await userEvent.type(search(), words);
  await waitFor(() => expect(state.asked).toHaveBeenCalledWith(words));
}
/** The line Enter takes, as a screen reader is told of it. */
const lit = (from: HTMLElement = search()) => {
  const id = from.getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
};
const windowIs = (width: number, height: number) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
};
const signedIn = (email = EMAIL) => ({
  state: "signed-in",
  userId: "u-casey",
  email,
  asking: false,
});
const signedOut = {
  state: "signed-out",
  userId: null,
  email: null,
  asking: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/join");
  windowIs(1440, 900);
  Object.assign(state, {
    params: new URLSearchParams(),
    session: signedIn(),
    chapters: read([]),
    offers: read([]),
    councils: read([]),
    search: answer([]),
    schools: answer([]),
  });
  state.signOut.mockReset().mockResolvedValue(undefined);
  state.deleteAccount.mockReset().mockResolvedValue(undefined);
  holdFoundingChoice(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  holdFoundingChoice(null);
});

/**
 * Finding a chapter on the web. Which step comes when, what the search says
 * and what is recorded is `use-find-flow.spec.tsx`'s: here is that each is
 * drawn and wired, and what only a browser has: the keys, a reload, the
 * browser's own Back, and an address someone was sent.
 */
describe("finding your chapter on the web", () => {
  describe("before it is known who it is for", () => {
    it("is only the room, with the way out", () => {
      state.chapters = read(undefined);
      open();
      expect(title()).toBeNull();
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(button(START_WORDS.menu)).toBeInTheDocument();
    });

    it("says the chapters didn't load, reads them again, and keeps the way out", async () => {
      const failing = read(undefined, { status: 500 });
      state.chapters = failing;
      open();
      expect(title()).toBe(ERROR_CARD_WORDS.title);
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(button(START_WORDS.menu)).toBeInTheDocument();
      await press(START_WORDS.tryAgain);
      expect(failing.refetch).toHaveBeenCalledTimes(1);
    });

    it("says so when the session couldn't be asked, and asks again", async () => {
      state.session = { ...signedOut, state: "failed" };
      open();
      expect(title()).toBe(ERROR_CARD_WORDS.title);
      await press(START_WORDS.tryAgain);
      expect(state.recheck).toHaveBeenCalledTimes(1);
      expect(state.replace).not.toHaveBeenCalled();
    });

    it("goes to sign-in once the session has ended, and back here from it", () => {
      state.session = signedOut;
      open();
      expect(state.replace).toHaveBeenCalledWith("/sign-in?redirectTo=%2Fjoin");
      expect(title()).toBeNull();
    });
  });

  it("at rest has the search with the cursor in it, two other ways in, and whose account it is", () => {
    open();
    expect(title()).toBe(START_WORDS.findTitle);
    expect(search()).toHaveFocus();
    expect(search().placeholder).toBe(START_WORDS.search);
    for (const way of [
      START_WORDS.haveLink,
      START_WORDS.startCouncil,
      START_WORDS.otherSignIn,
    ]) {
      expect(button(way)).toBeInTheDocument();
    }
    expect(screen.getByText(START_WORDS.signedInAs(EMAIL))).toBeInTheDocument();
    expect(state.view).toMatchObject({ place: "room" });
  });

  it("leaves a phone's keyboard down until the search is tapped", () => {
    windowIs(390, 844);
    open();
    expect(search()).not.toHaveFocus();
  });

  it("Start a council opens its page on this site (#5933)", async () => {
    open();
    await press(START_WORDS.startCouncil);
    expect(state.push).toHaveBeenCalledWith("/start-council");
  });

  describe("the search", () => {
    it("lists what it found under the field, which stays put, with Add last", async () => {
      state.search = answer([NEW, ON]);
      open();
      const before = search();
      await look("Kappa");
      expect(search()).toBe(before);
      expect(before).toHaveFocus();
      expect(title()).toBe(START_WORDS.findTitle);
      const rows = [NEW_ROW, ON_ROW, START_WORDS.add("Kappa")].map((name) =>
        button(name)!,
      );
      expect(rows.every(Boolean)).toBe(true);
      expect(
        rows[1]!.compareDocumentPosition(rows[2]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        screen.getByText(START_WORDS.foundCount(2)).closest("[role=status]"),
      ).not.toBeNull();
    });

    it("stands in for the title over a phone's field", async () => {
      windowIs(390, 844);
      state.search = answer([NEW]);
      open();
      await look("Kappa");
      expect(title()).toBeNull();
      expect(button(NEW_ROW)).toBeInTheDocument();
    });

    it("draws row-shaped bars before the first answer, with Add under them", async () => {
      state.search = FIRST_ASK;
      open();
      await look("Kappa");
      expect(screen.getByLabelText(START_WORDS.searching)).toBeInTheDocument();
      expect(screen.queryByText(START_WORDS.noMatch)).toBeNull();
      expect(button(START_WORDS.add("Kappa"))).toBeInTheDocument();
    });

    it("keeps an answer to what was typed before as it is, and hides one that found nothing", async () => {
      state.search = answer([NEW]);
      open();
      await look("Kappa");
      const results = () => screen.getByTestId("find-results");
      await waitFor(() =>
        expect(results()).toHaveAttribute("aria-busy", "false"),
      );
      await userEvent.type(search(), " T");
      expect(results()).toHaveAttribute("aria-busy", "true");
      expect(results().className).not.toContain("opacity");
      // Nothing is lit in an answer to something else.
      expect(lit()).toBeNull();

      state.search = answer([]);
      await userEvent.clear(search());
      await look("Zeta");
      const nothing = () => screen.getByTestId("find-nothing");
      await waitFor(() => expect(nothing()).not.toHaveClass("fr:invisible"));
      await userEvent.type(search(), " B");
      expect(nothing()).toHaveClass("fr:invisible");
    });

    it("says it when the search fails, and asks again with the cursor back in the field", async () => {
      const failing = failed();
      state.search = failing;
      open();
      await look("Kappa");
      expect(screen.getByRole("alert")).toHaveTextContent(
        START_WORDS.searchFailed,
      );
      expect(button(START_WORDS.add("Kappa"))).toBeInTheDocument();
      await press(START_WORDS.tryAgain);
      expect(failing.refetch).toHaveBeenCalledTimes(1);
      expect(search()).toHaveFocus();
    });

    it("moves by the arrows, takes the lit line with Enter, and clears with Escape", async () => {
      state.search = answer([ON, NEW]);
      open();
      await look("Kappa");
      await waitFor(() => expect(lit()).toBe(ON_ROW));
      await userEvent.keyboard("{ArrowUp}");
      expect(lit()).toBe(ON_ROW);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
      expect(lit()).toBe(START_WORDS.add("Kappa"));
      await userEvent.keyboard("{ArrowUp}");
      expect(lit()).toBe(NEW_ROW);
      await userEvent.keyboard("{Escape}");
      expect(search()).toHaveValue("");
      expect(search()).toHaveFocus();
      expect(button(NEW_ROW)).toBeNull();

      await look("Kappa");
      await waitFor(() => expect(lit()).toBe(ON_ROW));
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("lights nothing on a phone, where Enter only puts the keyboard away", async () => {
      windowIs(390, 844);
      state.search = answer([NEW]);
      open();
      await look("Kappa");
      expect(lit()).toBeNull();
      await userEvent.keyboard("{Enter}");
      expect(state.push).not.toHaveBeenCalled();
    });
  });

  describe("a link that names a chapter", () => {
    beforeEach(() => {
      state.params = new URLSearchParams({ chapter: "  Kappa   Tau Gamma " });
      state.search = answer([NEW]);
    });

    it("opens on that search", () => {
      open();
      expect(search()).toHaveValue(KTG);
      expect(button(NEW_ROW)).toBeInTheDocument();
    });

    it("still has it after signing in", () => {
      state.session = signedOut;
      open();
      const [[to]] = state.replace.mock.calls as [[string]];
      const back = new URL(to, "http://localhost").searchParams.get(
        "redirectTo",
      )!;
      expect(
        new URL(back, "http://localhost").searchParams.get("chapter"),
      ).toBe(KTG);
    });
  });

  it("Set up holds the chapter and opens starting it", async () => {
    state.search = answer([NEW]);
    open();
    await look("Kappa");
    await press(NEW_ROW);
    expect(heldFoundingChoice()).toEqual(
      choiceFromDirectoryRow(NEW as never, null),
    );
    expect(state.push).toHaveBeenCalledWith("/found");
  });

  it("a chapter on Frapp shows its own house, and leads to an invite link", async () => {
    state.search = answer([ON]);
    open();
    await look("Kappa");
    await press(ON_ROW);
    expect(state.view).toMatchObject({ place: "street", letters: "KTG" });
    expect(title()).toBe(START_WORDS.alreadyOn(KTG));
    expect(
      screen.getByText(START_WORDS.alreadyIn(KTG), { exact: false }),
    ).toBeVisible();
    expect(state.push).not.toHaveBeenCalled();
    await press(START_WORDS.pasteLink);
    expect(field(START_WORDS.linkLabel)).toHaveFocus();
  });

  describe("an invite link", () => {
    const paste = async (link: string) => {
      open();
      await press(START_WORDS.haveLink);
      await userEvent.type(field(START_WORDS.linkLabel), `${link}{Enter}`);
    };

    it("opens the invite's own house, from a whole message too", async () => {
      await paste(
        `Join us: ${mintJoinUrl(PRODUCTION_APP_ORIGIN, TOKEN)} see you there`,
      );
      expect(state.push).toHaveBeenCalledWith(`/join?token=${TOKEN}`);
    });

    it("refuses anything else under the field, until it is typed in again", async () => {
      await paste("our group chat");
      expect(state.push).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(START_WORDS.badLink);
      expect(field(START_WORDS.linkLabel)).toHaveAccessibleDescription(
        START_WORDS.badLink,
      );
      await userEvent.type(field(START_WORDS.linkLabel), "!");
      expect(screen.queryByText(START_WORDS.badLink)).toBeNull();
    });
  });

  describe("adding one by hand", () => {
    const toKind = async () => {
      await look("kappa tau gamma");
      await press(START_WORDS.add(KTG));
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(field(START_WORDS.chapter)).toHaveFocus());
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(field(START_WORDS.school)).toHaveFocus());
      await userEvent.type(
        field(START_WORDS.school),
        "Cyprus-Rhodes University{Enter}",
      );
      await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
    };

    it("asks one thing at a time, each with the cursor in it, then the kind with a press", async () => {
      open();
      await look("kappa tau gamma");
      await press(START_WORDS.add(KTG));
      expect(field(START_WORDS.organization)).toHaveFocus();
      expect(field(START_WORDS.organization)).toHaveValue(KTG);
      await press(START_WORDS.next);
      expect(field(START_WORDS.chapter)).toHaveFocus();
      expect(field(START_WORDS.chapter).placeholder).toBe(
        START_WORDS.chapterHint,
      );
      await userEvent.keyboard("{Enter}");
      expect(field(START_WORDS.school)).toHaveFocus();

      // Held, and it says why.
      await userEvent.keyboard("{Enter}");
      expect(field(START_WORDS.school)).toBeInTheDocument();
      expect(
        screen.getAllByText(START_WORDS.needed(START_WORDS.school)),
      ).not.toHaveLength(0);
      await userEvent.type(
        field(START_WORDS.school),
        "Cyprus-Rhodes University{Enter}",
      );
      await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
      // The last field is on its way out: the keyboard starts at this step.
      expect(screen.getByRole("main")).toHaveFocus();
      await press(START_WORDS.kinds.ifc);
      expect(heldFoundingChoice()).toMatchObject({
        archetype: "ifc",
        directoryId: null,
      });
      expect(state.push).toHaveBeenCalledWith("/found");
    });

    it("never takes a second Enter for the next step's", async () => {
      open();
      await look("kappa");
      await press(START_WORDS.add("Kappa"));
      const leaving = field(START_WORDS.organization);
      await userEvent.keyboard("{Enter}");
      act(() => leaving.focus());
      await userEvent.keyboard("{Enter}");
      expect(field(START_WORDS.chapter)).toBeInTheDocument();
      expect(
        screen.queryByRole("textbox", { name: START_WORDS.school }),
      ).toBeNull();
    });

    it("the browser's own Back goes one step back", async () => {
      open();
      await look("Kappa");
      await press(START_WORDS.add("Kappa"));
      const moved = new Promise((done) =>
        window.addEventListener("popstate", done, { once: true }),
      );
      await act(async () => {
        window.history.back();
        await moved;
      });
      await waitFor(() => expect(search()).toHaveValue("Kappa"));
      expect(button(START_WORDS.back)).toBeNull();
    });

    describe("its school", () => {
      const school = () => field(START_WORDS.school);
      const listed = () => screen.queryByTestId("find-schools");
      /** At the school, with the two before it answered. */
      const atSchool = async () => {
        open();
        await look("kappa tau gamma");
        await press(START_WORDS.add(KTG));
        await userEvent.keyboard("{Enter}");
        await waitFor(() => expect(field(START_WORDS.chapter)).toHaveFocus());
        await userEvent.keyboard("{Enter}");
        await waitFor(() => expect(school()).toHaveFocus());
      };
      /** Types, and waits until its answer is up. */
      const type = async (words: string) => {
        await userEvent.type(school(), words);
        await waitFor(() =>
          expect(listed()).toHaveAttribute("aria-busy", "false"),
        );
      };

      it("is offered while it is typed, and a press goes on with it", async () => {
        state.schools = answer([CRU, CYPHER]);
        await atSchool();
        expect(listed()).toBeNull();
        await type("Cyp");
        expect(
          within(listed()!)
            .getAllByRole("button")
            .map((row) => row.getAttribute("aria-label")),
        ).toEqual([CRU_ROW, "Cypher College"]);
        expect(screen.getByText(START_WORDS.schoolCount(2))).toBeVisible();
        expect(school()).toHaveFocus();

        await press(CRU_ROW);
        await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
        expect(state.view).toMatchObject({
          school: "Cyprus-Rhodes University",
        });
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()?.schoolId).toBe("s-cru");
      });

      it.each([
        ["a computer", 1280, 800],
        ["a phone", 390, 844],
      ])(
        "keeps what was typed at Enter on %s, unless it is one's whole name",
        async (_, width, height) => {
          windowIs(width, height);
          state.schools = answer([CYPHER, CRU]);
          for (const [typed, schoolId] of [
            ["Cypher", null],
            ["cypher college", CYPHER.id],
          ] as const) {
            await atSchool();
            await type(typed);
            expect(lit(school())).toBeNull();
            await userEvent.keyboard("{Enter}");
            await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
            await press(START_WORDS.kinds.ifc);
            expect(heldFoundingChoice()).toMatchObject({
              identity: { university: schoolId ? CYPHER.name : typed },
              schoolId,
            });
            cleanup();
            window.sessionStorage.clear();
          }
        },
      );

      it("moves by the arrows, and Enter takes the lit line", async () => {
        state.schools = answer([CYPHER, CRU]);
        await atSchool();
        await type("Cyp");
        await userEvent.keyboard("{ArrowDown}");
        expect(lit(school())).toBe("Cypher College");
        await userEvent.keyboard("{ArrowDown}{ArrowDown}");
        expect(lit(school())).toBe(CRU_ROW);
        await userEvent.keyboard("{Enter}");
        await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()?.schoolId).toBe("s-cru");
      });

      it("is put away by Escape, which leaves what was typed for Next", async () => {
        state.schools = answer([CYPHER]);
        await atSchool();
        await type("Cypher");
        await userEvent.keyboard("{Escape}");
        expect(listed()).toBeNull();
        expect(school()).toHaveValue("Cypher");
        expect(school()).toHaveFocus();
        // More typing asks again.
        await type(" C");
        await userEvent.keyboard("{Escape}{Enter}");
        await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()).toMatchObject({
          identity: { university: "Cypher C" },
          schoolId: null,
        });
      });

      it("is put away on leaving the field, off the Next it lay over", async () => {
        state.schools = answer([CYPHER]);
        await atSchool();
        await type("Cyp");
        await userEvent.click(document.body);
        expect(listed()).toBeNull();
        await userEvent.click(school());
        expect(listed()).toBeInTheDocument();
      });

      it("says nothing of none by that name, or of a search that failed", async () => {
        for (const none of [answer([]), failed()]) {
          state.schools = none;
          await atSchool();
          await userEvent.type(school(), "Zzyzx College");
          expect(listed()).toBeNull();
          expect(screen.queryByText(START_WORDS.noMatch)).toBeNull();
          expect(button(ERROR_CARD_WORDS.retry)).toBeNull();
          await press(START_WORDS.next);
          await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
          cleanup();
          window.sessionStorage.clear();
        }
      });

      it("is still the one that was picked after a reload", async () => {
        state.schools = answer([CRU]);
        await atSchool();
        await type("Cyp");
        await userEvent.keyboard("{ArrowDown}{Enter}");
        await waitFor(() => expect(title()).toBe(START_WORDS.kindTitle));
        cleanup();
        state.schools = answer([]);
        open();
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()?.schoolId).toBe("s-cru");
      });
    });

    it("a reload in the middle finds the step, and what was typed on the way", async () => {
      const { unmount } = open();
      await toKind();
      unmount();
      open();
      expect(title()).toBe(START_WORDS.kindTitle);
      await press(START_WORDS.back);
      expect(field(START_WORDS.school)).toHaveValue("Cyprus-Rhodes University");
    });
  });

  describe("invites waiting for the account", () => {
    it("are over the search, which leaves them the cursor, each opening its own house", async () => {
      state.offers = read([
        INVITE,
        { ...INVITE, token: "tok-2", chapter_id: "ch-2", invited_by: null },
      ]);
      open();
      expect(search()).not.toHaveFocus();
      expect(
        button(`${KTG}, ${START_WORDS.inviteFrom(null)}`),
      ).toBeInTheDocument();
      // The field never moves on a computer, so they stay while it is used.
      await look("Kappa");
      await press(INVITE_ROW);
      expect(state.push).toHaveBeenCalledWith("/join?token=tok-north");
    });

    it("have a council's with them, which starts the chapter it names (#9071)", async () => {
      state.councils = read([
        { id: "ci-1", council_name: "Cyprus-Rhodes IFC", chapter: NEW },
      ]);
      open();
      await press(
        `${KTG} · Epsilon Chi, ${START_WORDS.inviteFrom("Cyprus-Rhodes IFC")}`,
      );
      expect(state.push).toHaveBeenCalledWith("/found");
      expect(heldFoundingChoice()).toMatchObject({ directoryId: NEW.id });
    });

    it("give their room to the results on a phone", async () => {
      windowIs(390, 844);
      state.offers = read([INVITE]);
      open();
      expect(button(INVITE_ROW)).toBeInTheDocument();
      await look("Kappa");
      expect(button(INVITE_ROW)).toBeNull();
    });
  });

  describe("the ways out of the account", () => {
    const openMenu = async () => {
      open();
      await press(START_WORDS.menu);
      return within(await screen.findByRole("menu"));
    };

    it("are both in the corner's menu, Sign out with whose it is", async () => {
      const menu = await openMenu();
      const [out, gone] = menu.getAllByRole("menuitem");
      expect(out).toHaveTextContent(START_WORDS.signOut);
      expect(out).toHaveTextContent(EMAIL);
      expect(gone).toHaveTextContent(START_WORDS.deleteAccount);
    });

    it("another sign-in signs out", async () => {
      open();
      await press(START_WORDS.otherSignIn);
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });

    it("says so when signing out fails, and Try again signs out again", async () => {
      state.signOut.mockRejectedValueOnce(new Error("offline"));
      const menu = await openMenu();
      await userEvent.click(menu.getByText(START_WORDS.signOut));
      await waitFor(() =>
        expect(state.toast).toHaveBeenCalledWith(
          expect.objectContaining({ line: TERMS_PROMPT_COPY.signOutFailed }),
        ),
      );
      state.signOut.mockReturnValueOnce(new Promise(() => {}));
      await act(async () => state.toast.mock.calls[0]![0].retry());
      expect(state.signOut).toHaveBeenCalledTimes(2);
    });

    it("Delete account asks first, and asks again after one that failed", async () => {
      state.deleteAccount.mockRejectedValueOnce(new Error("offline"));
      const menu = await openMenu();
      await userEvent.click(menu.getByText(START_WORDS.deleteAccount));
      expect(state.deleteAccount).not.toHaveBeenCalled();
      const question = await screen.findByRole("dialog");
      await userEvent.click(
        within(question).getByRole("button", {
          name: DELETE_ACCOUNT_WORDS.confirm,
        }),
      );
      await waitFor(() => expect(state.toast).toHaveBeenCalled());
      expect(state.deleteAccount).toHaveBeenCalledTimes(1);
      await act(async () => state.toast.mock.calls[0]![0].retry());
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
      expect(state.deleteAccount).toHaveBeenCalledTimes(1);
    });
  });

  it("an address Apple made up says so first, with another sign-in beside it (#5775)", async () => {
    state.session = signedIn("x7@privaterelay.appleid.com");
    open();
    expect(screen.getByText(START_WORDS.relay)).toBeInTheDocument();
    // Offered once: not again under the search.
    expect(
      screen.getAllByRole("button", { name: START_WORDS.otherSignIn }),
    ).toHaveLength(1);
    await press(START_WORDS.otherSignIn);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("a member here for a second chapter has the paste, their invites and the way back", async () => {
    state.chapters = read([{ chapter_id: "c-1" }]);
    state.offers = read([INVITE]);
    open();
    expect(title()).toBe(START_WORDS.joinAnother);
    expect(field(START_WORDS.linkLabel)).toBeInTheDocument();
    expect(button(INVITE_ROW)).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(button(START_WORDS.startCouncil)).toBeNull();
    await press(START_WORDS.back);
    expect(state.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("finds the search as it was left, coming back from starting a chapter; another account doesn't", async () => {
    state.search = answer([NEW]);
    const { unmount } = open();
    await look("Kappa");
    await press(NEW_ROW);
    unmount();
    const again = open();
    expect(search()).toHaveValue("Kappa");
    expect(button(NEW_ROW)).toBeInTheDocument();

    again.unmount();
    state.session = { ...signedIn(), userId: "u-rebecca" };
    open();
    expect(search()).toHaveValue("");
  });

  it("says a search that takes too long isn't working", async () => {
    state.search = FIRST_ASK;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.type(search(), "Kappa");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(
        timing.searchDebounce + timing.searchSlow,
      );
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      START_WORDS.searchFailed,
    );
  });
});
