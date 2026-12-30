import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import type { TeamReport } from "@repo/hooks";
import {
  FRAPP_TEAM_ONLY_CODE,
  moreLabel,
  NOT_FOUND_WORDS,
  TEAM_REPORT_WORDS as WORDS,
} from "@repo/validation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
const address = vi.hoisted(() => ({ search: "" }));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/team/reports",
  useSearchParams: () => new URLSearchParams(address.search),
}));

import { TeamReportsPage } from "./reports-page";

const NOW = new Date();
const ago = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60_000).toISOString();

const report = (over: Partial<TeamReport> = {}): TeamReport => ({
  id: "r1",
  created_at: ago(0),
  status: "open",
  closed_at: null,
  reason: "harassment",
  note: null,
  kind: "message",
  words: "nobody asked you",
  messages: [],
  attachments: { count: 0, kinds: [] },
  message_gone: false,
  where: {
    council_name: "State IFC",
    job: "Social chair",
    direct: false,
    group: false,
  },
  person: { name: "Jordan Ellis", chapter_name: "Delta Nu Rho" },
  reported_by: { name: "Avery Lin", chapter_name: "Beta Theta Omega" },
  stop: null,
  can_stop: true,
  ...over,
});

/** What a request and `declines` answer, which were in no conversation. */
const NOWHERE = { council_name: null, job: null, direct: false, group: false };

const ok = (data: unknown) => ({
  data,
  response: new Response(null, { status: 200 }),
});
const refused = (statusCode: number, message = "no", code?: string) => ({
  error: { statusCode, message, code },
  response: new Response(null, { status: statusCode }),
});

type Sent = { params: { query?: Record<string, string>; path?: object } };
const list = vi.fn<(query: Record<string, string>) => unknown>();
const files = vi.fn<() => unknown>();
const send = vi.fn<(path: string, sent: Sent) => Promise<unknown>>();

function Providers({ children }: { children: ReactNode }) {
  const client = {
    GET: async (path: string, { params }: Sent) =>
      path === "/v1/team/reports" ? list(params.query ?? {}) : files(),
    POST: send,
    PUT: send,
    DELETE: send,
  };
  return (
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={client as never} chapterId={null}>
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
}

const open = () =>
  render(
    <Providers>
      <TeamReportsPage />
    </Providers>,
  );
const shows = (...reports: TeamReport[]) =>
  list.mockImplementation(() => ok({ reports, next: null }));
const menu = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }));
const pick = (name: string) =>
  userEvent.click(screen.getByRole("menuitem", { name }));
const lineSaid = () =>
  toast.mock.calls.map(([said]) => (said as { line: string }).line);

beforeEach(() => {
  address.search = "";
  window.history.replaceState(null, "", "/team/reports");
  toast.mockReset();
  list.mockReset();
  files.mockReset();
  send.mockReset().mockResolvedValue(ok(undefined));
  shows(report());
});
afterEach(cleanup);

describe("Frapp's own reports", () => {
  it("shows a reported conversation as what they wrote there, with no message to remove", async () => {
    const said = ["hey", "why won't you answer", "last chance"];
    shows(
      report({
        kind: "conversation",
        words: null,
        message_gone: true,
        messages: said.map((words, index) => ({
          words,
          created_at: ago(said.length - index),
        })),
        where: { ...NOWHERE, direct: true },
      }),
    );
    open();
    const list = (await screen.findByText(said[0]!)).closest("ol")!;
    // Oldest first, as they were written.
    expect([...list.children].map((line) => line.textContent)).toEqual(said);
    expect(
      screen.getByText(
        WORDS.where("conversation", {
          ...NOWHERE,
          direct: true,
        })!,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(WORDS.messageGone)).toBeNull();
    await menu(moreLabel("Jordan Ellis"));
    expect(
      screen.queryByRole("menuitem", { name: WORDS.removeMessage }),
    ).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: WORDS.stop.week }),
    ).toBeInTheDocument();
  });

  it("shows who wrote it, their chapter, the words and the facts", async () => {
    shows(report({ note: "third time this week" }));
    open();
    const card = await screen.findByRole("listitem");
    for (const said of [
      "Jordan Ellis",
      "Delta Nu Rho",
      "nobody asked you",
      "Harassment",
      "third time this week",
      "Social chairs, State IFC",
      "Avery Lin, Beta Theta Omega",
    ]) {
      expect(within(card).getByText(said)).toBeInTheDocument();
    }
    expect(within(card).queryByText(WORDS.facts.stopped)).toBeNull();
  });

  it("shows a reported request as what it said, with no message to remove", async () => {
    shows(
      report({
        kind: "request",
        words: "swap weeks?",
        message_gone: true,
        where: NOWHERE,
      }),
    );
    open();
    const card = await screen.findByRole("listitem");
    for (const said of [
      "swap weeks?",
      "A request",
      "Avery Lin, Beta Theta Omega",
    ]) {
      expect(within(card).getByText(said)).toBeInTheDocument();
    }
    expect(within(card).queryByText(WORDS.messageGone)).toBeNull();
    await menu(moreLabel("Jordan Ellis"));
    expect(
      screen.queryByRole("menuitem", { name: WORDS.removeMessage }),
    ).toBeNull();
  });

  it("says a message was sent in a group, which no council has", async () => {
    shows(report({ where: { ...NOWHERE, group: true } }));
    open();
    const card = await screen.findByRole("listitem");
    expect(within(card).getByText("A group conversation")).toBeInTheDocument();
  });

  it("shows someone nobody reported as the count that filed it, and no more", async () => {
    shows(
      report({
        kind: "declines",
        reason: "other",
        words: null,
        message_gone: true,
        where: NOWHERE,
        reported_by: null,
      }),
    );
    open();
    const card = await screen.findByRole("listitem");
    expect(within(card).getByText(WORDS.declines)).toBeInTheDocument();
    for (const fact of ["reason", "where", "reportedBy"] as const) {
      expect(within(card).queryByText(WORDS.facts[fact])).toBeNull();
    }
    expect(within(card).queryByText(WORDS.accountGone)).toBeNull();
    expect(within(card).queryByText(WORDS.messageGone)).toBeNull();
    await menu(moreLabel("Jordan Ellis"));
    expect(
      screen.queryByRole("menuitem", { name: WORDS.removeMessage }),
    ).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: WORDS.stop.week }),
    ).toBeInTheDocument();
  });

  it("draws the cards' shape while they load, under the page's own name", () => {
    list.mockReturnValue(new Promise(() => {}));
    open();
    expect(
      screen.getByRole("status", { name: "Loading reports" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: WORDS.title })).toBeTruthy();
  });

  it("draws an address with nothing at it for anyone not on the team", async () => {
    list.mockImplementation(() => refused(403, "no", FRAPP_TEAM_ONLY_CODE));
    open();
    expect(await screen.findByText(NOT_FOUND_WORDS.line)).toBeInTheDocument();
    expect(screen.queryByText(WORDS.title)).toBeNull();
  });

  it("offers Try again when they didn't load, and shows them once they do", async () => {
    list.mockImplementationOnce(() => refused(500));
    open();
    expect(
      await screen.findByText("Couldn't load reports"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Jordan Ellis")).toBeInTheDocument();
  });

  it("keeps the view in the address, and reads the one it names", async () => {
    shows();
    open();
    expect(await screen.findByText(WORDS.empty.open)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Closed" }));
    expect(window.location.search).toBe("?view=closed");

    cleanup();
    address.search = "view=closed";
    open();
    expect(await screen.findByText(WORDS.empty.closed)).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith({ view: "closed" });
    await userEvent.click(screen.getByRole("tab", { name: "Open" }));
    expect(window.location.search).toBe("");
  });

  it("shows more when asked, and keeps what is there when more doesn't load", async () => {
    list.mockImplementation(({ before }) =>
      before
        ? ok({
            reports: [report({ id: "r2", words: "an older one" })],
            next: null,
          })
        : ok({ reports: [report()], next: "older" }),
    );
    open();
    await screen.findByText("nobody asked you");
    list.mockImplementationOnce(() => refused(500));
    fireEvent.click(screen.getByRole("button", { name: WORDS.showMore }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("an older one")).toBeInTheDocument();
    expect(screen.getByText("nobody asked you")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: WORDS.showMore })).toBeNull();
  });

  it("closes a report at once, and says so", async () => {
    open();
    const close = await screen.findByRole("button", { name: WORDS.close });
    shows();
    await userEvent.click(close);
    expect(await screen.findByText(WORDS.empty.open)).toBeInTheDocument();
    expect(send.mock.calls.map(([path]) => path)).toEqual([
      "/v1/team/reports/{id}/close",
    ]);
    await waitFor(() => expect(lineSaid()).toEqual([WORDS.done.close]));
  });

  it("keeps the card when an action fails, and says why", async () => {
    send.mockResolvedValue(refused(500));
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.close }),
    );
    await waitFor(() => expect(lineSaid()).toEqual([`${WORDS.failed.close}.`]));
    expect(screen.getByText("Jordan Ellis")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: WORDS.close })).toBeEnabled();
  });

  it.each([404, 409])("reads the list again after a %i", async (status) => {
    send.mockResolvedValue(refused(status, "This report is no longer open"));
    open();
    const close = await screen.findByRole("button", { name: WORDS.close });
    shows();
    await userEvent.click(close);
    expect(await screen.findByText(WORDS.empty.open)).toBeInTheDocument();
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  });

  it("asks before it removes a message", async () => {
    open();
    await menu("More for Jordan Ellis");
    await pick(WORDS.removeMessage);
    expect(send).not.toHaveBeenCalled();
    const ask = await screen.findByRole("dialog", {
      name: WORDS.confirmRemove.title,
    });
    await userEvent.click(within(ask).getByRole("button", { name: "Remove" }));
    expect(send.mock.calls[0]?.[0]).toBe(
      "/v1/team/reports/{id}/remove-message",
    );
    await waitFor(() => expect(lineSaid()).toEqual([WORDS.done.remove]));
  });

  it.each([
    [WORDS.stop.week, "Stop Jordan for a week?", "week"],
    [WORDS.stop.until_lifted, "Stop Jordan until you undo it?", "until_lifted"],
  ])("asks by name before it stops someone: %s", async (row, title, length) => {
    open();
    await menu("More for Jordan Ellis");
    await pick(row);
    const ask = await screen.findByRole("dialog", { name: title });
    await userEvent.click(within(ask).getByRole("button", { name: "Stop" }));
    expect(send).toHaveBeenCalledWith(
      "/v1/team/reports/{id}/stop",
      expect.objectContaining({ body: { for: length } }),
    );
    await waitFor(() => expect(lineSaid()).toEqual(["Jordan is stopped"]));
  });

  it("says how long someone is stopped for, and lets them write again at once", async () => {
    shows(report({ stop: { until: ago(-5.5) } }));
    open();
    expect(await screen.findByText("6 days left")).toBeInTheDocument();
    await menu("More for Jordan Ellis");
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent),
    ).toEqual([WORDS.liftStop, WORDS.removeMessage]);
    await pick(WORDS.liftStop);
    expect(send.mock.calls[0]?.[0]).toBe("/v1/team/reports/{id}/stop");
    await waitFor(() => expect(lineSaid()).toEqual(["Jordan can write again"]));
  });

  it("says a stop with no end lasts until it is undone, and forgets one that is over", async () => {
    shows(
      report({ stop: { until: null } }),
      report({ id: "r2", stop: { until: ago(1) } }),
    );
    open();
    expect(await screen.findByText(WORDS.untilUndone)).toBeInTheDocument();
    expect(screen.getAllByText(WORDS.facts.stopped)).toHaveLength(1);
  });

  it("offers no Remove once the message is gone, and no Stop once the account is", async () => {
    shows(
      report({ message_gone: true }),
      report({ id: "r2", person: null, can_stop: false, message_gone: true }),
    );
    open();
    expect(await screen.findAllByText(WORDS.messageGone)).toHaveLength(2);
    expect(screen.getByText(WORDS.accountGone)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: `More for ${WORDS.accountGone}` }),
    ).toBeNull();
    await menu("More for Jordan Ellis");
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent),
    ).toEqual([WORDS.stop.week, WORDS.stop.until_lifted]);
  });

  it("says how a closed one ended, and can still stop who wrote it", async () => {
    address.search = "view=closed";
    const closed_at = `${NOW.getFullYear()}-01-04T12:00:00`;
    shows(
      report({ status: "reviewed", closed_at }),
      report({
        id: "r2",
        status: "actioned",
        closed_at,
        message_gone: true,
        person: { name: "Riley Shaw", chapter_name: null },
        attachments: { count: 1, kinds: ["image/png"] },
      }),
    );
    open();
    expect(await screen.findByText("Closed January 4")).toBeInTheDocument();
    expect(screen.getByText("Message removed January 4")).toBeInTheDocument();
    expect(screen.queryByText(WORDS.messageGone)).toBeNull();
    // Its files are let go with it, so only that there was one is said.
    expect(screen.getByText("1 attachment")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Show attachments/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: WORDS.close })).toBeNull();
    await menu("More for Riley Shaw");
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent),
    ).toEqual([WORDS.stop.week, WORDS.stop.until_lifted]);
  });

  it("loads what was attached only when asked", async () => {
    shows(report({ attachments: { count: 1, kinds: ["application/pdf"] } }));
    files.mockReturnValueOnce(refused(500)).mockReturnValue(
      ok([
        {
          filename: "list.pdf",
          content_type: "application/pdf",
          byte_size: 2048,
          download_url: "https://files.example/list.pdf",
        },
      ]),
    );
    open();
    const show = await screen.findByRole("button", {
      name: /^Show attachments/,
    });
    expect(files).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(show));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("link", { name: /list\.pdf/ }),
    ).toHaveAttribute("href", "https://files.example/list.pdf");
  });
});
