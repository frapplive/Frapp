import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterCouncilMatches } from "@repo/hooks/council-officers";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  data: null as Record<string, unknown> | null,
  failed: false,
  seen: vi.fn(),
  link: vi.fn(),
  decideSchool: vi.fn(),
  request: vi.fn(),
  decideCouncil: vi.fn(),
  mine: [] as Array<{ school: { id: string } }>,
  patch: vi.fn(),
  schools: [] as Array<Record<string, unknown>>,
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

/** Whether the open chapter is chat only (#8877). */
const plan = vi.hoisted(() => ({ chatOnly: false }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => plan.chatOnly,
  useReadOnlyNotice: () =>
    plan.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAffiliations: (options?: { enabled?: boolean }) => ({
    data: options?.enabled === false ? undefined : (state.data ?? undefined),
    isError: state.failed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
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
import { SchoolAndCouncil } from "./chapter-profile-affiliations";

const school = (status: string) => ({
  link_id: "school-link",
  status,
  school: { id: "school-1", name: "Northfield University", short_name: "NU" },
});
const council = (
  id: string,
  name: string,
  link: Record<string, unknown> | null,
  offered = false,
) => ({
  council: {
    id,
    name,
    council_type: "ifc",
    verified: true,
    school_id: "school-1",
    recruits: true,
  },
  offered,
  link,
});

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

beforeEach(() => {
  matches.data = MATCHES;
  plan.chatOnly = false;
});

describe("Chapter profile › School and council", () => {
  beforeEach(() => {
    state.permissions = OFFICER;
    state.failed = false;
    state.offline = false;
    state.data = {
      schools: [school("active")],
      councils: [
        council("c-1", "Interfraternity Council", null),
        council(
          "c-2",
          "Panhellenic",
          { id: "l-2", status: "accepted", proposed_by_side: "council" },
          true,
        ),
        council("c-3", "Multicultural Council", {
          id: "l-3",
          status: "proposed",
          proposed_by_side: "council",
          asked_by: null,
          created_at: "2026-12-23T12:00:00",
        }),
      ],
    };
    for (const fn of [
      state.link,
      state.decideSchool,
      state.request,
      state.decideCouncil,
    ]) {
      fn.mockReset().mockResolvedValue({});
    }
    state.schools = [];
    state.mine = [{ school: { id: "school-1" } }];
    state.patch.mockReset().mockResolvedValue({ data: {} });
    toast.mockReset();
  });

  it("draws nothing for a member the read refuses", () => {
    state.permissions = ["members:view"];
    const { container } = render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a reader the school and councils as facts, with no steps", () => {
    state.permissions = READER;
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(screen.getByText("Northfield University")).toBeInTheDocument();
    expect(screen.getByText("Panhellenic")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask to join/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Unlink school/ })).toBeNull();
    expect(
      screen.getAllByRole("button", { name: /View only/ }).length,
    ).toBeGreaterThan(0);
  });

  it("reads the notices about its councils while it is open (#8916)", () => {
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(state.seen).toHaveBeenCalledWith(["council_link"], {
      enabled: true,
    });
  });

  it("lists suggested councils first, each with where its link stands", () => {
    render(<SchoolAndCouncil />, { wrapper: Providers });
    const names = screen
      .getAllByRole("listitem")
      .map((row) => row.textContent ?? "");
    const councils = names.filter((text) => /Council|Panhellenic/.test(text));
    expect(councils[0]).toMatch(/Panhellenic.*Member/);
    expect(councils[1]).toMatch(/Interfraternity Council/);
  });

  const askToJoin = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      screen.getByRole("button", {
        name: "Ask to join: Interfraternity Council",
      }),
    );
    return screen.findByRole("dialog", {
      name: "Ask to join Interfraternity Council?",
    });
  };

  it("asks to join a council, once it says what the council will see", async () => {
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    const dialog = await askToJoin(user);
    expect(state.request).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(COUNCIL_ASK_WORDS.sees(true));
    await user.click(
      within(dialog).getByRole("button", { name: "Ask to join" }),
    );
    expect(state.request).toHaveBeenCalledWith("c-1");
  });

  it("takes an officer's school email first when none is confirmed (#8916)", async () => {
    state.mine = [];
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    await askToJoin(user);
    expect(
      await screen.findByRole("textbox", { name: SCHOOL_STEP_COPY.emailLabel }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: SCHOOL_STEP_COPY.sendCode }),
    ).toBeInTheDocument();
    expect(state.request).not.toHaveBeenCalled();
  });

  it("answers a council's invitation in the question Needs you opens", async () => {
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    await user.click(
      screen.getByRole("button", { name: "Answer: Multicultural Council" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Join Multicultural Council?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(state.patch).toHaveBeenCalledWith(
        "/v1/chapter/affiliations/councils/{linkId}",
        {
          params: { path: { linkId: "l-3" } },
          body: { status: "declined" },
        },
      ),
    );
  });

  it("cancels its own request in one press", async () => {
    state.data = {
      schools: [school("active")],
      councils: [
        council("c-4", "Interfraternity Council", {
          id: "l-4",
          status: "proposed",
          proposed_by_side: "chapter",
          asked_by: null,
          created_at: "2026-12-23T12:00:00",
        }),
      ],
    };
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    await user.click(
      screen.getByRole("button", {
        name: "Cancel request: Interfraternity Council",
      }),
    );
    expect(state.decideCouncil).toHaveBeenCalledWith({
      linkId: "l-4",
      status: "ended",
    });
  });

  it("still answers and leaves a council while the chapter is chat only, and asks none (#8877)", async () => {
    plan.chatOnly = true;
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(screen.queryByRole("button", { name: /^Ask to join/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Leave council: Panhellenic" }),
    ).toBeInTheDocument();
    // And what the council sees stays theirs to change (#8921).
    expect(
      screen.getByRole("button", { name: /Recruitment chair/ }),
    ).toBeEnabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Answer: Multicultural Council" }),
    );
    expect(await screen.findByRole("button", { name: "Join" })).toBeEnabled();
  });

  it("asks before leaving a council, from a quiet button, not a one-item menu", async () => {
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Leave council: Panhellenic" }),
    );
    expect(state.decideCouncil).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Leave Panhellenic?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Leave council" }),
    );
    expect(state.decideCouncil).toHaveBeenCalledWith({
      linkId: "l-2",
      status: "ended",
    });
  });

  it("asks before unlinking the school", async () => {
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    await user.click(
      screen.getByRole("button", {
        name: "Unlink school: Northfield University",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Unlink Northfield University?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Unlink school" }),
    );
    expect(state.decideSchool).toHaveBeenCalledWith({
      linkId: "school-link",
      status: "ended",
    });
  });

  it("confirms or declines the school Frapp proposed, and holds councils until then", async () => {
    state.data = { schools: [school("proposed")], councils: [] };
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(
      screen.getByText("Confirm your school to see its councils."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.decideSchool).toHaveBeenCalledWith({
      linkId: "school-link",
      status: "active",
    });
    await user.click(screen.getByRole("button", { name: "Not our school" }));
    expect(state.decideSchool).toHaveBeenLastCalledWith({
      linkId: "school-link",
      status: "declined",
    });
  });

  it("picks a school from a search when none is linked", async () => {
    state.data = { schools: [], councils: [] };
    state.schools = [
      { id: "school-9", name: "Westbrook College", short_name: "WC" },
    ];
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(
      screen.getByText("Your chapter isn't linked to a school yet."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pick your school" }));
    await user.type(
      await screen.findByPlaceholderText("Find your school"),
      "West",
    );
    await user.click(await screen.findByText("Westbrook College"));
    expect(state.link).toHaveBeenCalledWith("school-9");
  });

  it("says a failed step in the API's words", async () => {
    state.request.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    render(<SchoolAndCouncil />, { wrapper: Providers });
    const dialog = await askToJoin(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Ask to join" }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalled());
  });

  it("matches the council's jobs to the chapter's roles (#8921)", async () => {
    render(<SchoolAndCouncil />, { wrapper: Providers });
    const section = screen
      .getByText("Officers your council can email")
      .closest("section") as HTMLElement;
    expect(within(section).getByText("Jordan Ellis")).toBeVisible();
    await userEvent.click(
      within(section).getByRole("button", { name: /Recruitment chair/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: /Rush Chair/ }));
    expect(matches.toggle).toHaveBeenLastCalledWith("Recruitment chair", "r2");
    await userEvent.click(
      screen.getByRole("option", { name: "We don't have this" }),
    );
    expect(matches.toggle).toHaveBeenLastCalledWith(
      "Recruitment chair",
      "none",
    );
  });

  it("shows a reader the matches as facts (#8921)", () => {
    state.permissions = READER;
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(screen.getByText("Not matched yet")).toBeVisible();
    expect(screen.queryByRole("button", { name: /President/ })).toBeNull();
  });

  it("asks a chapter with a school and no council too, for who other chapters can message", () => {
    state.data = { ...state.data, councils: [] };
    matches.data = { ...MATCHES, councils: [] };
    const { unmount } = render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(
      screen.getByText("Officers other chapters can message"),
    ).toBeVisible();
    unmount();
    state.data = { ...state.data, schools: [] };
    render(<SchoolAndCouncil />, { wrapper: Providers });
    expect(
      screen.queryByText("Officers other chapters can message"),
    ).toBeNull();
  });
});
