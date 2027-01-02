import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A council's Recruitment on the phone (#8788), web's
 * `recruitment-page.spec.tsx` on the same page state: the list, one
 * candidate and one chapter, and who may do more than read. The reads are
 * stand-ins; the rules are real.
 */
const h = vi.hoisted(() => ({
  chatOnly: false,
  permissions: ["*"] as string[],
  model: "open_bidding" as string,
  list: undefined as unknown,
  error: null as unknown,
  listEnabled: [] as (boolean | undefined)[],
  pairs: [] as unknown[],
  pairsFailed: false,
  retryPairs: vi.fn(),
  terms: [] as (string | null)[],
  push: vi.fn(),
  openURL: vi.fn(async () => true),
  errorToast: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: h.openURL },
  };
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/phone/toast")>()),
  errorToast: h.errorToast,
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => h.push,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/council/council-notice", () => ({
  CouncilNotice: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => h.chatOnly,
  useReadOnlyNotice: () =>
    h.chatOnly ? { title: "Read only", meta: "The plan ended" } : null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({
    data: {
      id: "council-1",
      name: "Interfraternity Council",
      kind: "council",
      recruitment_model: h.model,
    },
  }),
  useMyPermissions: () => ({ data: { permissions: h.permissions } }),
}));
vi.mock("@repo/hooks/use-council-recruitment", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-council-recruitment")
  >()),
  useCouncilMasterList: (
    term: string | null,
    options?: { enabled?: boolean },
  ) => {
    h.listEnabled.push(options?.enabled);
    h.terms.push(term);
    return {
      data: options?.enabled ? h.list : undefined,
      error: h.error,
      isError: !!h.error,
      isFetching: false,
      refetch: vi.fn(),
    };
  },
  useCouncilDuplicates: (options?: { enabled?: boolean }) => ({
    data: options?.enabled && !h.pairsFailed ? h.pairs : undefined,
    isError: h.pairsFailed,
    isFetching: false,
    refetch: h.retryPairs,
  }),
  useCouncilKnownSeasons: () => [],
  useCouncilCandidatePhone: () => ({
    phone: null,
    pending: false,
    show: vi.fn(),
  }),
}));

import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { COUNCIL_RECRUITMENT_WORDS as WORDS } from "@repo/hooks/council-recruitment";
import {
  CouncilCandidateScreen,
  CouncilRecruitmentChapterScreen,
} from "@/frapp/council/recruitment-record-screens";
import { CouncilRecruitmentScreen } from "@/frapp/council/recruitment-screen";
import { plateOf } from "@repo/theme/paper";
import { FrappUi } from "@/frapp/ui/provider";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";
import { useLocalSearchParams } from "expo-router";
import RecruitmentRoute from "@/app/(app)/council-recruitment";

const DAY = 24 * 60 * 60 * 1000;
// Read once: people made a millisecond apart would sort by it.
const NOW = Date.now();
const from = (days: number) => new Date(NOW + days * DAY).toISOString();
const SEASON = {
  term: "Spring 2027",
  opens_at: from(-10),
  closes_at: from(30),
  bid_window_opens_at: null,
  bid_window_closes_at: null,
  status: "open",
};
const person = (id: string, first: string, over = {}) => ({
  id,
  first_name: first,
  last_name: "Example",
  preferred_name: null,
  school_email: `${id}@example.edu`,
  class_year: 2030,
  email_verified: true,
  registered_at: from(-1),
  has_phone: true,
  forms: [{ chapter_id: "dr", label: null, filled_at: from(-1) }],
  chapter_ids: ["dr"],
  joined_chapter_ids: [] as string[],
  ...over,
});
const chapter = (id: string, name: string, joined = 0) => ({
  chapter_id: id,
  name,
  mark_text: null as string | null,
  color: "#1e3a8a",
  invited: false,
  interested: 2,
  bids: joined,
  bids_out: 1,
  joined,
});
const LIST = {
  season: SEASON,
  seasons: [SEASON],
  chapters: [chapter("dr", "Delta Rho", 1), chapter("lm", "Lambda Mu")],
  candidates: [
    person("owen", "Owen", {
      forms: [{ chapter_id: null, label: "quad-table", filled_at: from(-1) }],
      chapter_ids: ["lm"],
    }),
    person("sam", "Sam", { joined_chapter_ids: ["dr"] }),
  ],
};

let tree: ReactTestRenderer | undefined;
const draw = async (screen: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{screen}</FrappUi>);
  });
  return screenText(tree!);
};
const labelled = (label: RegExp) =>
  tree!.root.findAll(
    (node) =>
      typeof node.props.accessibilityLabel === "string" &&
      label.test(node.props.accessibilityLabel) &&
      typeof node.props.onPress === "function",
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.chatOnly = false;
  h.permissions = ["*"];
  h.model = "open_bidding";
  h.list = LIST;
  h.error = null;
  h.listEnabled = [];
  h.pairs = [];
  h.pairsFailed = false;
  h.terms = [];
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council's Recruitment on the phone", () => {
  it("puts the season and its numbers on a card, over both views", async () => {
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).toContain("Spring 2027");
    expect(said).toMatch(/Ends /);
    expect(said).toContain("signed up");
    await viewWord(() => tree!).pick("Chapters");
    expect(screenText(tree!)).toContain("signed up");
  });

  it("opens on the view a link names", async () => {
    vi.mocked(useLocalSearchParams).mockReturnValueOnce({ view: "chapters" });
    await draw(<RecruitmentRoute />);
    expect(viewWord(() => tree!).shown()).toEqual(
      expect.arrayContaining([expect.stringContaining("Chapters")]),
    );
  });

  it("lists everyone under the day they signed up", async () => {
    h.list = {
      ...LIST,
      candidates: [
        person("ada", "Ada", { registered_at: from(0) }),
        person("owen", "Owen"),
        person("sam", "Sam"),
        person("old", "Olden", { registered_at: from(-40) }),
      ],
    };
    const said = await draw(<CouncilRecruitmentScreen />);
    const order = [
      WORDS.today,
      "Ada Example",
      WORDS.yesterday,
      "Owen Example",
      "Sam Example",
      WORDS.earlier,
      "Olden Example",
    ].map((words) => said.indexOf(words));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    expect(said).not.toContain(WORDS.thisWeek);
  });

  it("says a row's class and chapters, and draws three marks", async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      chapter(`c${i}`, `Chapter ${i}`),
    );
    h.list = {
      ...LIST,
      chapters: many,
      candidates: [
        person("owen", "Owen", { chapter_ids: ["c0", "c1", "c2", "c3", "c4"] }),
        person("sam", "Sam", {
          chapter_ids: ["c0", "c1"],
          joined_chapter_ids: ["c1"],
        }),
      ],
    };
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).toContain("+2");
    expect(
      labelled(
        /^Owen Example, Class of 2030, Chapter 0, Chapter 1, Chapter 2, Chapter 3, Chapter 4$/,
      ),
    ).not.toHaveLength(0);
    expect(
      labelled(/^Sam Example, Class of 2030, Joined: Chapter 1$/),
    ).not.toHaveLength(0);
  });

  it("says when someone picked a chapter that has left", async () => {
    h.list = {
      ...LIST,
      candidates: [person("owen", "Owen", { chapter_ids: ["gone"] })],
    };
    await draw(<CouncilRecruitmentScreen />);
    expect(labelled(/^Owen Example, .*Former chapter$/)).not.toHaveLength(0);
  });

  it("draws a council of one chapter, and says when nobody signed up", async () => {
    h.list = {
      ...LIST,
      chapters: [chapter("dr", "Delta Rho")],
      candidates: [],
    };
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).not.toContain(WORDS.today);
    await viewWord(() => tree!).pick("Chapters");
    expect(screenText(tree!)).toContain("Delta Rho");
  });

  it("opens a candidate on their own screen", async () => {
    await draw(<CouncilRecruitmentScreen />);
    await act(async () => labelled(/^Owen Example/)[0]!.props.onPress());
    expect(h.push).toHaveBeenCalledWith("/council-candidate?candidate=owen");
  });

  it("asks for nothing, and says why, without the permission", async () => {
    h.permissions = ["members:view"];
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).toContain(WORDS.noAccess);
    expect(h.listEnabled.every((one) => one === false)).toBe(true);
  });

  it("keeps duplicates and the season for those who run recruitment", async () => {
    h.pairs = [{ a: { id: "owen" }, b: { id: "sam" } }];
    expect(await draw(<CouncilRecruitmentScreen />)).toContain(
      "1 person may have signed up twice",
    );
    act(() => tree?.unmount());
    h.permissions = ["council:recruitment_view"];
    h.list = { ...LIST, season: null, seasons: [], candidates: [] };
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).toContain(WORDS.noSeason);
    expect(said).not.toContain("signed up twice");
    expect(labelled(/New season/)).toHaveLength(0);
  });

  it("says a chapter that isn't on Frapp is invited, with no bids (#9071)", async () => {
    h.list = {
      ...LIST,
      candidates: [],
      chapters: [{ ...chapter("ci-1", "Omega Chi"), invited: true }],
    };
    await draw(<CouncilRecruitmentScreen />);
    await viewWord(() => tree!).pick("Chapters");
    const said = screenText(tree!);
    expect(said).toContain("Omega Chi");
    expect(said).toContain(WORDS.invited);
    // The season's card counts everyone's bids; the chapter's row has none.
    expect(said).toMatch(/2 interested(?! ·)/);
  });

  it("offers New season to whoever runs recruitment when there is none", async () => {
    h.list = { ...LIST, season: null, seasons: [] };
    await draw(<CouncilRecruitmentScreen />);
    expect(labelled(/New season/)).not.toHaveLength(0);
  });

  it("is read only while the council isn't paying", async () => {
    h.chatOnly = true;
    h.pairs = [{ a: { id: "owen" }, b: { id: "sam" } }];
    const said = await draw(<CouncilRecruitmentScreen />);
    expect(said).toContain("Read only");
    expect(said).not.toContain("signed up twice");
  });

  it("draws a long list a part at a time", async () => {
    h.list = {
      ...LIST,
      candidates: Array.from({ length: 200 }, (_, i) =>
        person(`p${i}`, `Person${i}`),
      ),
    };
    await draw(<CouncilRecruitmentScreen />);
    const rows = new Set(
      labelled(/^Person\d+ Example/).map((n) => n.props.accessibilityLabel),
    );
    expect(rows.size).toBe(60);
  });

  it("says when it couldn't look for people listed twice", async () => {
    h.pairsFailed = true;
    expect(await draw(<CouncilRecruitmentScreen />)).toContain(WORDS.cantCheck);
    await act(async () => labelled(/^Try again$/)[0]!.props.onPress());
    expect(h.retryPairs).toHaveBeenCalled();
  });
});

describe("one candidate on the phone", () => {
  it("says each form, the code it came from, and the chapters picked", async () => {
    const said = await draw(<CouncilCandidateScreen candidateId="owen" />);
    expect(said).toContain("Council's form");
    expect(said).toContain("Quad table");
    expect(said).toContain("Lambda Mu");
    expect(said).toContain("Class of 2030");
    expect(said).toContain("Signed up yesterday");
    // Nothing about joining until they have.
    expect(said).not.toContain(WORDS.joined);
    expect(labelled(/phone number/).length).toBeGreaterThan(0);
  });

  it("offers no phone number to someone who may only read", async () => {
    h.permissions = ["council:recruitment_view"];
    const said = await draw(<CouncilCandidateScreen candidateId="owen" />);
    expect(said).toContain("owen@");
    expect(labelled(/phone number/)).toHaveLength(0);
  });
});

describe("one candidate's chapters and email on the phone", () => {
  it("says where they joined", async () => {
    const said = await draw(<CouncilCandidateScreen candidateId="sam" />);
    expect(said).toContain("Signed up yesterday · Joined");
    expect(said).toContain(WORDS.picks);
    expect(said.split("Delta Rho").length).toBeGreaterThan(3);
  });

  it("says so of someone with no picks and no form", async () => {
    h.list = {
      ...LIST,
      candidates: [person("owen", "Owen", { chapter_ids: [], forms: [] })],
    };
    const said = await draw(<CouncilCandidateScreen candidateId="owen" />);
    expect(said).toContain(WORDS.nonePicked);
    expect(said).toContain(WORDS.noForm);
  });

  it("opens an email to them, and says when it couldn't", async () => {
    await draw(<CouncilCandidateScreen candidateId="owen" />);
    await act(async () => labelled(/^Email$/)[0]!.props.onPress());
    expect(h.openURL).toHaveBeenCalledWith("mailto:owen@example.edu");
    expect(h.errorToast).not.toHaveBeenCalled();
    h.openURL.mockRejectedValueOnce(new Error("no mail app"));
    await act(async () => labelled(/^Email$/)[0]!.props.onPress());
    expect(h.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: MEMBER_CONTACT_COPY.emailFailed }),
    );
  });
});

describe("one chapter on the phone", () => {
  it("has its counts on its own card, and no bids while only invited", async () => {
    const said = await draw(<CouncilRecruitmentChapterScreen chapterId="dr" />);
    expect(said).toContain("Delta Rho");
    expect(said).toContain(WORDS.interested);
    expect(said).toContain(WORDS.bidsOut);
    expect(
      tree!.root.findAll(
        (node) =>
          flatStyle(node.props.style).backgroundColor ===
          plateOf(LIST.chapters[0]!.color).stub,
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree?.unmount());
    h.list = {
      ...LIST,
      chapters: [{ ...chapter("dr", "Delta Rho"), invited: true }],
    };
    const invited = await draw(
      <CouncilRecruitmentChapterScreen chapterId="dr" />,
    );
    expect(invited).toContain(WORDS.interested);
    expect(invited).not.toContain(WORDS.bidsOut);
  });

  it("draws a chapter everyone picked a part at a time", async () => {
    h.list = {
      ...LIST,
      candidates: Array.from({ length: 200 }, (_, i) =>
        person(`p${i}`, `Person${i}`),
      ),
    };
    await draw(<CouncilRecruitmentChapterScreen chapterId="dr" />);
    const rows = new Set(
      labelled(/^Person\d+ Example/).map((n) => n.props.accessibilityLabel),
    );
    expect(rows.size).toBe(60);
  });

  it("stays in the season its link named", async () => {
    await draw(
      <CouncilRecruitmentChapterScreen chapterId="dr" season="Fall 2026" />,
    );
    expect(h.terms.every((term) => term === "Fall 2026")).toBe(true);
    await act(async () => labelled(/^Sam Example/)[0]!.props.onPress());
    expect(h.push).toHaveBeenCalledWith(
      "/council-candidate?candidate=sam&season=Fall%202026",
    );
  });

  it("lists only who picked it, and who joined", async () => {
    const said = await draw(<CouncilRecruitmentChapterScreen chapterId="dr" />);
    expect(said).toContain("Sam Example");
    expect(said).toContain(WORDS.joined);
    expect(said).not.toContain("Owen Example");
  });
});
