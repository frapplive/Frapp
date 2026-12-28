import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BackHandler, Keyboard } from "react-native";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  email: "casey@cru.edu" as string | null,
  chapters: undefined as unknown,
  offers: undefined as unknown,
  councils: undefined as unknown,
  search: undefined as unknown,
  schools: undefined as unknown,
  /** Whether words are up: the walk into the room is over. */
  arrived: true,
  house: null as unknown,
  testLab: false,
  funnel: vi.fn(),
  signOut: vi.fn(async () => undefined),
  deleteAccount: vi.fn(async () => undefined),
  toast: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
  useCurrentChapter: () => ({ data: undefined }),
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
  useChapterDirectorySearch: () => state.search,
}));
vi.mock("@repo/hooks/use-start-funnel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useStartFunnel: (options: unknown) => {
    state.funnel(options);
    return () => true;
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDeleteAccount: () => ({
    mutateAsync: state.deleteAccount,
    isPending: false,
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", () => ({
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: state.arrived, hurry: () => undefined };
  },
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    userId: state.status === "authenticated" ? "u-casey" : null,
    email: state.email,
    signOut: state.signOut,
  }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => state.testLab }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
  clearFailure: state.clear,
}));

import {
  choiceFromDirectoryRow,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { forgetFindFlow } from "@repo/hooks/use-find-flow";
import {
  DELETE_ACCOUNT_WORDS,
  ERROR_CARD_WORDS,
  mintJoinUrl,
  PRODUCTION_APP_ORIGIN,
  START_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import {
  peekRememberedInviteToken,
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { forgetKeptOnPhone } from "@/lib/query-client";
import { flatStyle } from "@/test/flat-style";
import { nextFieldTakesKeyboard } from "@/test/next-field";
import { pressByLabel } from "@/test/press-by-label";
import { drawnText, screenText, textHeadings } from "@/test/screen-text";
import { HOME_PATH } from "../../shell/places";
import { opacity, timing } from "@repo/theme/phone";
import { MoreMenu } from "@repo/ui/phone/menu";
import { FrappUi } from "../../ui/provider";
import {
  FOUND_FLOW_PATH,
  joinFlowPath,
  SIGN_IN_FLOW_PATH,
  START_COUNCIL_FLOW_PATH,
} from "../paths";
import { FindFlow } from "./find-flow";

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
/** As the API mints one, which is all that Paste takes. */
const INVITED = "00000000-0000-4000-8000-000000000001";
const clipboard = vi.mocked(Clipboard.getStringAsync);
const TOKEN = "Abc123Abc123Abc123Abc123Abc12345";

/**
 * Finding a chapter on the phone. Which step comes when, what the search says
 * and what is recorded is `use-find-flow.spec.tsx`'s: here is that each is
 * drawn and wired, and what only a phone has: its keyboard, its back button,
 * the in-app browser and the ways out of the account.
 */
describe("finding your chapter on the phone", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const words = () => screenText(tree!);
  const titles = () => textHeadings(tree!).map(drawnText);
  const house = () => state.house as HouseView;
  const page = () => (
    <QueryClientProvider client={queries}>
      <FrappUi>
        <FindFlow />
      </FrappUi>
    </QueryClientProvider>
  );
  let queries = new QueryClient();
  async function draw() {
    await act(async () => {
      tree = create(page());
    });
  }

  /** The fields on the screen, by what a screen reader calls them. */
  const fields = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
  const field = (label: string) => {
    const found = fields().filter(
      (node) => node.props.accessibilityLabel === label,
    );
    if (!found[0]) throw new Error(`No field named ${label}`);
    return found[0];
  };
  const type = (label: string, value: string) =>
    act(async () => field(label).props.onChangeText(value));
  /** Types into the search, and waits until the directory has been asked. */
  async function look(value: string) {
    await type(START_WORDS.findTitle, value);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(timing.searchDebounce);
    });
  }
  /** The last field has let go of the keyboard. */
  const relayed = async () => {
    nextFieldTakesKeyboard(tree!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(timing.fieldRelay);
    });
  };
  const byTestId = (id: string): ReactTestInstance => {
    const [found] = tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === id,
    );
    if (!found) throw new Error(`Nothing called ${id}`);
    return found;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    Object.assign(state, {
      status: "authenticated",
      email: "casey@cru.edu",
      chapters: read([]),
      offers: read([]),
      councils: read([]),
      search: answer([]),
      schools: answer([]),
      arrived: true,
      testLab: false,
    });
    state.signOut.mockImplementation(async () => undefined);
    queries = new QueryClient();
    resetRememberedInviteForTests();
    forgetFindFlow();
    holdFoundingChoice(null);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
    forgetFindFlow();
    holdFoundingChoice(null);
  });

  it("sends a visit with no invite and no account to sign in", async () => {
    state.status = "unauthenticated";
    await draw();
    expect(router.replace).toHaveBeenCalledWith(SIGN_IN_FLOW_PATH);
    expect(words()).toBe("");
  });

  it("still has a link's search once they have signed in", async () => {
    state.status = "unauthenticated";
    vi.mocked(useLocalSearchParams).mockReturnValue({ chapter: KTG });
    await draw();
    act(() => tree!.unmount());
    state.status = "authenticated";
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    await draw();
    expect(field(START_WORDS.findTitle).props.value).toBe(KTG);
  });

  it("is only the room until it is known who it is for, with the way out", async () => {
    state.chapters = read(undefined);
    await draw();
    expect(words()).toBe("");
    expect(fields()).toHaveLength(0);
    expect(find(START_WORDS.menu)).not.toHaveLength(0);
  });

  it("says the chapters didn't load, reads them again, and keeps the way out", async () => {
    const failing = read(undefined, { status: 500 });
    state.chapters = failing;
    await draw();
    expect(words()).toContain(ERROR_CARD_WORDS.title);
    expect(fields()).toHaveLength(0);
    expect(find(START_WORDS.menu)).not.toHaveLength(0);
    await press(START_WORDS.tryAgain);
    expect(failing.refetch).toHaveBeenCalledTimes(1);
  });

  it("at rest has the search, the two other ways in, and whose account it is", async () => {
    await draw();
    expect(titles()).toEqual([START_WORDS.findTitle]);
    expect(field(START_WORDS.findTitle).props.placeholder).toBe(
      START_WORDS.search,
    );
    // The house is seen first: the keyboard waits for a tap.
    expect(field(START_WORDS.findTitle).props.autoFocus).toBeFalsy();
    for (const way of [
      START_WORDS.haveLink,
      START_WORDS.startCouncil,
      START_WORDS.otherSignIn,
    ]) {
      expect(find(way)).not.toHaveLength(0);
    }
    expect(words()).toContain(START_WORDS.signedInAs("casey@cru.edu"));
    expect(house().place).toBe("room");
  });

  it("starts a council on its own path", async () => {
    await draw();
    await press(START_WORDS.startCouncil);
    expect(router.push).toHaveBeenCalledWith(START_COUNCIL_FLOW_PATH);
  });

  it("records nothing from Google Play's own robot", async () => {
    state.testLab = true;
    await draw();
    expect(state.funnel).toHaveBeenLastCalledWith({
      app: "mobile",
      enabled: false,
    });
  });

  describe("the search", () => {
    it("puts its results over the panel, in place of the title", async () => {
      state.search = answer([NEW, ON]);
      await draw();
      await look("Kappa");
      expect(titles()).toEqual([]);
      expect(find(NEW_ROW)).not.toHaveLength(0);
      expect(find(ON_ROW)).not.toHaveLength(0);
      expect(words()).toContain(START_WORDS.setUp);
      expect(find(START_WORDS.add("Kappa"))).not.toHaveLength(0);
    });

    it("gives what tells one chapter from the next two lines", async () => {
      state.search = answer([NEW]);
      await draw();
      await look("Kappa");
      const [detail] = byTestId("find-results").findAll(
        ({ props }) =>
          props.children === "Epsilon Chi · Cyprus-Rhodes University",
      );
      expect(detail!.props.numberOfLines).toBe(2);
    });

    it("draws row-shaped bars before the first answer, with Add under them", async () => {
      state.search = FIRST_ASK;
      await draw();
      await look("Kappa");
      expect(
        tree!.root.findAll(
          (node) =>
            node.props.accessibilityRole === "progressbar" &&
            node.props.accessibilityLabel === START_WORDS.searching,
        ),
      ).not.toHaveLength(0);
      expect(words()).not.toContain(START_WORDS.noMatch);
      expect(find(START_WORDS.add("Kappa"))).not.toHaveLength(0);
    });

    it("keeps an answer to what was typed before as it is, and hides one that found nothing", async () => {
      state.search = answer([NEW]);
      await draw();
      await look("Kappa");
      await type(START_WORDS.findTitle, "Kappa T");
      const results = byTestId("find-results").props;
      expect(results.accessibilityState).toEqual({ busy: true });
      expect(flatStyle(results.style).opacity).toBeUndefined();

      state.search = answer([]);
      await look("Kappa Tau");
      const nothing = () =>
        flatStyle(byTestId("find-nothing").props.style).opacity;
      expect(words()).toContain(START_WORDS.noMatch);
      expect(nothing()).toBeUndefined();
      await type(START_WORDS.findTitle, "Kappa Tau G");
      expect(nothing()).toBe(opacity.hidden);
    });

    it("says it when the search fails, and asks again", async () => {
      const failing = {
        ...FIRST_ASK,
        isPending: false,
        isError: true,
        error: { status: 500 },
        refetch: vi.fn(async () => undefined),
      };
      state.search = failing;
      await draw();
      await look("Kappa");
      expect(words()).toContain(START_WORDS.searchFailed);
      await press(START_WORDS.tryAgain);
      expect(failing.refetch).toHaveBeenCalledTimes(1);
      expect(find(START_WORDS.add("Kappa"))).not.toHaveLength(0);
    });

    it("answers a tap with the keyboard still up", async () => {
      state.search = answer([NEW]);
      await draw();
      await look("Kappa");
      const lists = tree!.root.findAll(
        (node) => (node.type as unknown) === "ScrollView",
      );
      expect(lists.map((node) => node.props.keyboardShouldPersistTaps)).toEqual(
        ["handled", "handled"],
      );
    });

    it("opens on what a link asks for", async () => {
      vi.mocked(useLocalSearchParams).mockReturnValue({
        chapter: "  Kappa   Tau Gamma ",
      });
      state.search = answer([NEW]);
      await draw();
      expect(field(START_WORDS.findTitle).props.value).toBe(KTG);
      expect(find(NEW_ROW)).not.toHaveLength(0);
    });
  });

  it("Set up holds the chapter and opens starting it", async () => {
    state.search = answer([NEW]);
    await draw();
    await look("Kappa");
    await press(NEW_ROW);
    expect(heldFoundingChoice()).toEqual(
      choiceFromDirectoryRow(NEW as never, null),
    );
    expect(router.push).toHaveBeenCalledWith(FOUND_FLOW_PATH);
  });

  it("a chapter on Frapp shows its own house, and leads to an invite link", async () => {
    state.search = answer([ON]);
    await draw();
    await look("Kappa");
    await press(ON_ROW);
    expect(house()).toMatchObject({ place: "street", letters: "KTG" });
    expect(titles()).toEqual([START_WORDS.alreadyOn(KTG)]);
    expect(words()).toContain(START_WORDS.alreadyIn(KTG));
    expect(router.push).not.toHaveBeenCalled();
    await press(START_WORDS.pasteLink);
    expect(field(START_WORDS.linkLabel).props.autoFocus).toBe(true);
  });

  describe("an invite link", () => {
    const paste = async (link: string) => {
      await draw();
      await press(START_WORDS.haveLink);
      await type(START_WORDS.linkLabel, link);
      await press(START_WORDS.openLink);
    };

    it("opens the invite's own house, from a whole message too", async () => {
      await paste(
        `Join us: ${mintJoinUrl(PRODUCTION_APP_ORIGIN, TOKEN)} see you there`,
      );
      expect(router.push).toHaveBeenCalledWith(joinFlowPath(TOKEN));
    });

    it("opens from the clipboard with one tap on Paste, which is all that reads it", async () => {
      const link = mintJoinUrl(PRODUCTION_APP_ORIGIN, INVITED);
      clipboard.mockResolvedValue(link);
      await draw();
      expect(clipboard).not.toHaveBeenCalled();
      await press(START_WORDS.paste);
      expect(router.push).toHaveBeenCalledExactlyOnceWith(
        joinFlowPath(INVITED),
      );
    });

    it.each([
      [START_WORDS.badLink, async (): Promise<string> => "hunter2-hunter2"],
      [
        START_WORDS.pasteFailed,
        async (): Promise<string> => {
          throw new Error("no clipboard");
        },
      ],
    ])("says %j until the next try, and moves nothing", async (line, held) => {
      clipboard.mockImplementation(held);
      await draw();
      await press(START_WORDS.paste);
      expect(router.push).not.toHaveBeenCalled();
      const said = state.toast.mock.lastCall![0] as { track: string };
      expect(said).toMatchObject({ line });
      expect(find(START_WORDS.haveLink)).not.toHaveLength(0);
      state.clear.mockClear();
      clipboard.mockResolvedValue(mintJoinUrl(PRODUCTION_APP_ORIGIN, INVITED));
      await press(START_WORDS.paste);
      expect(state.clear).toHaveBeenCalledWith(said.track);
      expect(router.push).toHaveBeenCalledWith(joinFlowPath(INVITED));
    });

    it("has Paste beside the field too, which says itself what was wrong", async () => {
      clipboard.mockResolvedValue("hunter2-hunter2");
      await draw();
      await press(START_WORDS.haveLink);
      await press(START_WORDS.paste);
      expect(words()).toContain(START_WORDS.badLink);
      expect(state.toast).not.toHaveBeenCalled();
      clipboard.mockResolvedValue(mintJoinUrl(PRODUCTION_APP_ORIGIN, INVITED));
      await press(START_WORDS.paste);
      expect(router.push).toHaveBeenCalledWith(joinFlowPath(INVITED));
    });

    it("refuses anything else under the field", async () => {
      await paste("our group chat");
      expect(router.push).not.toHaveBeenCalled();
      expect(words()).toContain(START_WORDS.badLink);
      // The field says so too, to a screen reader.
      await type(`${START_WORDS.linkLabel}, ${START_WORDS.badLink}`, "our");
      expect(words()).not.toContain(START_WORDS.badLink);
    });
  });

  describe("adding one by hand", () => {
    it("asks one thing at a time with the keyboard up, then the kind with a tap", async () => {
      await draw();
      await look("kappa tau gamma");
      await press(START_WORDS.add(KTG));
      expect(field(START_WORDS.organization).props).toMatchObject({
        value: KTG,
        autoFocus: true,
        submitBehavior: "submit",
      });
      // The search still holds the keyboard until this has it.
      expect(fields()).toHaveLength(2);
      await relayed();
      expect(fields()).toHaveLength(1);

      await act(async () =>
        field(START_WORDS.organization).props.onSubmitEditing(),
      );
      expect(field(START_WORDS.chapter).props).toMatchObject({
        placeholder: START_WORDS.chapterHint,
        autoFocus: true,
      });
      // A second tap on the last one's Next is not this one's.
      expect(
        field(START_WORDS.organization).props.onSubmitEditing,
      ).toBeUndefined();
      await relayed();
      await press(START_WORDS.next);
      await relayed();

      // Held, and it says why.
      await press(START_WORDS.next);
      expect(words()).toContain(START_WORDS.needed(START_WORDS.school));
      await type(START_WORDS.school, "Cyprus-Rhodes University");
      vi.mocked(Keyboard.dismiss).mockClear();
      await press(START_WORDS.next);
      expect(titles()).toEqual([START_WORDS.kindTitle]);
      expect(Keyboard.dismiss).toHaveBeenCalled();
      // Picked is said, not only drawn, before the flow goes on.
      const kind = () => find(START_WORDS.kinds.ifc)[0]!;
      expect(kind().props.accessibilityState).toMatchObject({
        selected: false,
      });
      await press(START_WORDS.kinds.ifc);
      expect(heldFoundingChoice()).toMatchObject({
        archetype: "ifc",
        directoryId: null,
      });
      expect(router.push).toHaveBeenCalledWith(FOUND_FLOW_PATH);
    });

    describe("its school", () => {
      const listed = () =>
        tree!.root.findAll(
          (node) =>
            typeof node.type === "string" &&
            node.props.testID === "find-schools",
        );
      /** At the school, with the two before it answered. */
      const atSchool = async () => {
        await draw();
        await look("Kappa Tau Gamma");
        await press(START_WORDS.add(KTG));
        await relayed();
        await press(START_WORDS.next);
        await relayed();
        await press(START_WORDS.next);
        await relayed();
      };
      const typeSchool = async (value: string) => {
        await type(START_WORDS.school, value);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(timing.searchDebounce);
        });
      };

      it("is offered over the panel, and a tap goes on with it", async () => {
        state.schools = answer([CRU, CYPHER]);
        await atSchool();
        expect(listed()).toHaveLength(0);
        await typeSchool("Cyp");
        expect(listed()).toHaveLength(1);
        expect(find("Cypher College")).not.toHaveLength(0);
        // With the keyboard still up, the first tap is the row's.
        const lists = tree!.root.findAll(
          (node) => (node.type as unknown) === "ScrollView",
        );
        expect(
          lists.map((node) => node.props.keyboardShouldPersistTaps),
        ).toEqual(["handled", "handled"]);

        await press(CRU_ROW);
        expect(titles()).toEqual([START_WORDS.kindTitle]);
        expect(listed()).toHaveLength(0);
        expect(house()).toMatchObject({ school: "Cyprus-Rhodes University" });
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()?.schoolId).toBe("s-cru");
      });

      it("keeps an answer to what was typed before as it is", async () => {
        state.schools = answer([CRU]);
        await atSchool();
        await typeSchool("Cyp");
        expect(byTestId("find-schools").props.accessibilityState).toEqual({
          busy: false,
        });
        await type(START_WORDS.school, "Cypr");
        expect(byTestId("find-schools").props.accessibilityState).toEqual({
          busy: true,
        });
        expect(
          flatStyle(byTestId("find-schools").props.style).opacity,
        ).toBeUndefined();
      });

      it("says nothing of none by that name, or of a search that failed", async () => {
        await atSchool();
        for (const none of [
          answer([]),
          {
            ...FIRST_ASK,
            isPending: false,
            isError: true,
            error: { status: 500 },
          },
        ]) {
          state.schools = none;
          await typeSchool("Zzyzx College");
          expect(listed()).toHaveLength(0);
          expect(words()).not.toContain(START_WORDS.noMatch);
          expect(find(ERROR_CARD_WORDS.retry)).toHaveLength(0);
        }
        await press(START_WORDS.next);
        expect(titles()).toEqual([START_WORDS.kindTitle]);
        await press(START_WORDS.kinds.ifc);
        expect(heldFoundingChoice()).toMatchObject({
          identity: { university: "Zzyzx College" },
          schoolId: null,
        });
      });
    });

    it("Android's back goes one step back, and at the search is the phone's own", async () => {
      await draw();
      const listening = () =>
        vi
          .mocked(BackHandler.addEventListener)
          .mock.results.filter(
            ({ value }) => vi.mocked(value.remove).mock.calls.length === 0,
          );
      expect(listening()).toHaveLength(0);
      await look("Kappa");
      await press(START_WORDS.add("Kappa"));
      const heard = vi.mocked(BackHandler.addEventListener).mock.calls.at(-1)!;
      await act(async () => expect(heard[1]({} as never)).toBe(true));
      expect(field(START_WORDS.findTitle).props.value).toBe("Kappa");
      expect(find(START_WORDS.back)).toHaveLength(0);
    });
  });

  describe("invites waiting for the account", () => {
    it("are over the search until something is typed, each opening its own house", async () => {
      state.offers = read([
        INVITE,
        { ...INVITE, token: "tok-2", chapter_id: "ch-2", invited_by: null },
      ]);
      await draw();
      const row = `${KTG}, ${START_WORDS.inviteFrom("Rusty")}`;
      expect(find(`${KTG}, ${START_WORDS.inviteFrom(null)}`)).not.toHaveLength(
        0,
      );
      await press(row);
      expect(router.push).toHaveBeenCalledWith(joinFlowPath("tok-north"));
      await look("Kappa");
      expect(find(row)).toHaveLength(0);
    });
  });

  it("has a council's invite, which starts the chapter it names (#9071)", async () => {
    state.councils = read([
      { id: "ci-1", council_name: "Cyprus-Rhodes IFC", chapter: NEW },
    ]);
    await draw();
    await press(
      `${KTG} · Epsilon Chi, ${START_WORDS.inviteFrom("Cyprus-Rhodes IFC")}`,
    );
    expect(router.push).toHaveBeenCalledWith(FOUND_FLOW_PATH);
    expect(heldFoundingChoice()).toMatchObject({ directoryId: NEW.id });
  });

  describe("the ways out of the account", () => {
    const menu = () => tree!.root.findByType(MoreMenu).props.entries;

    it("are both in the corner's menu, Sign out with whose it is", async () => {
      await draw();
      expect(menu()).toMatchObject([
        { label: START_WORDS.signOut, detail: "casey@cru.edu" },
        { label: START_WORDS.deleteAccount, danger: true },
      ]);
    });

    it("another sign-in signs out, and forgets the account's remembered invite", async () => {
      await draw();
      rememberInviteToken("tok-old");
      await press(START_WORDS.otherSignIn);
      expect(state.signOut).toHaveBeenCalledTimes(1);
      expect(peekRememberedInviteToken()).toBeNull();
    });

    it("says so when signing out fails, and Try again signs out again", async () => {
      state.signOut.mockRejectedValueOnce(new Error("offline"));
      await draw();
      await act(async () => menu()[0].onSelect());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: TERMS_PROMPT_COPY.signOutFailed }),
      );
      await act(async () => state.toast.mock.calls[0]![0].retry());
      expect(state.signOut).toHaveBeenCalledTimes(2);
    });

    it("Delete account asks first, then deletes and signs out (Apple 5.1.1(v), #2295)", async () => {
      await draw();
      await act(async () => menu()[1].onSelect());
      expect(state.deleteAccount).not.toHaveBeenCalled();
      await press(DELETE_ACCOUNT_WORDS.confirm);
      expect(state.deleteAccount).toHaveBeenCalledTimes(1);
      expect(state.signOut).toHaveBeenCalledTimes(1);
    });
  });

  it("an address Apple made up says so first, with another sign-in beside it (#5775)", async () => {
    state.email = "x7@privaterelay.appleid.com";
    await draw();
    expect(words()).toContain(START_WORDS.relay);
    // Offered once: not again under the search.
    expect(find(START_WORDS.otherSignIn)).toHaveLength(1);
    await press(START_WORDS.otherSignIn);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("a member here for a second chapter has the paste, their invites and the way back", async () => {
    state.chapters = read([{ chapter_id: "c-1" }]);
    state.offers = read([INVITE]);
    await draw();
    expect(titles()).toEqual([START_WORDS.joinAnother]);
    // Their invites are over it, so the keyboard waits.
    expect(field(START_WORDS.linkLabel).props.autoFocus).toBe(false);
    expect(find(`${KTG}, ${START_WORDS.inviteFrom("Rusty")}`)).not.toHaveLength(
      0,
    );
    expect(find(START_WORDS.startCouncil)).toHaveLength(0);
    await press(START_WORDS.back);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    // Over the app, that is the screen they came from.
    vi.mocked(router.canGoBack).mockReturnValueOnce(true);
    await press(START_WORDS.back);
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledOnce();
  });

  it("finds the search as it was left, coming back from starting a chapter", async () => {
    state.search = answer([NEW]);
    await draw();
    await look("Kappa");
    await press(NEW_ROW);
    act(() => tree!.unmount());
    await draw();
    expect(field(START_WORDS.findTitle).props.value).toBe("Kappa");
    expect(find(NEW_ROW)).not.toHaveLength(0);

    // Signing out takes it with everything else of that account's.
    act(() => tree!.unmount());
    forgetKeptOnPhone();
    await draw();
    expect(field(START_WORDS.findTitle).props.value).toBe("");
  });
});
