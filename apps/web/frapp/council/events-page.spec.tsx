import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import { CALENDAR_WORDS, FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  councilEventWebHref,
  moreLabel,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";

/**
 * A council's Calendar and one event on it (#8909): what an officer can do,
 * what everyone else reads, and the words an event ends on. The API is a
 * stand-in at the client; the page state is real.
 */
const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PUT: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
}));
const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  copied: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: "council",
      recruitmentModel: "open_bidding",
    },
  }),
}));
vi.mock("@repo/ui/web/copy", () => ({ copyText: state.copied }));

const { CouncilEventsPage } = await import("./events-page");
const { CouncilEventRecord } = await import("./event-record");

// At noon, so what began an hour ago began today whenever this runs.
vi.useFakeTimers({ toFake: ["Date"], now: new Date().setHours(12, 0, 0, 0) });
const HOUR = 60 * 60_000;
const from = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString();
const chapter = (id: string, name: string, here: number) => ({
  id,
  name,
  mark_text: null,
  color: "#3E7BD6",
  needed: 8,
  here,
  people: here,
});
const RUNNING = {
  id: "e1",
  name: "Hazing prevention",
  description: null,
  location: "Union 214",
  starts_at: from(-1),
  ends_at: from(1),
  chapter_ids: null,
  need_kind: "number",
  need_value: 8,
  need_roles: [],
  check_in_open: false,
  check_in_used: false,
  chapters: [chapter("chi", "Chi Phi", 3), chapter("beta", "Beta Theta Pi", 8)],
  people: 11,
};
const OVER = {
  ...RUNNING,
  starts_at: from(-30),
  ends_at: from(-28),
  check_in_used: true,
};
const CHAPTER = {
  people: [
    {
      id: "p1",
      name: "Ana Diaz",
      title: "President",
      roles: [],
      typed: false,
      checked_in_at: from(-1),
    },
    {
      id: "p2",
      name: "Sam Ortiz",
      title: null,
      roles: [],
      typed: true,
      checked_in_at: from(-1),
    },
  ],
  semester: [
    { id: "x", name: "Kickoff", starts_at: from(-300), needed: 8, here: 8 },
    { id: "y", name: "Summit", starts_at: from(-200), needed: 8, here: 2 },
  ],
};
let event: object = RUNNING;
let list: object[] = [RUNNING];
/** The council itself, as `GET /v1/chapters/current` answers it. */
let council: object = {};

const draw = (at = "/council-events") => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return inShell({
    at,
    draw: ({ address }) =>
      recordAt(address) ? <CouncilEventRecord /> : <CouncilEventsPage />,
    wrapper: ({ children }) => (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={api as never} chapterId="council-1">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });
};
const PARAMS = WEB_ADDRESS_PARAMS.councilEvents;
const open = (chapterId?: string) =>
  draw(
    addressWith(councilEventWebHref("e1"), {
      [PARAMS.chapter]: chapterId ?? null,
    }),
  );
const calendar = () => screen.getByRole("heading", { name: "Calendar" });
const back = (to: string) =>
  userEvent.click(screen.getByRole("button", { name: `Back to ${to}` }));

beforeEach(() => {
  vi.clearAllMocks();
  dropAllKeptDrafts();
  state.permissions = ["*"];
  event = RUNNING;
  list = [RUNNING];
  council = { name: "Northfield IFC" };
  api.GET.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/v1/chapters/current"
          ? council
          : path === "/v1/council/events"
            ? list
            : path === "/v1/council/events/{id}"
              ? event
              : path.endsWith("/links")
                ? {
                    screen: "https://x.test/event-code/k",
                    picture: "https://x",
                  }
                : path.endsWith("/chapters/{chapterId}")
                  ? CHAPTER
                  : [],
    }),
  );
});

describe("a council's Calendar", () => {
  it("draws what is coming as tickets that say what each chapter sends, and opens one", async () => {
    draw();
    const row = await screen.findByText("Hazing prevention");
    expect(
      screen.getByText("Union 214 · 8 from each chapter"),
    ).toBeInTheDocument();
    await userEvent.click(row);
    expect(spotOf(await screen.findByText("11 of 16 here"))).toBe("side");
    expect(spotOf(calendar())).toBe("middle");
    await userEvent.click(
      screen.getByRole("button", { name: /^Close Hazing prevention/ }),
    );
    expect(shown()).toMatchObject({ address: "/council-events", over: null });
  });

  it("gives New event to the officers who run it, and to nobody else", async () => {
    state.permissions = ["members:view"];
    draw();
    await screen.findByText("Hazing prevention");
    expect(screen.queryByRole("button", { name: /New/ })).toBeNull();
  });

  it("tells a member who can't open the calendar so, and reads nothing", async () => {
    state.permissions = [];
    draw();
    expect(await screen.findByText(WORDS.noAccess)).toBeInTheDocument();
    expect(
      api.GET.mock.calls.filter(([path]) => path === "/v1/council/events"),
    ).toHaveLength(0);
  });

  it("starts New event on the day picked on the wall", async () => {
    draw();
    await screen.findByText("Hazing prevention");
    const last = [...document.querySelectorAll<HTMLElement>("[data-day]")].at(
      -1,
    )!;
    await userEvent.click(last);
    await userEvent.click(
      screen.getAllByRole("button", { name: /New event/ })[0]!,
    );
    const form = screen
      .getByRole("textbox", { name: WORDS.name })
      .closest("section")!;
    expect(spotOf(form)).toBe("middle");
    expect(spotOf(calendar())).toBe("side");
    const [year, month, day] = last.dataset.day!.split("-").map(Number);
    expect(form).toHaveTextContent(
      new Date(year!, month! - 1, day).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
    );
  });

  it("is read only while the council isn't paying", async () => {
    council = {
      name: "Northfield IFC",
      chat_only: true,
      chat_only_since: "2026-10-31",
    };
    draw();
    expect(
      await screen.findByText(/^Northfield IFC's plan ended October 31/),
    ).toBeInTheDocument();
    expect(await screen.findByText("Hazing prevention")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New/ })).toBeNull();
  });

  it("says the calendar didn't load, and reads it again", async () => {
    api.GET.mockResolvedValue({ error: { statusCode: 500, message: "no" } });
    draw();
    expect(
      await screen.findByText(CALENDAR_WORDS.cantLoad),
    ).toBeInTheDocument();
  });

  it("makes an event asking a percent of every chapter", async () => {
    const user = userEvent.setup();
    api.POST.mockResolvedValue({ data: RUNNING });
    draw();
    await screen.findByText("Hazing prevention");
    await user.click(screen.getByRole("button", { name: /New event/ }));
    await user.type(
      screen.getByRole("textbox", { name: WORDS.name }),
      "Risk training",
    );
    // Four answers, so a phone's window draws them on two lines.
    expect(
      screen.getByRole("radiogroup", { name: WORDS.eachSends }),
    ).toHaveClass("fr:flex-wrap");
    await user.click(screen.getByText(WORDS.percent));
    await user.type(
      screen.getByRole("textbox", { name: new RegExp(`^${WORDS.percent}`) }),
      "80",
    );
    await user.click(screen.getByRole("button", { name: WORDS.create }));
    await waitFor(() => expect(api.POST).toHaveBeenCalled());
    expect(api.POST.mock.calls[0]![1].body).toMatchObject({
      name: "Risk training",
      chapter_ids: null,
      need_kind: "percent",
      need_value: 80,
    });
    // Saved, so the event has the form's place.
    expect(await screen.findByText("11 of 16 here")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: WORDS.name })).toBeNull();
    expect(shown().address).toBe(councilEventWebHref("e1"));
  });
});

describe("one event", () => {
  it("counts each chapter, the short ones first, and opens its names", async () => {
    open();
    // Beta sent its eight and Chi Phi three, of sixteen asked for.
    expect(await screen.findByText("11 of 16 here")).toBeInTheDocument();
    expect(screen.getByText("8 from each chapter")).toBeInTheDocument();
    const rows = screen
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
    expect(rows.findIndex((row) => row.includes("Chi Phi"))).toBeLessThan(
      rows.findIndex((row) => row.includes("Beta Theta Pi")),
    );
    const spot = spotOf(screen.getByText("Chi Phi"));
    await userEvent.click(
      screen.getByRole("button", { name: "Chi Phi, 3 of 8" }),
    );
    // In the event's own pane, with an arrow back to it.
    expect(spotOf(await screen.findByText("Ana Diaz"))).toBe(spot);
    expect(screen.queryByText("11 of 16 here")).toBeNull();
    await back("Hazing prevention");
    expect(await screen.findByText("11 of 16 here")).toBeInTheDocument();
    expect(shown().address).toBe(councilEventWebHref("e1"));
  });

  it("edits in the middle, and comes back to the event once saved", async () => {
    api.PUT.mockResolvedValue({ data: RUNNING });
    api.PATCH.mockResolvedValue({ data: RUNNING });
    draw();
    await userEvent.click(await screen.findByText("Hazing prevention"));
    await userEvent.click(
      await screen.findByRole("button", { name: moreLabel(RUNNING.name) }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: WORDS.edit }));
    const name = await screen.findByRole("textbox", { name: WORDS.name });
    expect(spotOf(name)).toBe("middle");
    await userEvent.type(name, " two");
    await userEvent.click(screen.getByRole("button", { name: WORDS.save }));
    expect(await screen.findByText("11 of 16 here")).toBeInTheDocument();
    expect(shown()).toMatchObject({
      address: councilEventWebHref("e1"),
      over: { address: "/council-events" },
    });
  });

  it("holds one chapter and thirty the same way", async () => {
    event = { ...RUNNING, chapters: [chapter("chi", "Chi Phi", 3)] };
    const one = open();
    expect(await screen.findByText("3 of 8 here")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    one.unmount();
    event = {
      ...RUNNING,
      chapters: Array.from({ length: 30 }, (_, at) =>
        chapter(`c${at}`, `Chapter ${at}`, at % 9),
      ),
    };
    open();
    await screen.findByText("Chapter 29");
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
  });

  it("is only its ticket where no chapter is asked", async () => {
    event = { ...RUNNING, chapter_ids: [], chapters: [], people: 0 };
    open();
    expect(await screen.findByText(WORDS.councilOnly)).toBeInTheDocument();
    expect(screen.queryByText(WORDS.chapters)).toBeNull();
    expect(screen.queryByText(/ here$/)).toBeNull();
    expect(screen.queryByRole("button", { name: WORDS.checkIn })).toBeNull();
  });

  it("opens check-in, and copies the link for a slide", async () => {
    const user = userEvent.setup();
    api.PUT.mockResolvedValue({ data: { ...RUNNING, check_in_open: true } });
    open();
    await user.click(
      await screen.findByRole("button", { name: WORDS.checkIn }),
    );
    expect(screen.getByText(WORDS.checkInClosed)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: WORDS.checkIn }));
    expect(await screen.findByText(WORDS.checkInOpen)).toBeInTheDocument();
    expect(api.PUT.mock.calls[0]![1].body).toEqual({ open: true });
    await user.click(screen.getByText(WORDS.copyLink));
    expect(state.copied.mock.calls[0]![0]).toBe("https://x.test/event-code/k");
  });

  it("shows a council member the counts, and nothing to press", async () => {
    state.permissions = ["members:view"];
    open("chi");
    await screen.findByText("11 of 16 here");
    expect(screen.queryByRole("button", { name: WORDS.checkIn })).toBeNull();
    expect(
      screen.queryByRole("button", { name: moreLabel(RUNNING.name) }),
    ).toBeNull();
    // The names behind a chapter are the officers', even from its address.
    expect(screen.queryByText("Ana Diaz")).toBeNull();
    await userEvent.click(screen.getByText("Chi Phi"));
    expect(screen.getByText("11 of 16 here")).toBeInTheDocument();
  });

  it("keeps the names and takes the rest away while it isn't paying", async () => {
    council = { name: "Northfield IFC", chat_only: true };
    open("chi");
    expect(await screen.findByText("Ana Diaz")).toBeInTheDocument();
    await back("Hazing prevention");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: WORDS.checkIn })).toBeNull(),
    );
    expect(
      await screen.findByRole("button", { name: WORDS.download }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: moreLabel(RUNNING.name) }),
    ).toBeNull();
  });

  it("ends as Short and Full, with the names to download", async () => {
    event = OVER;
    open();
    expect(
      await screen.findByText("11 came · 1 of 2 chapters sent enough"),
    ).toBeInTheDocument();
    expect(screen.getByText(WORDS.short, { selector: "h2,h3" })).toBeVisible();
    expect(screen.getByText(WORDS.full, { selector: "h2,h3" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: WORDS.download }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: WORDS.checkIn })).toBeNull();
  });

  it("asks before deleting, and says the names go with it", async () => {
    const user = userEvent.setup();
    api.DELETE.mockResolvedValue({});
    open();
    await user.click(
      await screen.findByRole("button", { name: moreLabel(RUNNING.name) }),
    );
    await user.click(screen.getByRole("menuitem", { name: WORDS.delete }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(WORDS.deleteUsedLine)).toBeInTheDocument();
    expect(api.DELETE).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: WORDS.delete }),
    );
    await waitFor(() => expect(shown().address).toBe("/council-events"));
  });

  it("says a deleted event is gone, not that it failed", async () => {
    api.GET.mockResolvedValue({
      error: {
        statusCode: 404,
        code: "council_event.not_found",
        message: "gone",
      },
    });
    open();
    expect(await screen.findByText(WORDS.gone)).toBeInTheDocument();
    // No ticket says the name, so the header does.
    expect(screen.getByRole("heading", { name: "Event" })).not.toHaveClass(
      "fr:sr-only",
    );
  });
});

describe("one chapter at it", () => {
  it("names who came, and only a typed name can be taken off", async () => {
    const user = userEvent.setup();
    api.DELETE.mockResolvedValue({});
    open("chi");
    expect(await screen.findByText("Ana Diaz")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: moreLabel("Ana Diaz") }),
    ).toBeNull();
    expect(screen.getByText(WORDS.semesterFull(1, 2))).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: moreLabel("Sam Ortiz") }),
    );
    await user.click(screen.getByRole("menuitem", { name: WORDS.removeName }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: WORDS.remove,
      }),
    );
    await waitFor(() =>
      expect(api.DELETE.mock.calls[0]![1].params.path).toEqual({
        id: "e1",
        personId: "p2",
      }),
    );
  });

  it("opens one of its events in the same pane, with an arrow back to it", async () => {
    open("chi");
    await userEvent.click(await screen.findByText("Summit"));
    expect(shown().address).toContain("event=y");
    await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
    expect(await screen.findByText("Ana Diaz")).toBeInTheDocument();
  });
});
