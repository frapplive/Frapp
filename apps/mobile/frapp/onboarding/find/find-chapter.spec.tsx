import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ExpoRouter from "expo-router";
import { useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import * as WebBrowser from "expo-web-browser";
import { BackHandler } from "react-native";

type Read = {
  data: unknown;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};
type Search = {
  data: unknown[] | undefined;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  error?: unknown;
  refetch?: () => Promise<unknown>;
};

const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  testLab: false,
  email: "jordan@state.edu" as string | null,
  chapters: undefined as unknown,
  offers: undefined as unknown,
  school: undefined as unknown,
  /** What the school's read was last asked with. */
  schoolAsked: [] as ({ enabled?: boolean } | undefined)[],
  search: undefined as unknown,
  /** Every query the directory was asked, in order. */
  asked: [] as string[],
  signOut: vi.fn(async () => undefined),
  deleteAccount: vi.fn(async () => undefined),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useListChapters: () => state.chapters,
    usePendingInvites: () => state.offers,
    useMySchoolChapters: (options?: { enabled?: boolean }) => {
      state.schoolAsked.push(options);
      return state.school;
    },
    // As the real one: too short a query is never asked, and reads as a
    // query still waiting for its first answer.
    useChapterDirectorySearch: (query: string) => {
      if (query.trim().length < actual.DIRECTORY_MIN_QUERY_LENGTH) {
        return {
          data: undefined,
          isPending: true,
          isError: false,
          isFetching: false,
          isPlaceholderData: false,
        };
      }
      if (state.asked.at(-1) !== query) state.asked.push(query);
      return state.search;
    },
    useDeleteAccount: () => ({
      mutateAsync: state.deleteAccount,
      isPending: false,
    }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    userId: "u-jordan",
    email: state.email,
    signOut: state.signOut,
  }),
}));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => state.testLab }));
vi.mock("../../chat/system-avatar", () => ({ systemAvatar: () => 1 }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import {
  ACCOUNT_PAGE_WORDS,
  FrappClientProvider,
  SIGN_IN_WORDS,
} from "@repo/hooks";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  directoryRowTitle,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import {
  CONTROL_WORDS,
  DELETE_ACCOUNT_WORDS,
  ERROR_CARD_WORDS,
  FIND_CHAPTER_WORDS,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import {
  peekRememberedInviteToken,
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { flatStyle } from "@/test/flat-style";
import { pressByLabel } from "@/test/press-by-label";
import { screenText, textHeadings } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { HOME_PATH } from "../../shell/places";
import { opacity, timing } from "../../theme";
import { MoreMenu } from "../../ui/menu";
import { FrappUi } from "../../ui/provider";
import { Row } from "../../ui/row";
import { SkeletonRow } from "../../ui/states";
import { FindChapter, startCouncilUrl } from "./find-chapter";

const read = (data: unknown, error: unknown = null): Read => ({
  data,
  isPending: data === undefined && error === null,
  isError: error !== null,
  isFetching: false,
  error,
  refetch: vi.fn(async () => undefined),
});
/** The directory's answer for what is typed. */
const answer = (rows: unknown[]): Search => ({
  data: rows,
  isPending: false,
  isError: false,
  isFetching: false,
  isPlaceholderData: false,
});
/** Asked, and nothing back yet. */
const FIRST_ASK: Search = {
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  isPlaceholderData: false,
};

/**
 * Made up, as the page's own examples are: Kappa Tau Gamma at Cyprus-Rhodes
 * University (the TV show Greek), Jordan Reyes looking for it.
 */
const NORTHFIELD = {
  id: "dir-north",
  org_letters: "ΚΤΓ",
  org_name: "Kappa Tau Gamma",
  archetype: "ifc",
  chapter_designation: "Northfield",
  university: "Cyprus-Rhodes University",
  university_short: "CRU",
  founded_year: 1920,
  default_colors: null,
  website: null,
  on_frapp: false,
};
const NORTHFIELD_NAME = "Kappa Tau Gamma · Northfield";
const LAKEVIEW = {
  ...NORTHFIELD,
  id: "dir-lake",
  chapter_designation: "Lakeview",
  university: "Lakeview College",
  on_frapp: true,
};
const LAKEVIEW_NAME = "Kappa Tau Gamma · Lakeview";
const LAKEVIEW_ROW = `${LAKEVIEW_NAME}, Lakeview College`;
const WESTBROOK = {
  id: "ch-west",
  name: "Westbrook",
  org_letters: null,
  member_count: 38,
};
const WESTBROOK_ROW = `Westbrook, ${FIND_CHAPTER_WORDS.members(38)}`;
const INVITE = {
  token: "tok-north",
  chapter_id: "ch-north",
  chapter_name: "Northfield",
  invited_by: "Marcus H.",
};
const COUNCIL_ROW = `${START_COUNCIL_ENTRY.action}, ${FIND_CHAPTER_WORDS.inBrowser}`;

/**
 * Find your chapter on the phone (#8311): `/join` with no invite in hand.
 * It answers the owner's list of 2026-12-19, each of which a test here
 * names.
 */
describe("the phone's Find your chapter", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    state.status = "authenticated";
    state.testLab = false;
    state.email = "jordan@state.edu";
    state.chapters = read([]);
    state.offers = read([]);
    state.school = read([]);
    state.schoolAsked = [];
    state.search = answer([]);
    state.asked = [];
    state.signOut.mockImplementation(async () => undefined);
    inFront = true;
    vi.mocked(router.canGoBack).mockReturnValue(false);
    resetRememberedInviteForTests();
    holdFoundingChoice(null);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
    holdFoundingChoice(null);
  });

  // The page's screen on the stack, for the iOS swipe Add your chapter holds.
  let inFront = true;
  const navigation = {
    setOptions: vi.fn(),
    getParent: () => undefined,
    isFocused: () => inFront,
    addListener: () => () => undefined,
  };
  const page = () => (
    <NavigationContext.Provider value={navigation as never}>
      <FrappUi>
        <FindChapter />
      </FrappUi>
    </NavigationContext.Provider>
  );
  const words = () => screenText(tree!);
  function draw() {
    act(() => {
      tree = create(page());
    });
    return words();
  }
  /** Draws again with whatever the reads say now. */
  function redraw() {
    act(() => tree!.update(page()));
    return words();
  }

  const isHost = (node: ReactTestInstance, type: string) =>
    (node.type as unknown) === type;
  /** The search, when the page has one. */
  const searches = () =>
    tree!.root.findAll(
      (node) =>
        isHost(node, "TextInput") &&
        node.props.accessibilityLabel === FIND_CHAPTER_WORDS.searchLabel,
    );
  const search = () => {
    const [field] = searches();
    if (!field) throw new Error("The page has no search");
    return field;
  };
  /** Types into the search: the keystroke only, the debounce still to run. */
  async function type(value: string) {
    await act(async () => search().props.onChangeText(value));
  }
  /** Types, then waits out the debounce, so the directory has been asked. */
  async function look(value: string) {
    await type(value);
    await act(async () => {
      vi.advanceTimersByTime(timing.searchDebounce);
    });
  }
  /** What scrolls under the search: the frame's scroll view, not a sheet's. */
  const content = () =>
    tree!.root.find(
      (node) => isHost(node, "ScrollView") && node.props.testID === undefined,
    );
  const scrolls = (node: ReactTestInstance) => {
    for (let at = node.parent; at; at = at.parent) {
      if (isHost(at, "ScrollView")) return true;
    }
    return false;
  };
  /** The groups of rows under the search, each as its rows' spoken names. */
  const groups = () =>
    content()
      .findAll(
        (node) =>
          isHost(node, "View") && node.props.accessibilityRole === "list",
      )
      .map((group) => group.findAllByType(Row).map(rowName));
  const rowName = (row: ReactTestInstance) =>
    (row.props.label as string | undefined) ??
    [row.props.title, row.props.meta].filter(Boolean).join(", ");
  /** Every row under the search, top to bottom. */
  const rows = () => groups().flat();
  const row = (title: string) => {
    const [found] = tree!.root
      .findAllByType(Row)
      .filter((node) => node.props.title === title);
    if (!found) throw new Error(`No row titled ${title}`);
    return found;
  };
  /** The sheet over the page, by its heading. */
  const sheets = (title: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityViewIsModal === true &&
        node.props.accessibilityLabel === title,
    );
  const inSheet = (title: string, label: string) => {
    const [sheet] = sheets(title);
    if (!sheet) throw new Error(`No sheet headed ${title}`);
    const [control] = sheet.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === label,
    );
    if (!control) throw new Error(`Nothing named ${label} in ${title}`);
    return control;
  };
  const loading = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "progressbar" &&
        node.props.accessibilityLabel === label,
    );
  /** The account menu's rows, once it is open. */
  const menuRows = () =>
    tree!.root.findAll(
      (node) =>
        isHost(node, "Pressable") &&
        node.props.accessibilityRole === "menuitem",
    );
  async function pick(label: string) {
    await press.press(FIND_CHAPTER_WORDS.account);
    const [item] = menuRows().filter(
      (node) => node.props.accessibilityLabel === label,
    );
    if (!item) throw new Error(`The menu has no ${label}`);
    await act(async () => item.props.onPress());
  }
  const toasted = () => state.toast.mock.calls.map(([message]) => message.line);
  /** Android's back: the newest listener still subscribed answers it. */
  async function pressBack() {
    const added = vi.mocked(BackHandler.addEventListener).mock;
    const live = added.calls
      .map(([event, handler], index) => ({ event, handler, index }))
      .filter(
        ({ event, index }) =>
          event === "hardwareBackPress" &&
          vi.mocked(added.results[index]!.value.remove).mock.calls.length === 0,
      );
    const newest = live[live.length - 1];
    if (!newest) throw new Error("Nothing answers back");
    let answered = false;
    await act(async () => {
      answered = (newest.handler as () => boolean)();
    });
    return answered;
  }
  const swipeHeld = () =>
    navigation.setOptions.mock.calls.at(-1)?.[0]?.gestureEnabled === false;

  it("sends a visit with no invite and no account to sign in", () => {
    state.status = "unauthenticated";
    draw();
    expect(router.replace).toHaveBeenCalledWith("/sign-in");
  });

  describe("while it reads what is waiting", () => {
    it.each([
      ["the account's chapters", () => (state.chapters = read(undefined))],
      ["the invites", () => (state.offers = read(undefined))],
      ["the school's chapters", () => (state.school = read(undefined))],
    ])("holds on %s with rows' bars and the search off", (_, pending) => {
      pending();
      const text = draw();
      expect(loading(FIND_CHAPTER_WORDS.title)).not.toHaveLength(0);
      expect(tree!.root.findAllByType(SkeletonRow)).toHaveLength(2);
      const held = search();
      expect(held.props.editable).toBe(false);
      expect(held.props.autoFocus).toBe(false);
      expect(rows()).toEqual([]);
      expect(text).not.toContain(FIND_CHAPTER_WORDS.pasteLink);

      // In: the rows, and the search on with the keyboard up. A field reads
      // `autoFocus` only as it mounts, so this is a field mounted now, not
      // the held one told to focus too late.
      state.chapters = read([]);
      state.offers = read([]);
      state.school = read([]);
      redraw();
      expect(loading(FIND_CHAPTER_WORDS.title)).toHaveLength(0);
      expect(search()).not.toBe(held);
      expect(search().props.editable).toBe(true);
      expect(search().props.autoFocus).toBe(true);
      expect(rows()).toContain(FIND_CHAPTER_WORDS.pasteLink);
    });

    it("says the chapters didn't load, and Try again reads them again", async () => {
      const failed = read(undefined, { statusCode: 503 });
      state.chapters = failed;
      const text = draw();
      expect(text).toContain(ERROR_CARD_WORDS.title);
      expect(
        tree!.root.findAll((node) => node.props.accessibilityRole === "alert"),
      ).not.toHaveLength(0);
      expect(searches()).toHaveLength(0);
      expect(text).not.toContain(FIND_CHAPTER_WORDS.pasteLink);
      await press.press(ERROR_CARD_WORDS.retry);
      expect(failed.refetch).toHaveBeenCalledTimes(1);
    });

    it("still has the account's way out when the chapters didn't load", async () => {
      state.chapters = read(undefined, { statusCode: 503 });
      draw();
      await press.press(FIND_CHAPTER_WORDS.account);
      expect(menuRows().map((node) => node.props.accessibilityLabel)).toEqual([
        `${SHELL_WORDS.signOut}. jordan@state.edu`,
        ACCOUNT_PAGE_WORDS.deleteAccount,
      ]);
    });

    it("a failed read of the invites or the school still draws the page", () => {
      state.offers = read(undefined, { statusCode: 503 });
      state.school = read(undefined, { statusCode: 503 });
      const text = draw();
      expect(text).not.toContain(ERROR_CARD_WORDS.title);
      expect(text).not.toContain(FIND_CHAPTER_WORDS.atYourSchool);
      expect(search().props.editable).toBe(true);
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]);
    });
  });

  describe("with nothing waiting", () => {
    it('opens on the title and the search, the keyboard up ("Keyboard doesn\'t open")', () => {
      draw();
      expect(textHeadings(tree!).map((node) => node.props.children)).toEqual([
        FIND_CHAPTER_WORDS.title,
      ]);
      expect(search().props.autoFocus).toBe(true);
      expect(search().props.editable).toBe(true);
      expect(search().props.placeholder).toBe(
        FIND_CHAPTER_WORDS.searchPlaceholder,
      );
    });

    it('has one group, of the two other ways in ("4 of the same buttons")', () => {
      draw();
      expect(groups()).toEqual([[FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]]);
      // Rows, not a stack of buttons: nothing is pressed but the two rows.
      expect(
        content()
          .findAll(
            (node) =>
              isHost(node, "Pressable") &&
              node.props.accessibilityRole === "button",
          )
          .map((node) => node.props.accessibilityLabel),
      ).toEqual([FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]);
    });

    it("says Start a council opens in the browser, and opens it there (#5933)", async () => {
      draw();
      const council = row(START_COUNCIL_ENTRY.action);
      expect(council.props.meta).toBe(FIND_CHAPTER_WORDS.inBrowser);
      expect(drawnSymbols(council).map((symbol) => symbol.name)).toEqual([
        "council",
        "opens",
      ]);
      await press.press(COUNCIL_ROW);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
        startCouncilUrl(),
      );
      expect(router.push).not.toHaveBeenCalled();
    });

    it("the web's Start a council is on the build's own origin", () => {
      expect(startCouncilUrl("https://app.staging.frapp.live")).toBe(
        "https://app.staging.frapp.live/start-council",
      );
    });

    it("Paste an invite link opens the paste form over the page", async () => {
      draw();
      await press.press(FIND_CHAPTER_WORDS.pasteLink);
      expect(sheets(FIND_CHAPTER_WORDS.pasteLink)).toHaveLength(1);
      expect(words()).not.toContain(FIND_CHAPTER_WORDS.onFrappLine);
      const [field] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.accessibilityLabel === JOIN_WORDS.pasteLabel,
      );
      expect(field!.props.autoFocus).toBe(true);
      await act(async () =>
        field!.props.onChangeText("https://app.frapp.live/join?token=tok-9"),
      );
      await press.press(JOIN_WORDS.pasteOpen);
      expect(router.replace).toHaveBeenCalledWith("/join?token=tok-9");
    });
  });

  describe('the account\'s menu ("Giant delete account and sign out instead of a … menu")', () => {
    it("has no Sign out or Delete account on the page: both are the bar's menu's", () => {
      const text = draw();
      const menu = tree!.root.findByType(MoreMenu);
      expect(menu.props.label).toBe(FIND_CHAPTER_WORDS.account);
      // In the bar, over the search, never among the rows.
      expect(scrolls(menu)).toBe(false);
      expect(menu.props.entries).toHaveLength(2);
      expect(menu.props.entries).toMatchObject([
        { label: SHELL_WORDS.signOut, detail: "jordan@state.edu" },
        { label: ACCOUNT_PAGE_WORDS.deleteAccount, danger: true },
      ]);
      expect(menu.props.entries[0].danger).toBeFalsy();

      // Closed, neither is anywhere on the page.
      expect(text).not.toContain(SHELL_WORDS.signOut);
      expect(text).not.toContain(ACCOUNT_PAGE_WORDS.deleteAccount);
      expect(
        tree!.root.findAll(
          (node) =>
            typeof node.props.onPress === "function" &&
            /sign out|delete account/i.test(
              String(node.props.accessibilityLabel ?? ""),
            ),
        ),
      ).toHaveLength(0);
    });

    it("opens from the bar's Account, Sign out first and Delete account last", async () => {
      draw();
      await press.press(FIND_CHAPTER_WORDS.account);
      expect(menuRows().map((node) => node.props.accessibilityLabel)).toEqual([
        `${SHELL_WORDS.signOut}. jordan@state.edu`,
        ACCOUNT_PAGE_WORDS.deleteAccount,
      ]);
    });

    it("Sign out forgets the account's remembered invite and ends the session", async () => {
      rememberInviteToken("tok-old");
      draw();
      await pick(`${SHELL_WORDS.signOut}. jordan@state.edu`);
      expect(peekRememberedInviteToken()).toBeNull();
      expect(state.signOut).toHaveBeenCalledTimes(1);
      expect(toasted()).toEqual([]);
    });

    // The chapter picked to start goes with every sign-out, whichever screen
    // it is made from: `clearProductQueryCache` (`lib/query-client.spec.ts`).

    it("says so in an error toast when signing out fails, and Try again signs out again", async () => {
      state.signOut.mockRejectedValueOnce(new Error("offline"));
      draw();
      await pick(`${SHELL_WORDS.signOut}. jordan@state.edu`);
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: TERMS_PROMPT_COPY.signOutFailed,
          track: "find-chapter: sign out failed",
        }),
      );
      await act(async () => state.toast.mock.lastCall?.[0].retry?.());
      expect(state.signOut).toHaveBeenCalledTimes(2);
    });

    it("Delete account asks first, then deletes and signs out (Apple 5.1.1(v), #2295)", async () => {
      draw();
      await pick(ACCOUNT_PAGE_WORDS.deleteAccount);
      expect(state.deleteAccount).not.toHaveBeenCalled();
      expect(words()).toContain(DELETE_ACCOUNT_WORDS.title);
      await press.press(DELETE_ACCOUNT_WORDS.confirm);
      expect(state.deleteAccount).toHaveBeenCalledTimes(1);
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });
  });

  describe("with an invite waiting", () => {
    beforeEach(() => {
      state.offers = read([INVITE]);
    });

    it("lists it under Invited, and Join opens its house", async () => {
      const text = draw();
      expect(text).toContain(FIND_CHAPTER_WORDS.invited);
      expect(text).toContain(JOIN_WORDS.inviteFrom("Marcus H."));
      expect(groups()).toEqual([
        [`Northfield, ${JOIN_WORDS.inviteFrom("Marcus H.")}`],
        [FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW],
      ]);
      await press.press(JOIN_WORDS.joinInvite);
      expect(router.push).toHaveBeenCalledWith("/join?token=tok-north");
    });

    it("gives each invite its own Join", async () => {
      state.offers = read([
        INVITE,
        {
          ...INVITE,
          token: "tok/east",
          chapter_id: "ch-east",
          chapter_name: "Eastgate",
        },
      ]);
      draw();
      const joins = press.find(JOIN_WORDS.joinInvite);
      expect(joins).toHaveLength(2);
      await act(async () => joins[1]!.props.onPress({ nativeEvent: {} }));
      expect(router.push).toHaveBeenCalledWith("/join?token=tok%2Feast");
    });

    it("leaves the keyboard down: the invite is what the page is for", () => {
      draw();
      expect(search().props.editable).toBe(true);
      expect(search().props.autoFocus).toBe(false);
    });
  });

  describe("with chapters on Frapp at the person's school", () => {
    beforeEach(() => {
      state.school = read([WESTBROOK]);
    });

    it("lists each under At your school with its member count, the keyboard down", () => {
      const text = draw();
      expect(text).toContain(FIND_CHAPTER_WORDS.atYourSchool);
      expect(groups()).toEqual([
        [WESTBROOK_ROW],
        [FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW],
      ]);
      expect(search().props.autoFocus).toBe(false);
    });

    it("leaves out a chapter whose invite is already waiting", () => {
      state.school = read([
        WESTBROOK,
        { ...WESTBROOK, id: "ch-east", name: "Eastgate", member_count: 1 },
      ]);
      state.offers = read([
        { ...INVITE, chapter_id: "ch-west", chapter_name: "Westbrook" },
      ]);
      draw();
      expect(groups()).toEqual([
        [`Westbrook, ${JOIN_WORDS.inviteFrom("Marcus H.")}`],
        [`Eastgate, ${FIND_CHAPTER_WORDS.members(1)}`],
        [FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW],
      ]);
    });

    it("a row opens the chapter's card, which leads to pasting its link", async () => {
      draw();
      await press.press(WESTBROOK_ROW);
      expect(sheets("Westbrook")).toHaveLength(1);
      expect(words()).toContain(FIND_CHAPTER_WORDS.onFrappLine);
      expect(router.push).not.toHaveBeenCalled();
      await act(async () =>
        inSheet("Westbrook", FIND_CHAPTER_WORDS.pasteLink).props.onPress({
          nativeEvent: {},
        }),
      );
      expect(sheets(FIND_CHAPTER_WORDS.pasteLink)).toHaveLength(1);
      expect(words()).not.toContain(FIND_CHAPTER_WORDS.onFrappLine);
      expect(press.find(JOIN_WORDS.pasteOpen)).toHaveLength(1);
    });

    it("draws the page without them when their read fails", () => {
      state.school = read(undefined, { statusCode: 503 });
      const text = draw();
      expect(text).not.toContain(FIND_CHAPTER_WORDS.atYourSchool);
      expect(groups()).toEqual([[FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]]);
      expect(search().props.autoFocus).toBe(true);
    });
  });

  describe("typing in the search", () => {
    it("asks nothing under the directory's minimum, and keeps the page as it was", async () => {
      draw();
      await look("K");
      expect(state.asked).toEqual([]);
      expect(loading(FIND_CHAPTER_WORDS.searching)).toHaveLength(0);
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]);
    });

    it("asks the directory once typing has stopped for the debounce, not on every key", async () => {
      state.search = answer([NORTHFIELD]);
      draw();
      await type("Ka");
      await type("Kap");
      // Typed, not asked yet: bars where the answer will be.
      expect(state.asked).toEqual([]);
      expect(loading(FIND_CHAPTER_WORDS.searching)).not.toHaveLength(0);
      await act(async () => {
        vi.advanceTimersByTime(timing.searchDebounce - 1);
      });
      expect(state.asked).toEqual([]);
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(state.asked).toEqual(["Kap"]);
      expect(rows()).toContain(
        `${FIND_CHAPTER_WORDS.startLabel(NORTHFIELD_NAME)}, Cyprus-Rhodes University`,
      );

      await type("Kapp");
      await type("Kappa");
      expect(state.asked).toEqual(["Kap"]);
      await act(async () => {
        vi.advanceTimersByTime(timing.searchDebounce);
      });
      expect(state.asked).toEqual(["Kap", "Kappa"]);
    });

    it("draws row-shaped bars before the first answer, never a line that grows into the list (#3436)", async () => {
      state.search = FIRST_ASK;
      draw();
      await look("Kappa");
      expect(state.asked).toEqual(["Kappa"]);
      expect(loading(FIND_CHAPTER_WORDS.searching)).not.toHaveLength(0);
      expect(tree!.root.findAllByType(SkeletonRow)).toHaveLength(2);
      expect(
        tree!.root.findAll((node) => node.props.testID === "find-results"),
      ).toHaveLength(0);
      expect(words()).not.toContain(FIND_CHAPTER_WORDS.nothing);
    });

    it("offers Add under the bars too: a slow search never holds up a chapter that isn't listed", async () => {
      state.search = FIRST_ASK;
      draw();
      await look("Kappa");
      expect(rows().at(-1)).toBe(FIND_CHAPTER_WORDS.add("Kappa"));
    });

    /** The results under the search, as drawn. */
    const results = () =>
      tree!.root.find(
        (node) =>
          typeof node.type === "string" && node.props.testID === "find-results",
      );

    it("keeps the last answer on screen, dimmed, while the next one loads (#3436)", async () => {
      state.search = {
        ...answer([NORTHFIELD, LAKEVIEW]),
        isFetching: true,
        isPlaceholderData: true,
      };
      draw();
      await look("Kappa");
      expect(rows()).toContain(LAKEVIEW_ROW);
      expect(results().props.accessibilityState).toEqual({ busy: true });
      expect(flatStyle(results().props.style)).toMatchObject({
        opacity: opacity.inFlight,
      });
      expect(loading(FIND_CHAPTER_WORDS.searching)).toHaveLength(0);

      // This query's answer in: the dim goes.
      state.search = answer([NORTHFIELD, LAKEVIEW]);
      redraw();
      expect(results().props.accessibilityState).toEqual({ busy: false });
      expect(flatStyle(results().props.style).opacity).toBeUndefined();
    });

    it("states nothing found for a query only once it is answered, not from an earlier empty answer", async () => {
      state.search = {
        ...answer([]),
        isFetching: true,
        isPlaceholderData: true,
      };
      draw();
      await look("Zeta");
      const nothing = () =>
        tree!.root.find(
          (node) =>
            typeof node.type === "string" &&
            node.props.testID === "find-nothing",
        );
      expect(flatStyle(nothing().props.style)).toMatchObject({
        opacity: opacity.hidden,
      });
      expect(nothing().props.accessibilityElementsHidden).toBe(true);
      expect(nothing().props.importantForAccessibility).toBe(
        "no-hide-descendants",
      );

      state.search = answer([]);
      redraw();
      expect(flatStyle(nothing().props.style).opacity).toBeUndefined();
      expect(nothing().props.accessibilityElementsHidden).toBe(false);
      expect(words()).toContain(FIND_CHAPTER_WORDS.nothing);
    });

    it("dims the last answer as soon as more is typed, before the directory is asked again", async () => {
      state.search = answer([NORTHFIELD, LAKEVIEW]);
      draw();
      await look("Kappa");
      expect(results().props.accessibilityState).toEqual({ busy: false });
      // Typed, the debounce still running: these rows answered "Kappa".
      await type("Kappa T");
      expect(state.asked).toEqual(["Kappa"]);
      expect(rows()).toContain(LAKEVIEW_ROW);
      expect(results().props.accessibilityState).toEqual({ busy: true });
      expect(flatStyle(results().props.style)).toMatchObject({
        opacity: opacity.inFlight,
      });
      await act(async () => {
        vi.advanceTimersByTime(timing.searchDebounce);
      });
      expect(results().props.accessibilityState).toEqual({ busy: false });
      expect(flatStyle(results().props.style).opacity).toBeUndefined();
    });

    it("never says nothing was found for words still being typed", async () => {
      state.search = answer([]);
      draw();
      await look("Zeta");
      expect(words()).toContain(FIND_CHAPTER_WORDS.nothing);
      await type("Zeta Xi");
      const nothing = tree!.root.find(
        (node) =>
          typeof node.type === "string" && node.props.testID === "find-nothing",
      );
      expect(flatStyle(nothing.props.style)).toMatchObject({
        opacity: opacity.hidden,
      });
      expect(nothing.props.accessibilityElementsHidden).toBe(true);
    });

    it("starts from the bars after the search was cleared, never the answer to the search before", async () => {
      state.search = answer([NORTHFIELD]);
      draw();
      await look("Sigma");
      expect(rows()).toHaveLength(2);
      // Cleared and typed again before the debounce: "Sigma" is still what
      // was last asked, and its answer is still in hand.
      await type("");
      await type("Ka");
      expect(loading(FIND_CHAPTER_WORDS.searching)).not.toHaveLength(0);
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.add("Ka")]);
      await act(async () => {
        vi.advanceTimersByTime(timing.searchDebounce);
      });
      expect(state.asked).toEqual(["Sigma", "Ka"]);
      expect(rows()).toHaveLength(2);
    });

    it("says the search isn't working when it fails, offers to try again, and still offers Add", async () => {
      const refetch = vi.fn(async () => undefined);
      state.search = {
        ...answer([]),
        data: undefined,
        isError: true,
        error: { statusCode: 500 },
        refetch,
      };
      draw();
      await look("Kappa");
      expect(words()).toContain(FIND_CHAPTER_WORDS.searchFailed);
      expect(words()).not.toContain(FIND_CHAPTER_WORDS.nothing);
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.add("Kappa")]);
      await press.press(ERROR_CARD_WORDS.retry);
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("puts the other ways in away while there are results", async () => {
      state.search = answer([NORTHFIELD]);
      draw();
      await look("Kappa");
      expect(rows()).not.toContain(FIND_CHAPTER_WORDS.pasteLink);
      expect(rows()).not.toContain(COUNCIL_ROW);
      // Cleared: they are back.
      await press.press(CONTROL_WORDS.clearSearch);
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.pasteLink, COUNCIL_ROW]);
    });
  });

  describe("a chapter the directory knows", () => {
    it("opens the card of one already on Frapp, which leads to joining, never founding", async () => {
      state.search = answer([LAKEVIEW]);
      draw();
      await look("Lake");
      // No Start on a chapter that is already here.
      expect(press.find(FIND_CHAPTER_WORDS.start)).toHaveLength(0);
      await press.press(LAKEVIEW_ROW);
      expect(sheets(LAKEVIEW_NAME)).toHaveLength(1);
      expect(words()).toContain("Lakeview College");
      expect(words()).toContain(FIND_CHAPTER_WORDS.onFrappLine);
      expect(heldFoundingChoice()).toBeNull();
      expect(router.push).not.toHaveBeenCalled();

      // Paste an invite link turns the card into the paste form.
      await press.press(FIND_CHAPTER_WORDS.pasteLink);
      expect(sheets(LAKEVIEW_NAME)).toHaveLength(0);
      expect(sheets(FIND_CHAPTER_WORDS.pasteLink)).toHaveLength(1);
      expect(words()).not.toContain(FIND_CHAPTER_WORDS.onFrappLine);
      expect(press.find(JOIN_WORDS.pasteOpen)).toHaveLength(1);
      expect(heldFoundingChoice()).toBeNull();
      expect(router.push).not.toHaveBeenCalled();

      // Closed and opened again, it is the chapter's card again.
      await press.press(CONTROL_WORDS.close);
      expect(sheets(FIND_CHAPTER_WORDS.pasteLink)).toHaveLength(0);
      await press.press(LAKEVIEW_ROW);
      expect(sheets(LAKEVIEW_NAME)).toHaveLength(1);
      expect(words()).toContain(FIND_CHAPTER_WORDS.onFrappLine);
    });

    it("Android's back closes the card, the search still typed", async () => {
      state.search = answer([LAKEVIEW]);
      draw();
      await look("Lake");
      await press.press(LAKEVIEW_ROW);
      await pressBack();
      expect(sheets(LAKEVIEW_NAME)).toHaveLength(0);
      expect(search().props.value).toBe("Lake");
      expect(rows()).toContain(LAKEVIEW_ROW);
    });

    it("Start on one not on Frapp holds it and goes to the founder's path", async () => {
      state.search = answer([NORTHFIELD, LAKEVIEW]);
      draw();
      await look("Kappa");
      expect(press.find(FIND_CHAPTER_WORDS.start)).toHaveLength(1);
      await press.press(FIND_CHAPTER_WORDS.start);
      expect(heldFoundingChoice()).toEqual(
        choiceFromDirectoryRow(NORTHFIELD as never, null),
      );
      expect(heldFoundingChoice()?.directoryId).toBe("dir-north");
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith("/found");
    });

    it("its row starts it too", async () => {
      state.search = answer([NORTHFIELD]);
      draw();
      await look("Kappa");
      await press.press(
        `${FIND_CHAPTER_WORDS.startLabel(NORTHFIELD_NAME)}, Cyprus-Rhodes University`,
      );
      expect(heldFoundingChoice()).toEqual(
        choiceFromDirectoryRow(NORTHFIELD as never, null),
      );
      expect(router.push).toHaveBeenCalledWith("/found");
    });

    it("gives a long name a second line: the chapter at its end is never cut off", async () => {
      state.search = answer([
        NORTHFIELD,
        { ...NORTHFIELD, id: "dir-on", on_frapp: true },
      ]);
      draw();
      await look("Kappa");
      const names = tree!.root.findAll(
        (node) =>
          isHost(node, "Text") &&
          node.props.children === directoryRowTitle(NORTHFIELD as never),
      );
      expect(names).toHaveLength(2);
      for (const name of names) expect(name.props.numberOfLines).toBe(2);
      // The same words as the row is named by, whatever the spaces.
      expect(
        directoryRowTitle(NORTHFIELD as never).replace(/\u00A0/g, " "),
      ).toBe(NORTHFIELD_NAME);
    });
  });

  describe("a chapter the directory doesn't know (\"'Not listed' makes no sense\")", () => {
    it.each<[string, () => Search]>([
      ["chapters", () => answer([NORTHFIELD, LAKEVIEW])],
      ["nothing", () => answer([])],
      ["a failure", () => ({ ...answer([]), data: undefined, isError: true })],
    ])(
      "ends the list with Add and what was typed, when the directory answers %s",
      async (_, answered) => {
        state.search = answered();
        draw();
        await look("  Kappa Tau ");
        expect(rows().at(-1)).toBe(FIND_CHAPTER_WORDS.add("Kappa Tau"));
        expect(words()).not.toContain("Not listed");
      },
    );

    it("Add opens Add your chapter with the organization typed in", async () => {
      state.search = answer([]);
      draw();
      await look("Kappa Tau Gamma");
      await press.press(FIND_CHAPTER_WORDS.add("Kappa Tau Gamma"));
      expect(textHeadings(tree!).map((node) => node.props.children)).toEqual([
        FIND_CHAPTER_WORDS.addTitle,
      ]);
      const [org] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.accessibilityLabel === FIND_CHAPTER_WORDS.org,
      );
      expect(org!.props.value).toBe("Kappa Tau Gamma");
      expect(searches()).toHaveLength(0);
    });

    it("writes a search typed in lower case as a name there", async () => {
      state.search = answer([]);
      draw();
      await look("kappa tau gamma");
      await press.press(FIND_CHAPTER_WORDS.add("kappa tau gamma"));
      const [org] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.accessibilityLabel === FIND_CHAPTER_WORDS.org,
      );
      expect(org!.props.value).toBe("Kappa Tau Gamma");
    });

    it("comes back from Add your chapter to the search as it was typed, by Back, Android's back or the swipe", async () => {
      state.search = answer([]);
      draw();
      await look("Kappa");
      expect(swipeHeld()).toBe(false);
      await press.press(FIND_CHAPTER_WORDS.add("Kappa"));
      // The swipe would leave `/join`: held while this step is up.
      expect(swipeHeld()).toBe(true);
      await pressBack();
      expect(swipeHeld()).toBe(false);
      expect(search().props.value).toBe("Kappa");
      expect(rows()).toEqual([FIND_CHAPTER_WORDS.add("Kappa")]);

      await press.press(FIND_CHAPTER_WORDS.add("Kappa"));
      await press.press(FIND_CHAPTER_WORDS.back);
      expect(search().props.value).toBe("Kappa");
      expect(router.back).not.toHaveBeenCalled();
    });

    const addField = (label: string) => {
      const [found] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") && node.props.accessibilityLabel === label,
      );
      if (!found) throw new Error(`Add your chapter has no ${label}`);
      return found;
    };

    it("keeps what was typed there when Back goes to the search and Add opens it again", async () => {
      state.search = answer([]);
      draw();
      await look("kappa tau");
      await press.press(FIND_CHAPTER_WORDS.add("kappa tau"));
      await act(async () =>
        addField(FIND_CHAPTER_WORDS.org).props.onChangeText("Kappa Tau Gamma"),
      );
      await act(async () =>
        addField(FIND_CHAPTER_WORDS.school).props.onChangeText(
          "Cyprus-Rhodes University",
        ),
      );
      await press.press(FIND_CHAPTER_WORDS.back);
      await press.press(FIND_CHAPTER_WORDS.add("kappa tau"));
      // The same search: the form as it was left, its organization too.
      expect(addField(FIND_CHAPTER_WORDS.org).props.value).toBe(
        "Kappa Tau Gamma",
      );
      expect(addField(FIND_CHAPTER_WORDS.school).props.value).toBe(
        "Cyprus-Rhodes University",
      );

      // Another search: its words are the organization, the rest stays.
      await press.press(FIND_CHAPTER_WORDS.back);
      await look("omega chi");
      await press.press(FIND_CHAPTER_WORDS.add("omega chi"));
      expect(addField(FIND_CHAPTER_WORDS.org).props.value).toBe("Omega Chi");
      expect(addField(FIND_CHAPTER_WORDS.school).props.value).toBe(
        "Cyprus-Rhodes University",
      );
    });

    it("leaves Android's back alone while the founder's path is over it", async () => {
      state.search = answer([]);
      draw();
      await look("Kappa");
      await press.press(FIND_CHAPTER_WORDS.add("Kappa"));
      // `/found` is pushed over this screen, which stays mounted under it
      // with Add your chapter open: back there is the navigator's.
      inFront = false;
      expect(await pressBack()).toBe(false);
      expect(textHeadings(tree!).map((node) => node.props.children)).toEqual([
        FIND_CHAPTER_WORDS.addTitle,
      ]);
      inFront = true;
      expect(await pressBack()).toBe(true);
      expect(search().props.value).toBe("Kappa");
    });

    it("Continue there holds the chapter typed by hand and goes to the founder's path", async () => {
      state.search = answer([]);
      draw();
      await look("Kappa Tau Gamma");
      await press.press(FIND_CHAPTER_WORDS.add("Kappa Tau Gamma"));
      const [school] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.accessibilityLabel === FIND_CHAPTER_WORDS.school,
      );
      await act(async () =>
        school!.props.onChangeText("Cyprus-Rhodes University"),
      );
      await press.press(
        `${FIND_CHAPTER_WORDS.kind}, ${FIND_CHAPTER_WORDS.kindExample}`,
      );
      await press.press("IFC Fraternity");
      await press.press(FIND_CHAPTER_WORDS.next);
      expect(heldFoundingChoice()).toEqual(
        choiceByHand({
          org: "Kappa Tau Gamma",
          chapter: "",
          school: "Cyprus-Rhodes University",
          archetype: "ifc",
        }),
      );
      expect(router.push).toHaveBeenCalledWith("/found");
    });
  });

  describe("a member here for another chapter", () => {
    beforeEach(() => {
      state.chapters = read([{ chapter: { name: "Northfield" } }]);
    });

    it("is offered their own chapter back and the other ways to join, never founding", async () => {
      draw();
      expect(textHeadings(tree!).map((node) => node.props.children)).toEqual([
        FIND_CHAPTER_WORDS.anotherTitle,
      ]);
      expect(words()).toContain(FIND_CHAPTER_WORDS.yours);
      expect(groups()).toEqual([
        [JOIN_WORDS.open("Northfield")],
        [FIND_CHAPTER_WORDS.pasteLink],
      ]);
      // No search, so no Start, and no council to start.
      expect(searches()).toHaveLength(0);
      expect(words()).not.toContain(START_COUNCIL_ENTRY.action);
      expect(state.schoolAsked.at(-1)).toEqual({ enabled: false });
      await press.press(JOIN_WORDS.open("Northfield"));
      expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    });

    it("still sees an invite waiting for them", () => {
      state.offers = read([{ ...INVITE, chapter_name: "Eastgate" }]);
      draw();
      expect(groups()).toEqual([
        [JOIN_WORDS.open("Northfield")],
        [`Eastgate, ${JOIN_WORDS.inviteFrom("Marcus H.")}`],
        [FIND_CHAPTER_WORDS.pasteLink],
      ]);
    });
  });

  describe("an Apple account that hid its email (#5775)", () => {
    beforeEach(() => {
      state.email = "k7q2x9mz@privaterelay.appleid.com";
    });

    it("says why first, and Sign in another way signs out", async () => {
      rememberInviteToken("tok-old");
      const text = draw();
      expect(text).toContain(SIGN_IN_WORDS.relayCardTitle);
      expect(text).toContain(SIGN_IN_WORDS.relayCardLine);
      expect(text.indexOf(SIGN_IN_WORDS.relayCardTitle)).toBeLessThan(
        text.indexOf(FIND_CHAPTER_WORDS.pasteLink),
      );
      // The card is what the page is for: the keyboard stays down.
      expect(search().props.autoFocus).toBe(false);
      await press.press(SIGN_IN_WORDS.signInAnotherWay);
      expect(state.signOut).toHaveBeenCalledTimes(1);
      expect(peekRememberedInviteToken()).toBeNull();
    });

    it("shows an invite waiting for the account instead", () => {
      state.offers = read([INVITE]);
      const text = draw();
      expect(text).not.toContain(SIGN_IN_WORDS.relayCardTitle);
      expect(press.find(SIGN_IN_WORDS.signInAnotherWay)).toHaveLength(0);
      expect(text).toContain(FIND_CHAPTER_WORDS.invited);
    });

    it("gives way to the results once something is typed", async () => {
      state.search = answer([NORTHFIELD]);
      draw();
      await look("Kappa");
      expect(words()).not.toContain(SIGN_IN_WORDS.relayCardTitle);
    });
  });

  describe('the search\'s place ("Typing moves the search card around as results change")', () => {
    /** The search's box and its field, as drawn. */
    const drawn = () => {
      const field = search();
      return {
        box: flatStyle(field.parent!.props.style),
        field: flatStyle(field.props.style),
      };
    };

    it("is pinned in the head, outside what scrolls", () => {
      draw();
      expect(scrolls(search())).toBe(false);
      // Under the title, in the same head: the title sits with its line,
      // and the two with the search.
      const [title] = textHeadings(tree!);
      const head = title!.parent!.parent!;
      expect(isHost(head, "ScrollView")).toBe(false);
      expect(head.findAll((node) => node === search())).toHaveLength(1);
      expect(content().findAll((node) => isHost(node, "TextInput"))).toEqual(
        [],
      );
    });

    it("is the same mounted field, drawn the same, before and after an answer arrives", async () => {
      state.search = FIRST_ASK;
      draw();
      // The test renderer hands back one handle per mounted node, so the
      // same handle later is the same field, never one drawn in its place.
      const field = search();
      const rest = drawn();
      // The cursor is in it, which a field drawn afresh would lose, and the
      // keyboard with it: its focus edge has to last through every answer.
      await act(async () => search().props.onFocus());
      const focused = drawn();
      expect(focused.box.borderColor).not.toBe(rest.box.borderColor);

      await look("Kappa");
      expect(loading(FIND_CHAPTER_WORDS.searching)).not.toHaveLength(0);
      expect(search()).toBe(field);
      expect(drawn()).toEqual(focused);

      // The answer, long: rows under the search.
      state.search = answer([NORTHFIELD, LAKEVIEW]);
      redraw();
      expect(rows()).toHaveLength(3);
      expect(search()).toBe(field);
      expect(drawn()).toEqual(focused);

      // The next keystroke's answer on its way, then in with nothing.
      state.search = {
        ...answer([NORTHFIELD, LAKEVIEW]),
        isFetching: true,
        isPlaceholderData: true,
      };
      await look("Kappa Z");
      expect(drawn()).toEqual(focused);
      state.search = answer([]);
      redraw();
      expect(words()).toContain(FIND_CHAPTER_WORDS.nothing);
      expect(search()).toBe(field);
      expect(drawn()).toEqual(focused);
      expect(scrolls(search())).toBe(false);
    });
  });

  // The screen is two of the funnel's steps: arriving is the way in, and
  // searching is finding the chapter. Add your chapter is describing it.
  describe("the start funnel (#8874)", () => {
    const { __blur, __refocus } = ExpoRouter as unknown as {
      __blur: () => void;
      __refocus: () => void;
    };
    const funnelled = () => {
      const funnel = fakeStartFunnel();
      const drawn = () => (
        <FrappClientProvider client={funnel.client}>{page()}</FrappClientProvider>
      );
      act(() => {
        tree = create(drawn());
      });
      return { ...funnel, rerender: () => act(() => tree!.update(drawn())) };
    };
    const arrived = [
      "start-choose-way-in",
      { outcome: "reached", has_chapter: false },
    ];
    const refused = [
      "start-choose-way-in",
      { outcome: "failed", reason: "wrong_link", has_chapter: false },
    ];
    const went = (way: string) => [
      "start-choose-way-in",
      { outcome: "finished", way, has_chapter: false },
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
    const names =
      /kappa|tau|gamma|northfield|lakeview|westbrook|cyprus|rhodes|cru|marcus|jordan|rusty/i;
    const paste = async (link: string) => {
      const [box] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.onChangeText !== undefined &&
          node.props.accessibilityLabel !== FIND_CHAPTER_WORDS.searchLabel,
      );
      await act(async () => box!.props.onChangeText(link));
      await press.press(JOIN_WORDS.pasteOpen);
    };

    it("counts arriving once the page is read, and once however often it draws", () => {
      state.chapters = read(undefined);
      const funnel = funnelled();
      expect(funnel.events()).toEqual([]);

      state.chapters = read([]);
      funnel.rerender();
      funnel.rerender();
      expect(funnel.events()).toEqual([arrived]);
    });

    it("counts an invite taken, never whose or where", async () => {
      state.offers = read([INVITE]);
      const funnel = funnelled();
      await press.press(JOIN_WORDS.joinInvite);
      expect(funnel.events()).toEqual([arrived, went("invite")]);
      expect(funnel.sent()).not.toMatch(/tok-north|ch-north/);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts Start a council as it opens the browser", async () => {
      const funnel = funnelled();
      await press.press(COUNCIL_ROW);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
      expect(funnel.events()).toEqual([arrived, went("start-council")]);
    });

    it("counts a pasted link when it opens and when it is refused, not the box", async () => {
      const funnel = funnelled();
      await press.press(FIND_CHAPTER_WORDS.pasteLink);
      await paste("https://example.com/rusty");
      expect(funnel.events()).toEqual([arrived, refused]);

      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([arrived, refused, went("paste-link")]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("says a member here for another chapter already has one", () => {
      state.chapters = read([
        { chapter_id: "ch1", chapter: { name: "Kappa Tau Gamma" } },
      ]);
      const funnel = funnelled();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "reached", has_chapter: true }],
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts a failed read of their chapters once, with the reason, and no arrival at ways in it can't offer", () => {
      state.chapters = read(undefined, {
        statusCode: 503,
        message: "Jordan's chapters",
      });
      const funnel = funnelled();
      funnel.rerender();
      expect(funnel.events()).toEqual([
        ["start-choose-way-in", { outcome: "failed", reason: "server" }],
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it.each([
      ["signed out", () => (state.status = "unauthenticated")],
      ["from a Test Lab device", () => (state.testLab = true)],
    ])("sends nothing %s", async (_, set) => {
      set();
      state.search = answer([NORTHFIELD]);
      const funnel = funnelled();
      if (state.testLab) {
        await look("Kappa");
        await press.press(FIND_CHAPTER_WORDS.start);
        expect(router.push).toHaveBeenCalledWith("/found");
      }
      expect(funnel.events()).toEqual([]);
    });

    it("counts the search as reached once enough is typed to ask, however much more is", async () => {
      const funnel = funnelled();
      await look("K");
      expect(funnel.events()).toEqual([arrived]);
      await look("Kappa Tau");
      await look("");
      await look("Kappa");
      expect(funnel.events()).toEqual([arrived, reached("find-chapter")]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts a listed chapter's Start as the way in taken and the chapter found, and sends none of its words", async () => {
      state.search = answer([NORTHFIELD, LAKEVIEW]);
      const funnel = funnelled();
      await look("Kappa");
      await press.press(FIND_CHAPTER_WORDS.start);
      expect(router.push).toHaveBeenCalledWith("/found");
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        went("start-chapter"),
        picked("directory"),
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts a chapter added by hand as its own step, finished at Continue", async () => {
      const funnel = funnelled();
      await look("Kappa Tau Gamma");
      await press.press(FIND_CHAPTER_WORDS.add("Kappa Tau Gamma"));
      const added = [
        arrived,
        reached("find-chapter"),
        went("start-chapter"),
        picked("by-hand"),
        reached("describe-chapter"),
      ];
      expect(funnel.events()).toEqual(added);

      const [school] = tree!.root.findAll(
        (node) =>
          isHost(node, "TextInput") &&
          node.props.accessibilityLabel === FIND_CHAPTER_WORDS.school,
      );
      await act(async () =>
        school!.props.onChangeText("Cyprus-Rhodes University"),
      );
      await press.press(
        `${FIND_CHAPTER_WORDS.kind}, ${FIND_CHAPTER_WORDS.kindExample}`,
      );
      await press.press("IFC Fraternity");
      await press.press(FIND_CHAPTER_WORDS.next);
      expect(router.push).toHaveBeenCalledWith("/found");
      expect(funnel.events()).toEqual([...added, finished("describe-chapter")]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts Back from Add your chapter as at the search again, not at the ways in again", async () => {
      const funnel = funnelled();
      await look("Kappa Tau");
      await press.press(FIND_CHAPTER_WORDS.add("Kappa Tau"));
      await pressBack();
      expect(funnel.events().slice(-2)).toEqual([
        reached("describe-chapter"),
        reached("find-chapter"),
      ]);
      expect(
        funnel.events().filter(([name]) => name === "start-choose-way-in"),
      ).toEqual([arrived, went("start-chapter")]);
    });

    it("back from the founder's path, counts where it comes back to: the search of a listed chapter, the form of one added", async () => {
      state.search = answer([NORTHFIELD]);
      const funnel = funnelled();
      await look("Kappa");
      await press.press(FIND_CHAPTER_WORDS.start);
      // `/found` is pushed over this screen, which stays mounted under it.
      act(() => __blur());
      const before = funnel.events().length;
      act(() => __refocus());
      expect(funnel.events().slice(before)).toEqual([
        arrived,
        reached("find-chapter"),
      ]);

      await press.press(FIND_CHAPTER_WORDS.add("Kappa"));
      act(() => __blur());
      const added = funnel.events().length;
      act(() => __refocus());
      // On the form: not at the ways in until Back shows them.
      expect(funnel.events().slice(added)).toEqual([
        reached("describe-chapter"),
      ]);
      await pressBack();
      expect(funnel.events().slice(added)).toEqual([
        reached("describe-chapter"),
        arrived,
        reached("find-chapter"),
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts a searched chapter already on Frapp as a stop, and the link pasted from its card as a way in", async () => {
      state.search = answer([LAKEVIEW]);
      const funnel = funnelled();
      await look("Lake");
      await press.press(LAKEVIEW_ROW);
      await press.press(FIND_CHAPTER_WORDS.pasteLink);
      await paste("https://app.frapp.live/join?token=rusty123");
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        onFrapp,
        went("paste-link"),
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });

    it("counts no stop for a chapter at their school: nobody searched for it", async () => {
      state.school = read([WESTBROOK]);
      const funnel = funnelled();
      await press.press(WESTBROOK_ROW);
      expect(sheets("Westbrook")).toHaveLength(1);
      expect(funnel.events()).toEqual([arrived]);
    });

    it("counts a search that fails once, not once a render", async () => {
      state.search = {
        ...answer([]),
        data: undefined,
        isError: true,
        error: { statusCode: 503 },
      };
      const funnel = funnelled();
      await look("Kappa");
      await look("Kappa ");
      funnel.rerender();
      expect(funnel.events()).toEqual([
        arrived,
        reached("find-chapter"),
        ["start-find-chapter", { outcome: "failed", reason: "server" }],
      ]);
      expect(funnel.sent()).not.toMatch(names);
    });
  });
});
