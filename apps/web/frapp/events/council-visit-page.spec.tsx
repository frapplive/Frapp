import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_VISIT_WORDS as WORDS } from "@repo/hooks/council-visits";
import { FrappClientProvider } from "@repo/hooks";

/**
 * A council's event in a chapter's own Frapp (#8909): what an officer
 * arranges, what a member is told, and who came. The API is a stand-in at the
 * client.
 */
const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PUT: vi.fn(),
  DELETE: vi.fn(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "u-me",
  useMemberDisplayNames: () => ({
    nameFor: () => "Me",
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTaskWhoChoices: () => ({
    choices: Array.from({ length: 12 }, (_, index) => ({
      kind: "person",
      id: `u${index}`,
      name: `Member ${index}`,
      detail: null,
    })),
    loading: false,
  }),
}));
vi.mock("../calendar/calendar-panel", () => ({
  PANEL_MARK: "data-panel",
  usePanelBack: () => ({ to: "Calendar", onBack: vi.fn() }),
  usePanelDayBack: () => undefined,
}));

const { CouncilVisitPage } = await import("./council-visit-page");

const HOUR = 60 * 60_000;
const from = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString();
const VISIT = {
  id: "e1",
  name: "Hazing prevention",
  description: null,
  location: "Union 214",
  starts_at: from(48),
  ends_at: from(50),
  need_kind: "number",
  need_value: 8,
  need_roles: [],
  check_in_open: false,
  check_in_used: false,
  council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
  needed: 8,
  here: 0,
  people: 0,
  going: 1,
  my_pick: null as "going" | "cant" | null,
  my_roles: [],
  open_roles: [] as string[],
  my_check_in_at: null,
  going_people: [
    {
      user_id: "u-me",
      name: "Alex Kim",
      title: "Risk manager",
      cant: false,
      picked_by_name: "Jo Park",
    },
  ],
  roles: [] as object[],
  here_people: [] as object[],
};

const draw = async (visit: object, permissions = ["events:update"]) => {
  api.GET.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/v1/council-events/{id}"
          ? visit
          : path === "/v1/users/me/permissions"
            ? { permissions }
            : [],
    }),
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={api as never} chapterId="chi">
        <CouncilVisitPage eventId="e1" narrow={false} />
      </FrappClientProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Hazing prevention" });
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a council's event in a chapter", () => {
  it("says how many have to be there, and lets an officer change who goes", async () => {
    await draw(VISIT);
    expect(screen.getByText(WORDS.needed(8))).toBeInTheDocument();
    api.DELETE.mockResolvedValue({ data: { ...VISIT, going_people: [] } });
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.remove("Alex Kim") }),
    );
    await waitFor(() =>
      expect(api.DELETE.mock.calls[0]![1].params.path).toEqual({
        id: "e1",
        userId: "u-me",
      }),
    );
    expect(await screen.findByText(WORDS.nobodyPicked)).toBeInTheDocument();
  });

  it("shows a member who is going, and nothing to change", async () => {
    await draw(VISIT, ["members:view"]);
    expect(screen.getByText("Alex Kim")).toBeInTheDocument();
    expect(screen.queryByText(WORDS.addPeople)).toBeNull();
    expect(
      screen.queryByRole("button", { name: WORDS.remove("Alex Kim") }),
    ).toBeNull();
  });

  it("lets a picked member say they can't make it, and take it back", async () => {
    await draw({ ...VISIT, my_pick: "going" }, ["members:view"]);
    expect(screen.getByText(WORDS.youreGoing)).toBeInTheDocument();
    expect(screen.getByText(WORDS.pickedBy("Jo Park"))).toBeInTheDocument();
    api.PUT.mockResolvedValue({ data: { ...VISIT, my_pick: "cant" } });
    await userEvent.click(screen.getByRole("button", { name: WORDS.cant }));
    expect(await screen.findByText(WORDS.youCant)).toBeInTheDocument();
    expect(api.PUT.mock.calls[0]![1].body).toEqual({ cant: true });
    expect(
      screen.getByRole("button", { name: WORDS.canAfterAll }),
    ).toBeInTheDocument();
  });

  it("asks who fills a role nobody holds, and lets an officer send someone else for one that is held", async () => {
    await draw({
      ...VISIT,
      need_kind: "roles",
      going_people: [],
      roles: [
        {
          label: "President",
          people: [{ user_id: "u1", name: "Jo Park" }],
          chosen: false,
        },
        { label: "Social chair", people: [], chosen: false },
      ],
    });
    expect(screen.getByText("Jo Park")).toBeInTheDocument();
    expect(
      await screen.findByRole("button", {
        name: WORDS.changeFor("President"),
      }),
    ).toBeVisible();
    api.PUT.mockResolvedValue({ data: VISIT });
    await userEvent.click(
      await screen.findByRole("button", {
        name: WORDS.chooseFor("Social chair"),
      }),
    );
    await userEvent.click(await screen.findByText("Member 3"));
    await waitFor(() =>
      expect(api.PUT.mock.calls[0]![1].body).toEqual({
        label: "Social chair",
        user_id: "u3",
      }),
    );
  });

  it("lists who isn't here at an event asked of everyone, a few at first", async () => {
    await draw({
      ...VISIT,
      starts_at: from(-1),
      ends_at: from(1),
      need_kind: "percent",
      need_value: 80,
      needed: 10,
      here: 1,
      people: 1,
      check_in_open: true,
      check_in_used: true,
      going_people: [],
      here_people: [
        {
          id: "p1",
          user_id: "u0",
          name: "Member 0",
          title: null,
          roles: [],
          typed: false,
          checked_in_at: from(-1),
        },
      ],
    });
    expect(screen.getByText(WORDS.here("1 of 10"))).toBeInTheDocument();
    expect(screen.getByText("Member 1")).toBeInTheDocument();
    expect(screen.queryByText("Member 11")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: WORDS.showAll }));
    expect(screen.getByText("Member 11")).toBeInTheDocument();
  });
});
