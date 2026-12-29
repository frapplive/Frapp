import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterCouncilMatches } from "@repo/hooks/council-officers";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  chatOnly: false,
  data: null as Record<string, unknown> | null,
  seen: vi.fn(),
  link: vi.fn(),
  decideSchool: vi.fn(),
  request: vi.fn(),
  decideCouncil: vi.fn(),
  mine: [] as Array<{ school: { id: string } }>,
  patch: vi.fn(),
  schools: [] as Array<Record<string, unknown>>,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", chat_only: state.chatOnly },
  }),
}));
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAffiliations: (options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : (state.data ?? undefined),
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useLinkChapterSchool: () => ({ mutateAsync: state.link }),
  useDecideChapterSchool: () => ({ mutateAsync: state.decideSchool }),
  useRequestCouncil: () => ({ mutateAsync: state.request }),
  useDecideChapterCouncil: () => ({ mutateAsync: state.decideCouncil }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMarkNotificationScreensSeen: state.seen,
  useDebouncedValue: (value: unknown) => value,
  useSchoolSearch: (query: string) => ({
    data: query.length >= 2 ? state.schools : undefined,
    isPending: false,
    isError: false,
  }),
}));

const matches = vi.hoisted(() => ({
  toggle: vi.fn(),
  data: null as ChapterCouncilMatches | null,
}));
vi.mock("@repo/hooks/use-council-officers", async (importOriginal) => {
  const { councilJobMatches } = await import("@repo/hooks/council-officers");
  return {
    ...(await importOriginal<object>()),
    useCouncilMatches: () => ({
      query: { data: matches.data, isError: false },
      answers: state.permissions.includes("chapter-config:manage"),
      jobs: matches.data ? councilJobMatches(matches.data) : [],
      read: Boolean(matches.data?.school),
      title: matches.data?.councils.length
        ? "Officers your council can email"
        : "Officers other chapters can message",
      toggle: matches.toggle,
    }),
  };
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import { COUNCIL_ASK_WORDS, SCHOOL_STEP_COPY } from "@repo/validation";
import { SchoolAndCouncil } from "@/frapp/settings/chapter-profile-affiliations";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** The officer's own schools, and an invite's answer, through the client. */
function Providers({ children }: { children: React.ReactNode }) {
  const [queries] = useState(() => new QueryClient());
  const client = {
    GET: async (path: string) => ({
      data: path === "/v1/schools/mine" ? state.mine : undefined,
    }),
    PATCH: state.patch,
  };
  return (
    <FrappClientProvider client={client as never} chapterId="chapter-1">
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    </FrappClientProvider>
  );
}

const READER = ["members:view", "chapter-config:view"];
const OFFICER = [...READER, "chapter-config:manage"];

const MATCHES: ChapterCouncilMatches = {
  councils: [{ id: "c-2", name: "Panhellenic" }],
  school: { name: "RPI" },
  jobs: [
    { job: "President", state: "own", role_ids: ["r1"] },
    { job: "Recruitment chair", state: "open", role_ids: [] },
  ],
  roles: [
    { id: "r1", name: "Archon", people: ["Jordan Ellis"] },
    { id: "r2", name: "Rush Chair", people: [] },
  ],
};

/** Chapter profile › School and council on the phone, web's mirror. */
describe("the phone's School and council", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    matches.data = MATCHES;
    state.permissions = OFFICER;
    state.chatOnly = false;
    state.data = {
      schools: [
        {
          link_id: "school-link",
          status: "active",
          school: {
            id: "s-1",
            name: "Northfield University",
            short_name: "NU",
          },
        },
      ],
      councils: [
        {
          council: {
            id: "c-1",
            name: "Interfraternity Council",
            council_type: "ifc",
            verified: true,
            school_id: "s-1",
            recruits: true,
          },
          offered: false,
          link: null,
        },
        {
          council: {
            id: "c-2",
            name: "Panhellenic",
            council_type: "ifc",
            verified: true,
            school_id: "s-1",
            recruits: true,
          },
          offered: true,
          link: { id: "l-2", status: "accepted", proposed_by_side: "council" },
        },
      ],
    };
    state.schools = [];
    state.mine = [{ school: { id: "s-1" } }];
    state.patch.mockResolvedValue({ data: {} });
    for (const fn of [
      state.link,
      state.decideSchool,
      state.request,
      state.decideCouncil,
    ]) {
      fn.mockResolvedValue({});
    }
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <Providers>
          <FrappUi>
            <SchoolAndCouncil />
          </FrappUi>
        </Providers>,
      );
    });
    return tree!;
  };
  const press = async (label: string) => {
    const node = tree!.root.find(
      (candidate) =>
        candidate.props.accessibilityLabel === label &&
        typeof candidate.props.onPress === "function",
    );
    await act(async () => node.props.onPress());
  };
  const has = (label: string) =>
    tree!.root.findAll(
      (candidate) =>
        candidate.props.accessibilityLabel === label &&
        typeof candidate.props.onPress === "function",
    ).length > 0;

  it("draws nothing for a member the read refuses", async () => {
    state.permissions = ["members:view"];
    await draw();
    expect(screenText(tree!)).toBe("");
  });

  it("shows a reader the school and councils, with no steps", async () => {
    state.permissions = READER;
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Northfield University");
    expect(said).toContain("Panhellenic");
    expect(has("Ask to join: Interfraternity Council")).toBe(false);
    expect(has("Leave council: Panhellenic")).toBe(false);
  });

  it("reads the notices about its councils while it is open (#8916)", async () => {
    await draw();
    expect(state.seen).toHaveBeenCalledWith(["council_link"], {
      enabled: true,
    });
  });

  it("asks to join a council, once it says what the council will see", async () => {
    await draw();
    await press("Ask to join: Interfraternity Council");
    expect(state.request).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Ask to join Interfraternity Council?");
    expect(screenText(tree!)).toContain(COUNCIL_ASK_WORDS.sees(true));
    await press("Ask to join");
    expect(state.request).toHaveBeenCalledWith("c-1");
  });

  it("takes an officer's school email first when none is confirmed (#8916)", async () => {
    state.mine = [];
    await draw();
    await press("Ask to join: Interfraternity Council");
    expect(has(SCHOOL_STEP_COPY.sendCode)).toBe(true);
    expect(state.request).not.toHaveBeenCalled();
  });

  it("answers a council's invitation in the question Needs you opens", async () => {
    const councils = state.data!.councils as Array<Record<string, unknown>>;
    councils[1]!.link = {
      id: "l-2",
      status: "proposed",
      proposed_by_side: "council",
      asked_by: null,
      created_at: "2026-12-23T12:00:00",
    };
    await draw();
    await press("Answer: Panhellenic");
    expect(screenText(tree!)).toContain("Join Panhellenic?");
    await press("Join");
    expect(state.patch).toHaveBeenCalledWith(
      "/v1/chapter/affiliations/councils/{linkId}",
      { params: { path: { linkId: "l-2" } }, body: { status: "accepted" } },
    );
  });

  it("still leaves a council while the chapter is chat only, and asks none (#8877)", async () => {
    state.chatOnly = true;
    await draw();
    expect(has("Ask to join: Interfraternity Council")).toBe(false);
    expect(has("Leave council: Panhellenic")).toBe(true);
    // And what the council sees stays theirs to change (#8921).
    expect(has("Recruitment chair, Choose a role")).toBe(true);
  });
  it("asks before leaving a council", async () => {
    await draw();
    await press("Leave council: Panhellenic");
    expect(state.decideCouncil).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Leave Panhellenic?");
    const confirm = tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityLabel === "Leave council" &&
          typeof node.props.onPress === "function",
      )
      .at(-1)!;
    await act(async () => confirm.props.onPress());
    expect(state.decideCouncil).toHaveBeenCalledWith({
      linkId: "l-2",
      status: "ended",
    });
  });

  it("picks a school from the sheet's search when none is linked", async () => {
    state.data = { schools: [], councils: [] };
    state.schools = [
      { id: "s-9", name: "Westbrook College", short_name: "WC" },
    ];
    await draw();
    expect(screenText(tree!)).toContain(
      "Your chapter isn't linked to a school yet.",
    );
    await press("Pick your school");
    const search = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Find your school" &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => search.props.onChangeText("West"));
    const row = tree!.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        screenText({ root: node } as never).includes("Westbrook College"),
    );
    await act(async () => row.props.onPress());
    expect(state.link).toHaveBeenCalledWith("s-9");
  });

  it("matches the council's jobs to the chapter's roles (#8921)", async () => {
    await draw();
    expect(screenText(tree!)).toContain("Officers your council can email");
    expect(screenText(tree!)).toContain("Jordan Ellis");
    const picker = tree!.root.find(
      (node) =>
        node.props.label === "Recruitment chair" &&
        typeof node.props.onToggle === "function",
    );
    await act(async () => picker.props.onToggle("r2"));
    expect(matches.toggle).toHaveBeenCalledWith("Recruitment chair", "r2");
  });

  it("shows a reader the matches as facts (#8921)", async () => {
    state.permissions = READER;
    await draw();
    expect(screenText(tree!)).toContain("Not matched yet");
    expect(
      tree!.root.findAll((node) => typeof node.props.onToggle === "function"),
    ).toHaveLength(0);
  });

  it("asks a chapter with a school and no council too, for who other chapters can message", async () => {
    state.data = { ...state.data, councils: [] };
    matches.data = { ...MATCHES, councils: [] };
    await draw();
    expect(screenText(tree!)).toContain("Officers other chapters can message");
  });
});
