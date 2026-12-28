import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAPTER_NAME_MAX_LENGTH,
  mintJoinUrl,
  PRODUCTION_APP_ORIGIN,
  START_WORDS,
} from "@repo/validation";

/*
 * Finding your chapter, which web and the phone both draw. Chapters, schools
 * and people are made up (the TV show Greek's).
 */

const reads = vi.hoisted(() => ({
  chapters: undefined as unknown,
  offers: undefined as unknown,
  councilOffers: undefined as unknown,
  school: undefined as unknown,
  /** Whether the school's chapters were last asked for. */
  schoolAsked: false,
  search: undefined as unknown,
  /** Every name the directory was asked for, in order. */
  asked: [] as string[],
  /** What the list of schools answers, and every name it was asked for. */
  schools: undefined as unknown,
  schoolsAsked: [] as string[],
}));
vi.mock("./use-chapters", () => ({ useListChapters: () => reads.chapters }));
vi.mock("./use-invites", () => ({ usePendingInvites: () => reads.offers }));
vi.mock("./council-chapter-invites", () => ({
  // As the real one: nobody to ask for reads as one still waiting.
  useWaitingCouncilInvites: (userId: string | null) =>
    userId ? reads.councilOffers : { data: undefined, isPending: true },
}));
vi.mock("./use-schools", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMySchoolChapters: ({ enabled }: { enabled: boolean }) => {
    reads.schoolAsked = enabled;
    return enabled ? reads.school : { data: undefined };
  },
  useSchoolSearch: (query: string, { enabled }: { enabled: boolean }) => {
    if (!enabled || query.length < 2) return FIRST_ASK;
    if (reads.schoolsAsked.at(-1) !== query) reads.schoolsAsked.push(query);
    return reads.schools;
  },
}));
vi.mock("./use-chapter-directory", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // As the real one: a query that is off reads as one still waiting.
  useChapterDirectorySearch: (
    query: string,
    { enabled }: { enabled: boolean },
  ) => {
    if (!enabled || query.length < 2) return FIRST_ASK;
    if (reads.asked.at(-1) !== query) reads.asked.push(query);
    return reads.search;
  },
}));

import {
  choiceByHand,
  choiceFromDirectoryRow,
  heldFoundingChoice,
  holdFoundingChoice,
} from "./founding";
import { FrappClientProvider } from "./use-frapp-client";
import { fakeStartFunnel } from "./test-start-funnel";
import {
  FIND_KINDS,
  type FindMemory,
  type FindPlace,
  forgetFindFlow,
  searchAgain,
  searchToStartWith,
  useFindFlow,
} from "./use-find-flow";

const FIRST_ASK = {
  data: undefined,
  isPending: true,
  isError: false,
  isPlaceholderData: false,
  error: null,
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

const NEW = {
  id: "dir-ec",
  org_letters: "KTG",
  org_name: "Kappa Tau Gamma",
  archetype: "ifc",
  chapter_designation: "Epsilon Chi",
  university: "Cyprus-Rhodes University",
  university_short: "CRU",
  founded_year: 1920,
  default_colors: null,
  website: null,
  on_frapp: false,
};
const ON = {
  ...NEW,
  id: "dir-lake",
  chapter_designation: "Zeta",
  university: "Lakeview College",
  university_short: "Lakeview",
  default_colors: { accent: "#D51A68" },
  on_frapp: true,
};
/** On Frapp at the reader's school, with no row in the directory. */
const UNLISTED = {
  id: "ch-west",
  name: "Westbrook House",
  org_letters: null,
  member_count: 38,
};
const INVITE = {
  token: "tok-north",
  chapter_id: "ch-north",
  chapter_name: "Kappa Tau Gamma",
  invited_by: "Rusty",
};
/** A council's, to the account's email: the row of the chapter it names. */
const COUNCIL_INVITE = {
  id: "ci-1",
  council_name: "Cyprus-Rhodes IFC",
  chapter: NEW,
};
/** How the page has it. */
const FROM_RUSTY = {
  id: "tok-north",
  name: "Kappa Tau Gamma",
  from: "Invite from Rusty",
  open: expect.any(Function),
};
const TOKEN = "Abc123Abc123Abc123Abc123Abc12345";
const WAITS = { typing: 200, slow: 6000 };

describe("useFindFlow", () => {
  let funnel = fakeStartFunnel();
  let queries = new QueryClient();
  const go = {
    toFounding: vi.fn(),
    toInvite: vi.fn(),
    toCouncil: vi.fn(),
    home: vi.fn(),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queries}>
      <FrappClientProvider client={funnel.client}>
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
  type Props = {
    userId: string | null;
    email: string;
    starts: string;
    memory?: FindMemory;
  };
  function open(props: Partial<Props> = {}) {
    const { result, rerender, unmount } = renderHook(
      ({ userId, email, starts, memory }: Props) =>
        useFindFlow({
          app: "mobile",
          account: { userId, email },
          offline: false,
          starts,
          memory,
          waits: WAITS,
          go,
        }),
      {
        wrapper,
        initialProps: {
          userId: "u-casey",
          email: "casey@cru.edu",
          starts: "",
          ...props,
        },
      },
    );
    return {
      get now() {
        return result.current;
      },
      rerender: (next: Partial<Props> = {}) =>
        rerender({
          userId: "u-casey",
          email: "casey@cru.edu",
          starts: "",
          ...props,
          ...next,
        }),
      unmount,
      type: (query: string) => act(() => result.current.typeQuery(query)),
      /** Types, and waits until the directory has been asked. */
      look(query: string) {
        this.type(query);
        this.wait(WAITS.typing);
      },
      wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms)),
      /** Does something the page can do. */
      do: (what: (flow: ReturnType<typeof useFindFlow>) => void) =>
        act(() => what(result.current)),
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    reads.chapters = read([]);
    reads.offers = read([]);
    reads.councilOffers = read([]);
    reads.school = read([]);
    reads.schoolAsked = false;
    reads.search = answer([]);
    reads.asked = [];
    reads.schools = answer([]);
    reads.schoolsAsked = [];
    funnel = fakeStartFunnel();
    queries = new QueryClient();
    forgetFindFlow();
    holdFoundingChoice(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    forgetFindFlow();
    holdFoundingChoice(null);
  });

  describe("before it is known who it is for", () => {
    it("is only the room: a member never sees a search that isn't theirs", () => {
      reads.chapters = read(undefined);
      const page = open();
      expect(page.now.known).toBe(false);
      expect(page.now.failure).toBeNull();
      expect(page.now.house).toMatchObject({ place: "room", name: "" });
      page.look("Kappa");
      expect(page.now.searching).toBe(false);
      expect(reads.asked).toEqual([]);
    });

    it("says the chapters didn't load, and reads them again", () => {
      reads.chapters = read(undefined, { status: 500 });
      const page = open();
      expect(page.now.known).toBe(false);
      page.do((flow) => flow.failure?.retry());
      expect(
        (reads.chapters as ReturnType<typeof read>).refetch,
      ).toHaveBeenCalledTimes(1);
    });

    it("keeps a page that is up through a later read that fails", () => {
      reads.chapters = { ...read([]), isError: true, error: { status: 500 } };
      const page = open();
      expect(page.now.known).toBe(true);
      expect(page.now.failure).toBeNull();
    });

    it("never waits for the invites, nor minds that they didn't load", () => {
      reads.offers = read(undefined);
      const page = open();
      expect(page.now.known).toBe(true);
      expect(page.now.invites).toEqual([]);
      reads.offers = read(undefined, { status: 500 });
      page.rerender();
      expect(page.now.known).toBe(true);
      expect(page.now.failure).toBeNull();
    });
  });

  describe("the search", () => {
    it("asks nothing for one letter, and the page stays at rest", () => {
      const page = open();
      page.look("K");
      expect(page.now.searching).toBe(false);
      expect(page.now.results).toBeNull();
      expect(reads.asked).toEqual([]);
      expect(reads.schoolAsked).toBe(false);
    });

    it("asks once typing rests, not on every key", () => {
      const page = open();
      page.type("Ka");
      page.wait(WAITS.typing - 1);
      page.type("Kap");
      page.wait(WAITS.typing - 1);
      page.type("  Kappa   Tau ");
      page.wait(WAITS.typing);
      expect(reads.asked).toEqual(["Kappa Tau"]);
    });

    it("lists what it found, three at the most, by name and then chapter and school", () => {
      reads.search = answer([
        NEW,
        ON,
        { ...ON, id: "3", chapter_designation: null },
        { ...NEW, id: "4" },
      ]);
      const page = open();
      page.look("Kappa");
      expect(page.now.results?.state).toBe("answered");
      expect(
        page.now.results?.rows.map(({ id, name, detail, onFrapp }) => ({
          id,
          name,
          detail,
          onFrapp,
        })),
      ).toEqual([
        {
          id: "dir-ec",
          name: "Kappa Tau Gamma",
          detail: "Epsilon Chi · Cyprus-Rhodes University",
          onFrapp: false,
        },
        {
          id: "dir-lake",
          name: "Kappa Tau Gamma",
          detail: "Zeta · Lakeview College",
          onFrapp: true,
        },
        {
          id: "3",
          name: "Kappa Tau Gamma",
          detail: "Lakeview College",
          onFrapp: true,
        },
      ]);
    });

    it("finds a chapter at their school the directory has no row for (#7767)", () => {
      reads.school = read([
        UNLISTED,
        {
          ...UNLISTED,
          id: "ch-ktg",
          name: "Westbrook KTG",
          org_letters: "KTG",
        },
      ]);
      const page = open();
      page.look("west h");
      expect(page.now.results?.rows).toEqual([
        {
          id: "ch-west",
          name: "Westbrook House",
          detail: null,
          onFrapp: true,
          row: null,
        },
      ]);
      // Nobody starts a second one of it.
      page.do((flow) => flow.pick(flow.results!.rows[0]!));
      expect(page.now.step).toBe("on-frapp");
      expect(page.now.house).toMatchObject({ place: "street", letters: "WH" });
      expect(go.toFounding).not.toHaveBeenCalled();
    });

    it("keeps the last answer, behind, until the next is in (#3436)", () => {
      reads.search = answer([NEW]);
      const page = open();
      page.look("Kappa");
      expect(page.now.results).toMatchObject({ behind: false });
      page.type("Kappa T");
      expect(page.now.results).toMatchObject({
        state: "answered",
        behind: true,
        rows: [{ id: "dir-ec" }],
        add: "Kappa T",
      });
      page.wait(WAITS.typing);
      expect(page.now.results).toMatchObject({ behind: false });
    });

    it("never says nothing was found of a name nobody asked for yet", () => {
      const page = open();
      page.look("Zeta");
      expect(page.now.results).toMatchObject({
        state: "answered",
        behind: false,
        rows: [],
      });
      page.type("Zeta B");
      expect(page.now.results).toMatchObject({ behind: true, rows: [] });
    });

    it("starts over once it was cleared, never on the answer before", () => {
      reads.search = answer([NEW]);
      const page = open();
      page.look("Kappa");
      page.look("");
      expect(page.now.results).toBeNull();
      page.type("Zeta");
      expect(page.now.results).toMatchObject({ state: "asking", rows: [] });
    });

    it("says it when the search fails, asks again, and still adds", async () => {
      const failing = failed();
      reads.search = failing;
      const page = open();
      page.look("Kappa");
      expect(page.now.results).toMatchObject({ state: "failed", add: "Kappa" });
      await act(async () => page.now.askAgain());
      expect(failing.refetch).toHaveBeenCalledTimes(1);
      page.do((flow) => flow.addByHand());
      expect(page.now.step).toBe("organization");
    });

    it("says it when an answer takes too long, and the wait starts over on asking again", async () => {
      reads.search = FIRST_ASK;
      const page = open();
      page.look("Kappa");
      page.wait(WAITS.slow - WAITS.typing - 1);
      expect(page.now.results?.state).toBe("asking");
      page.wait(1);
      expect(page.now.results?.state).toBe("failed");
      await act(async () => page.now.askAgain());
      expect(page.now.results?.state).toBe("asking");
      page.wait(WAITS.slow);
      expect(page.now.results?.state).toBe("failed");
      // It answers after all.
      reads.search = answer([NEW]);
      page.rerender();
      expect(page.now.results?.state).toBe("answered");
    });

    it("opens on the search a link asks for", () => {
      const page = open({ starts: "Kappa Tau Gamma" });
      expect(page.now.query).toBe("Kappa Tau Gamma");
      expect(page.now.searching).toBe(true);
    });
  });

  it("reads a link's search as anyone's words", () => {
    expect(searchToStartWith("  Kappa   Tau ")).toBe("Kappa Tau");
    expect(searchToStartWith(undefined)).toBe("");
    expect(searchToStartWith("   ")).toBe("");
    // The same thing asked twice in one link.
    expect(searchToStartWith(["Kappa", "Zeta"])).toBe("Kappa");
    expect(searchToStartWith([])).toBe("");
    expect(searchToStartWith("x".repeat(500))).toHaveLength(
      CHAPTER_NAME_MAX_LENGTH,
    );
  });

  it("Set up holds the chapter and goes to starting it", () => {
    reads.search = answer([NEW]);
    const page = open();
    page.look("Kappa");
    page.do((flow) => flow.pick(flow.results!.rows[0]!));
    expect(heldFoundingChoice()).toEqual(choiceFromDirectoryRow(NEW, null));
    expect(go.toFounding).toHaveBeenCalledTimes(1);
  });

  describe("a chapter that is on Frapp", () => {
    const pick = () => {
      reads.search = answer([ON]);
      const page = open();
      page.look("Kappa");
      page.do((flow) => flow.pick(flow.results!.rows[0]!));
      return page;
    };

    it("shows its own house, door shut, from the directory's row alone", () => {
      const page = pick();
      expect(page.now.step).toBe("on-frapp");
      expect(page.now.theirs?.name).toBe("Kappa Tau Gamma");
      expect(page.now.house).toMatchObject({
        place: "street",
        accent: "#D51A68",
        letters: "KTG",
      });
      expect(heldFoundingChoice()).toBeNull();
      expect(go.toFounding).not.toHaveBeenCalled();
    });

    it("leads to the paste, up at that door, and back the same way to the search", () => {
      const page = pick();
      page.do((flow) => flow.paste());
      expect(page.now.step).toBe("paste");
      expect(page.now.house).toMatchObject({ place: "porch", letters: "KTG" });
      page.do((flow) => flow.back?.());
      expect(page.now.step).toBe("on-frapp");
      page.do((flow) => flow.back?.());
      expect(page.now.step).toBe("find");
      expect(page.now.query).toBe("Kappa");
      expect(page.now.back).toBeNull();
      expect(page.now.house).toMatchObject({ place: "room", letters: null });
    });
  });

  describe("an invite link", () => {
    const paste = (link: string) => {
      const page = open();
      page.do((flow) => flow.paste());
      page.do((flow) => flow.typeLink(link));
      page.do((flow) => flow.openLink());
      return page;
    };

    it("opens the invite, from the link or a whole message with one in it", () => {
      const link = mintJoinUrl(PRODUCTION_APP_ORIGIN, TOKEN);
      paste(link);
      expect(go.toInvite).toHaveBeenLastCalledWith(TOKEN);
      paste(START_WORDS.shareMessage("Kappa Tau Gamma") + "\n" + link);
      expect(go.toInvite).toHaveBeenCalledTimes(2);
      expect(go.toInvite).toHaveBeenLastCalledWith(TOKEN);
    });

    it("refuses anything else under the field, until it is typed in again", () => {
      const page = paste("my chapter's link");
      expect(go.toInvite).not.toHaveBeenCalled();
      expect(page.now.linkError).toBe(START_WORDS.badLink);
      page.do((flow) => flow.typeLink("my chapter's links"));
      expect(page.now.linkError).toBeNull();
    });
  });

  describe("adding one by hand", () => {
    const add = (typed: string) => {
      const page = open();
      page.look(typed);
      page.do((flow) => flow.addByHand());
      return page;
    };

    it("asks one thing at a time, each on the wall as it is typed, then goes on", () => {
      const page = add("kappa tau");
      expect(page.now.step).toBe("organization");
      expect(page.now.typedIn).toBe("Kappa Tau");
      expect(page.now.house).toMatchObject({
        place: "room",
        name: "Kappa Tau",
        look: "name",
      });
      page.do((flow) => flow.typeIn("Kappa Tau Gamma"));
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("chapter");
      page.do((flow) => flow.typeIn("Epsilon Chi"));
      expect(page.now.house).toMatchObject({
        plaque: { title: "Epsilon Chi" },
        look: "wall",
      });
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("school");
      page.do((flow) => flow.typeIn("Cyprus-Rhodes University"));
      expect(page.now.house).toMatchObject({
        school: "Cyprus-Rhodes University",
      });
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("kind");
      page.do((flow) => flow.pickKind("ifc"));
      expect(heldFoundingChoice()).toEqual(
        choiceByHand({
          org: "Kappa Tau Gamma",
          chapter: "Epsilon Chi",
          school: "Cyprus-Rhodes University",
          archetype: "ifc",
        }),
      );
      expect(go.toFounding).toHaveBeenCalledTimes(1);
    });

    it("holds Next until two letters are in, except for the chapter's own name", () => {
      const page = add("Kap");
      page.do((flow) => flow.typeIn(" K "));
      expect(page.now.enough).toBe(false);
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("organization");
      page.do((flow) => flow.typeIn("KT"));
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("chapter");
      expect(page.now.enough).toBe(true);
      page.do((flow) => flow.next());
      expect(page.now.step).toBe("school");
      expect(page.now.enough).toBe(false);
    });

    it("keeps what was typed on the way back to the search, and for the next Add", () => {
      const page = add("Kappa Tau Gamma");
      page.do((flow) => flow.next());
      page.do((flow) => flow.typeIn("Epsilon Chi"));
      page.do((flow) => flow.back?.());
      expect(page.now.step).toBe("organization");
      page.do((flow) => flow.back?.());
      expect(page.now.step).toBe("find");
      expect(page.now.query).toBe("Kappa Tau Gamma");
      page.look("Kappa Tau Gamma Phi");
      page.do((flow) => flow.addByHand());
      expect(page.now.typedIn).toBe("Kappa Tau Gamma Phi");
      page.do((flow) => flow.next());
      expect(page.now.typedIn).toBe("Epsilon Chi");
    });

    describe("its school", () => {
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
      /** At the school, with the two before it answered. */
      const atSchool = (props: Parameters<typeof open>[0] = {}) => {
        const page = open(props);
        page.look("Kappa Tau Gamma");
        page.do((flow) => flow.addByHand());
        page.do((flow) => flow.next());
        page.do((flow) => flow.next());
        return page;
      };
      /** The school that starting the chapter is handed. */
      const held = () => {
        const choice = heldFoundingChoice();
        return {
          school: choice?.identity.university,
          schoolId: choice?.schoolId,
        };
      };
      const type = (page: ReturnType<typeof open>, typed: string) => {
        page.do((flow) => flow.typeIn(typed));
        page.wait(WAITS.typing);
      };

      it("is offered from Frapp's own list once typing rests, three at most", () => {
        reads.schools = answer([
          CRU,
          CYPHER,
          { ...CRU, id: "s-3" },
          { ...CRU, id: "s-4" },
        ]);
        const page = atSchool();
        type(page, "C");
        expect(reads.schoolsAsked).toEqual([]);
        page.do((flow) => flow.typeIn("Cy"));
        page.do((flow) => flow.typeIn(" Cyp "));
        expect(reads.schoolsAsked).toEqual([]);
        page.wait(WAITS.typing);
        expect(reads.schoolsAsked).toEqual(["Cyp"]);
        expect(page.now.schools).toEqual({
          behind: false,
          rows: [
            { id: "s-cru", name: "Cyprus-Rhodes University", short: "CRU" },
            // Its short name is its name: once is enough.
            { id: "s-cypher", name: "Cypher College", short: null },
            { id: "s-3", name: "Cyprus-Rhodes University", short: "CRU" },
          ],
        });
      });

      it("is nowhere but at the school", () => {
        reads.schools = answer([CRU]);
        const page = atSchool();
        type(page, "Cyprus");
        expect(page.now.schools).not.toBeNull();
        page.do((flow) => flow.back?.());
        expect(page.now.step).toBe("chapter");
        expect(page.now.schools).toBeNull();
      });

      it("keeps the last answer up, and says it is behind, until the next", () => {
        reads.schools = answer([CRU, CYPHER]);
        const page = atSchool();
        type(page, "Cyp");
        page.do((flow) => flow.typeIn("Cypr"));
        expect(page.now.schools).toMatchObject({ behind: true });
        expect(page.now.schools?.rows).toHaveLength(2);
        reads.schools = FIRST_ASK;
        page.wait(WAITS.typing);
        expect(page.now.schools).toMatchObject({ behind: true });
        reads.schools = answer([CRU]);
        page.rerender();
        expect(page.now.schools).toEqual({
          behind: false,
          rows: [expect.objectContaining({ id: "s-cru" })],
        });
      });

      it("says nothing of none by that name, or of a search that failed", () => {
        const page = atSchool();
        type(page, "Zzyzx");
        expect(page.now.schools).toBeNull();
        reads.schools = failed();
        type(page, "Zzyzx College");
        expect(page.now.schools).toBeNull();
        page.do((flow) => flow.next());
        page.do((flow) => flow.pickKind("ifc"));
        expect(held()).toEqual({
          school: "Zzyzx College",
          schoolId: null,
        });
        // Nobody is told, but it is on the record.
        expect(funnel.events()).toContainEqual([
          "start-describe-chapter",
          expect.objectContaining({ outcome: "failed", reason: "server" }),
        ]);
        expect(funnel.sent()).not.toMatch(/Zzyzx/);
      });

      it("is answered by a tap, which goes on with the school's own name", () => {
        reads.schools = answer([CRU, CYPHER]);
        const page = atSchool();
        type(page, "cyp");
        page.do((flow) => flow.pickSchool(flow.schools!.rows[0]!));
        expect(page.now.step).toBe("kind");
        expect(page.now.house).toMatchObject({
          school: "Cyprus-Rhodes University",
        });
        page.do((flow) => flow.pickKind("ifc"));
        expect(heldFoundingChoice()).toEqual(
          choiceByHand({
            org: "Kappa Tau Gamma",
            chapter: "",
            school: "Cyprus-Rhodes University",
            schoolId: "s-cru",
            archetype: "ifc",
          }),
        );
        expect(heldFoundingChoice()?.schoolId).toBe("s-cru");
      });

      it.each(["cyprus-rhodes  university", " cru "])(
        "is the one typed in full: %j",
        (typed) => {
          reads.schools = answer([CRU, CYPHER]);
          const page = atSchool();
          type(page, typed);
          page.do((flow) => flow.next());
          expect(page.now.step).toBe("kind");
          expect(page.now.house).toMatchObject({
            school: "Cyprus-Rhodes University",
          });
          page.do((flow) => flow.pickKind("ifc"));
          expect(held().schoolId).toBe("s-cru");
        },
      );

      it("is still the one typed in full when its answer came after Next", () => {
        const page = atSchool();
        page.do((flow) => flow.typeIn("CRU"));
        page.do((flow) => flow.next());
        expect(page.now.step).toBe("kind");
        reads.schools = answer([CRU]);
        page.wait(WAITS.typing);
        page.do((flow) => flow.pickKind("ifc"));
        expect(held()).toEqual({
          school: "Cyprus-Rhodes University",
          schoolId: "s-cru",
        });
      });

      it("is kept as typed when that is a part of a name, or two schools'", () => {
        reads.schools = answer([
          CRU,
          { id: "s-other", name: "Crumbley University", short_name: "CRU" },
        ]);
        for (const typed of ["Cyprus-Rhodes", "CRU"]) {
          const page = atSchool();
          type(page, typed);
          page.do((flow) => flow.next());
          page.do((flow) => flow.pickKind("ifc"));
          expect(held()).toEqual({
            school: typed,
            schoolId: null,
          });
          page.unmount();
          forgetFindFlow();
        }
      });

      it("stops being the one picked once it is typed in again", () => {
        reads.schools = answer([CRU]);
        const page = atSchool();
        type(page, "Cyp");
        page.do((flow) => flow.pickSchool(flow.schools!.rows[0]!));
        page.do((flow) => flow.back?.());
        expect(page.now.typedIn).toBe("Cyprus-Rhodes University");
        // It is answered: there is nothing to offer.
        expect(page.now.schools).toBeNull();
        reads.schools = answer([]);
        type(page, "Cyprus-Rhodes University, North");
        page.do((flow) => flow.next());
        page.do((flow) => flow.pickKind("ifc"));
        expect(held()).toEqual({
          school: "Cyprus-Rhodes University, North",
          schoolId: null,
        });
      });

      it("is kept through Back, another search's Add, and a reload", () => {
        reads.schools = answer([CRU]);
        let kept: string | null = null;
        const memory: FindMemory = {
          read: () => (kept ? (JSON.parse(kept) as FindPlace) : null),
          write: (left) => {
            kept = left && JSON.stringify(left);
          },
        };
        const first = atSchool({ memory });
        type(first, "Cyp");
        first.do((flow) => flow.pickSchool(flow.schools!.rows[0]!));
        for (let step = 0; step < 4; step += 1) {
          first.do((flow) => flow.back?.());
        }
        expect(first.now.step).toBe("find");
        first.look("Zeta Beta Zeta");
        first.do((flow) => flow.addByHand());
        first.unmount();

        const again = open({ memory });
        expect(again.now.step).toBe("organization");
        for (let step = 0; step < 3; step += 1) {
          again.do((flow) => flow.next());
        }
        again.do((flow) => flow.pickKind("npc"));
        expect(held()).toEqual({
          school: "Cyprus-Rhodes University",
          schoolId: "s-cru",
        });
      });
    });

    it("offers every kind the API takes, each once", () => {
      expect(FIND_KINDS.map(({ label }) => label)).toEqual([
        "Fraternity",
        "Sorority",
        "Divine Nine",
        "Multicultural",
        "Professional",
        "Service",
        "Honor society",
        "Something else",
      ]);
    });
  });

  describe("coming back from starting a chapter", () => {
    it("finds the search as it was left, and the chapter typed in", () => {
      const first = open();
      first.look("Kappa Tau Gamma");
      first.do((flow) => flow.addByHand());
      first.do((flow) => flow.next());
      first.do((flow) => flow.next());
      first.do((flow) => flow.typeIn("Cyprus-Rhodes University"));
      first.do((flow) => flow.next());
      first.do((flow) => flow.pickKind("npc"));
      first.unmount();

      const again = open();
      expect(again.now.step).toBe("kind");
      expect(again.now.kind).toBe("npc");
      again.do((flow) => flow.back?.());
      expect(again.now.typedIn).toBe("Cyprus-Rhodes University");
    });

    it("is the search again from an invite whose link was pasted, with what was typed", () => {
      const first = open();
      first.look("Kappa");
      first.do((flow) => flow.paste());
      first.do((flow) => flow.typeLink("app.frapp.live/join?token=abc123"));
      first.do((flow) => flow.openLink());
      first.unmount();

      searchAgain();
      const again = open();
      expect(again.now.step).toBe("find");
      expect(again.now.query).toBe("Kappa");
      // Nothing was left to go back to.
      forgetFindFlow();
      searchAgain();
      expect(open().now.step).toBe("find");
    });

    it("is another account's to start afresh, and so is another link", () => {
      const first = open();
      first.look("Kappa");
      first.unmount();
      expect(open({ userId: "u-rebecca" }).now.query).toBe("");
      const page = open();
      page.look("Kappa");
      page.unmount();
      expect(open({ starts: "Zeta Beta Zeta" }).now.query).toBe(
        "Zeta Beta Zeta",
      );
    });

    it("is forgotten on sign-out, and once they are in a chapter", () => {
      const first = open();
      first.look("Kappa");
      first.unmount();
      forgetFindFlow();
      expect(open().now.query).toBe("");

      const second = open();
      second.look("Kappa");
      reads.chapters = read([{ chapter_id: "c-1" }]);
      second.rerender();
      second.unmount();
      reads.chapters = read([]);
      expect(open().now.query).toBe("");
    });
  });

  describe("a link opened before signing in", () => {
    const signedOut = (starts: string) => open({ userId: null, starts });

    it("is still what is searched for once they have, without the link's words", () => {
      signedOut("Kappa Tau Gamma").unmount();
      const page = open();
      expect(page.now.query).toBe("Kappa Tau Gamma");
      page.look("Kappa");
      page.unmount();
      expect(open().now.query).toBe("Kappa");
    });

    it("is the last one opened, and gives way to one opened since", () => {
      signedOut("Kappa Tau Gamma").unmount();
      signedOut("Zeta Beta Zeta").unmount();
      expect(open().now.query).toBe("Zeta Beta Zeta");
      expect(open({ starts: "Omega Chi" }).now.query).toBe("Omega Chi");
    });

    it("never takes the place of a page that was left, while it is read who is here", () => {
      const first = open({ starts: "Kappa" });
      first.look("Omega Chi");
      first.unmount();
      const page = open({ userId: null, starts: "Kappa" });
      page.rerender({ userId: "u-casey" });
      expect(page.now.query).toBe("Omega Chi");
    });
  });

  describe("kept in a browser's tab, through a reload", () => {
    function tab(stored: string | null = null) {
      const memory: FindMemory = {
        read: () => (stored ? (JSON.parse(stored) as FindPlace) : null),
        write: (left) => {
          stored = left && JSON.stringify(left);
        },
      };
      return { memory, read: () => stored };
    }

    it("comes back to the step it was at, with what was typed", () => {
      const { memory, read: kept } = tab();
      const first = open({ memory });
      first.look("Kappa Tau Gamma");
      first.do((flow) => flow.addByHand());
      first.do((flow) => flow.next());
      first.do((flow) => flow.typeIn("Epsilon Chi"));
      first.unmount();

      const again = open({ memory: tab(kept()).memory });
      expect(again.now.step).toBe("chapter");
      expect(again.now.typedIn).toBe("Epsilon Chi");
      expect(again.now.house).toMatchObject({ name: "Kappa Tau Gamma" });
    });

    it("starts afresh from one that an older build kept", () => {
      const kept = (place: object) =>
        tab(JSON.stringify({ userId: "u-casey", starts: "", place })).memory;
      for (const place of [
        { step: "gone", query: "Kappa", draft: null, theirs: null },
        { step: "school", query: "Kappa", draft: null, theirs: null },
        { step: "on-frapp", query: "Kappa", draft: null, theirs: null },
      ]) {
        const page = open({ memory: kept(place) });
        expect(page.now.step).toBe("find");
        expect(page.now.query).toBe("");
        page.unmount();
      }
    });
  });

  describe("invites waiting for the account", () => {
    it("has them, and opens one", () => {
      reads.offers = read([INVITE]);
      const page = open();
      expect(page.now.invites).toEqual([FROM_RUSTY]);
      page.do((flow) => flow.invites[0]!.open());
      expect(go.toInvite).toHaveBeenCalledWith("tok-north");
    });

    it("sets up the chapter a council invited, after the chapters' own (#9071)", () => {
      reads.offers = read([INVITE]);
      reads.councilOffers = read([COUNCIL_INVITE]);
      const page = open();
      expect(page.now.invites).toEqual([
        FROM_RUSTY,
        {
          id: "ci-1",
          name: "Kappa Tau Gamma · Epsilon Chi",
          from: "Invite from Cyprus-Rhodes IFC",
          open: expect.any(Function),
        },
      ]);
      page.do((flow) => flow.invites[1]!.open());
      expect(go.toFounding).toHaveBeenCalledTimes(1);
      expect(heldFoundingChoice()).toEqual(
        choiceFromDirectoryRow(COUNCIL_INVITE.chapter as never, null),
      );
      expect(
        funnel
          .events()
          .map(([, sent]) => (sent as Record<string, string>).way)
          .filter(Boolean),
      ).toEqual(["council-invite"]);
    });

    it("offers a council's to someone already in a space, as the council's own officer may be", () => {
      reads.chapters = read([{ chapter_id: "c-1" }]);
      reads.councilOffers = read([COUNCIL_INVITE]);
      const page = open();
      expect(page.now.invites).toHaveLength(1);
      page.do((flow) => flow.invites[0]!.open());
      expect(go.toFounding).toHaveBeenCalledTimes(1);
    });
  });

  describe("signed in with an address Apple made up (#5775)", () => {
    const HIDDEN = { email: "x7@privaterelay.appleid.com" };

    it("says so", () => {
      expect(open(HIDDEN).now.relay).toBe(true);
      expect(open().now.relay).toBe(false);
    });

    it("doesn't while an invite waits, or before that is known", () => {
      reads.offers = read(undefined);
      const page = open(HIDDEN);
      expect(page.now.relay).toBe(false);
      reads.offers = read([INVITE]);
      page.rerender();
      expect(page.now.relay).toBe(false);
      reads.offers = read([]);
      reads.councilOffers = read([COUNCIL_INVITE]);
      page.rerender();
      expect(page.now.relay).toBe(false);
    });
  });

  describe("a member here for a second chapter", () => {
    beforeEach(() => {
      reads.chapters = read([{ chapter_id: "c-1" }]);
    });

    it("has the paste and their invites, and the way back into the app", () => {
      reads.offers = read([INVITE]);
      const page = open({ email: "x7@privaterelay.appleid.com" });
      expect(page.now).toMatchObject({
        member: true,
        step: "paste",
        searching: false,
        relay: false,
        invites: [FROM_RUSTY],
      });
      page.do((flow) => flow.back?.());
      expect(go.home).toHaveBeenCalledTimes(1);
    });

    it("may not start one from here, whatever a link asks for", () => {
      const page = open({ starts: "Kappa Tau Gamma" });
      expect(page.now.step).toBe("paste");
      expect(page.now.results).toBeNull();
      expect(reads.asked).toEqual([]);
    });
  });

  describe("what is recorded", () => {
    const steps = () =>
      funnel.events().map(([name, sent]) => {
        const { outcome, reason, way } = sent as Record<string, string>;
        return [name, outcome, reason ?? way].filter(Boolean).join(" ");
      });

    it("is each step, its failures, and never a word that was typed", () => {
      reads.search = failed();
      const page = open();
      page.look("Kappa");
      reads.search = answer([ON]);
      page.rerender();
      page.do((flow) => flow.pick(flow.results!.rows[0]!));
      page.do((flow) => flow.paste());
      page.do((flow) => flow.typeLink("my secret note"));
      page.do((flow) => flow.openLink());
      page.do((flow) => flow.typeLink(TOKEN));
      page.do((flow) => flow.openLink());
      expect(steps()).toMatchInlineSnapshot(`
        [
          "start-choose-way-in reached",
          "start-choose-way-in finished start-chapter",
          "start-find-chapter reached",
          "start-find-chapter failed server",
          "start-find-chapter failed already_on_frapp",
          "start-choose-way-in failed wrong_link",
          "start-choose-way-in finished paste-link",
        ]
      `);
      expect(funnel.sent()).not.toMatch(/Kappa|secret|Lakeview|Abc123/);
    });

    it("tells an invite from the Paste button apart, and never what was pasted", () => {
      const page = open();
      page.do((flow) => flow.openPasted(null));
      page.do((flow) => flow.openPasted("correct-horse-battery"));
      expect(page.now.pasteError).toBe(START_WORDS.badLink);
      expect(go.toInvite).not.toHaveBeenCalled();
      const token = "00000000-0000-4000-8000-000000000001";
      const link = mintJoinUrl(PRODUCTION_APP_ORIGIN, token);
      page.do((flow) => flow.openPasted(link));
      expect(page.now.pasteError).toBeNull();
      expect(go.toInvite).toHaveBeenCalledExactlyOnceWith(token);
      const sent = funnel.sent();
      expect(sent.match(/wrong_link/g)).toHaveLength(2);
      expect(sent).toMatch(/paste-button/);
      expect(sent).not.toMatch(/correct-horse|00000000-0000/);
    });

    it("is a search that kept them waiting, each time it does", async () => {
      reads.search = FIRST_ASK;
      const page = open();
      page.look("Kappa");
      page.wait(WAITS.slow);
      await act(async () => page.now.askAgain());
      page.wait(WAITS.slow);
      expect(steps().filter((step) => step.includes("failed"))).toEqual([
        "start-find-chapter failed other",
        "start-find-chapter failed other",
      ]);
    });

    it("is the way that was taken", () => {
      const council = open();
      council.do((flow) => flow.startCouncil());
      expect(go.toCouncil).toHaveBeenCalledTimes(1);
      reads.offers = read([INVITE]);
      const invited = open();
      invited.do((flow) => flow.invites[0]!.open());
      const typed = open();
      typed.look("Kappa Tau Gamma");
      typed.do((flow) => flow.addByHand());
      typed.do((flow) => flow.next());
      typed.do((flow) => flow.next());
      typed.do((flow) => flow.typeIn("CRU"));
      typed.do((flow) => flow.next());
      typed.do((flow) => flow.pickKind("ifc"));
      expect(steps()).toMatchInlineSnapshot(`
        [
          "start-choose-way-in reached",
          "start-choose-way-in finished start-council",
          "start-choose-way-in reached",
          "start-choose-way-in finished invite",
          "start-choose-way-in reached",
          "start-choose-way-in finished start-chapter",
          "start-find-chapter reached",
          "start-find-chapter finished",
          "start-describe-chapter reached",
          "start-describe-chapter finished",
        ]
      `);
      expect(funnel.sent()).not.toMatch(/Kappa|CRU|tok-north/);
    });
  });
});
