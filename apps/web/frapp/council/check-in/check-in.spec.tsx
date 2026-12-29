import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_CHECK_IN_WORDS as WORDS } from "@repo/hooks/council-check-in";
import { FrappClientProvider } from "@repo/hooks";

/** The big screen and what its code opens in a browser (#8909). */
const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
const session = vi.hoisted(() => ({ state: "signed-out" }));
vi.mock("../../start/use-start-session", () => ({
  useStartSession: () => session,
}));

const { CodeScreen } = await import("./code-screen");
const { CheckInPage } = await import("./check-in-page");

const COUNCIL = {
  id: "c",
  name: "Interfraternity Council",
  mark_text: "IFC",
  color: "#6C2D7E",
};
const CHI = { id: "chi", name: "Chi Phi", mark_text: null, color: "#C2473D" };
const START = {
  pass: "pass-1",
  event: { id: "e1", name: "Hazing prevention" },
  council: COUNCIL,
  chapters: [
    CHI,
    { id: "beta", name: "Beta Theta Pi", mark_text: null, color: "#C2473D" },
  ],
  roles: [],
};
const DONE = {
  event: START.event,
  council: COUNCIL,
  chapter: CHI,
  checked_in_at: "2027-02-02T19:04:00.000Z",
  already: false,
};
const SCREEN = {
  council: COUNCIL,
  name: "Hazing prevention",
  open: true,
  code: {
    url: "https://x.test/check-in?council=e1&t=1",
    rotates_in_ms: 20_000,
    window_ms: 30_000,
  },
  people: 11,
  chapters: [
    { ...CHI, lit: false },
    {
      id: "beta",
      name: "Beta Theta Pi",
      mark_text: null,
      color: "#3E7BD6",
      lit: true,
    },
  ],
};

const draw = (page: ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={api as never}>{page}</FrappClientProvider>
    </QueryClientProvider>,
  );
const answers = (by: Record<string, unknown>) =>
  api.POST.mockImplementation((path: string) =>
    Promise.resolve(by[path.split("/").at(-1)!]),
  );
const scan = () => draw(<CheckInPage eventId="e1" token="code-1" />);

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  session.state = "signed-out";
});

describe("the big screen", () => {
  it("shows the code, the count, and which chapters have sent enough", async () => {
    api.GET.mockResolvedValue({ data: SCREEN });
    draw(<CodeScreen screenKey="k" />);
    expect(
      await screen.findByRole("img", { name: WORDS.codeLabel }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: WORDS.scan })).toBeVisible();
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByLabelText("Beta Theta Pi")).toHaveAttribute("data-lit");
    expect(screen.getByLabelText("Chi Phi")).not.toHaveAttribute("data-lit");
    // The first read says the page opened.
    expect(api.GET.mock.calls[0]![1].params.query).toEqual({ opening: "true" });
  });

  it("holds no code while check-in is closed", async () => {
    api.GET.mockResolvedValue({ data: { ...SCREEN, open: false, code: null } });
    draw(<CodeScreen screenKey="k" />);
    expect(
      await screen.findByRole("heading", { name: WORDS.closed }),
    ).toBeVisible();
    expect(screen.queryByRole("img", { name: WORDS.codeLabel })).toBeNull();
  });

  it("says a deleted event's link no longer works", async () => {
    api.GET.mockResolvedValue({
      error: { statusCode: 404, code: "council_event.not_found", message: "" },
    });
    draw(<CodeScreen screenKey="k" />);
    expect(await screen.findByText(WORDS.screenGone)).toBeInTheDocument();
  });
});

describe("a scan in a browser", () => {
  it("checks a signed-in member in, with nothing to fill in", async () => {
    session.state = "signed-in";
    answers({
      start: { data: START },
      mine: {
        data: {
          here: {
            ...DONE,
            check_in_id: "x",
            need_kind: "number",
            needed: 8,
            here: 3,
            here_people: [],
          },
        },
      },
    });
    scan();
    expect(await screen.findByText(WORDS.youreHere)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: START.event.name }),
    ).toBeVisible();
    expect(screen.getByText("3 of 8")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("takes a name and a chapter from anyone else, then the next person", async () => {
    const user = userEvent.setup();
    answers({ start: { data: START }, typed: { data: DONE } });
    scan();
    await user.type(await screen.findByLabelText(WORDS.name), "Sam Ortiz");
    await user.click(screen.getByText(WORDS.pickChapter));
    await user.click(await screen.findByRole("option", { name: /Chi Phi/ }));
    await user.click(screen.getByRole("button", { name: WORDS.submit }));
    expect(await screen.findByText(WORDS.youreHere)).toBeVisible();
    expect(screen.getByText(/^Sam Ortiz · /)).toBeInTheDocument();
    expect(
      api.POST.mock.calls.find(([path]) => path.endsWith("/typed"))![1].body,
    ).toMatchObject({ pass: "pass-1", name: "Sam Ortiz", chapter_id: "chi" });
    await user.click(screen.getByRole("button", { name: WORDS.someoneElse }));
    expect(screen.getByLabelText(WORDS.name)).toHaveValue("");
    expect(screen.getByText("Chi Phi")).toBeInTheDocument();
  });

  it("keeps the scan through signing in, and comes back to it", async () => {
    answers({ start: { data: START }, mine: { data: { here: null } } });
    const first = scan();
    const link = await screen.findByRole("link", { name: WORDS.signIn });
    const back = new URL(link.getAttribute("href")!, "https://x.test");
    expect(back.searchParams.get("redirectTo")).toMatch(
      /^\/check-in\?council=e1&/,
    );
    first.unmount();

    session.state = "signed-in";
    api.POST.mockClear();
    scan();
    await waitFor(() => expect(api.POST).toHaveBeenCalled());
    expect(api.POST.mock.calls.map(([path]) => path)).toEqual([
      "/v1/council-check-ins/mine",
    ]);
  });

  it("sends the code again for someone who scanned before check-in opened", async () => {
    answers({
      start: {
        error: {
          statusCode: 403,
          code: "council_check_in.closed",
          message: "",
        },
      },
    });
    scan();
    expect(
      await screen.findByRole("heading", { name: WORDS.closed }),
    ).toBeVisible();
    answers({ start: { data: START } });
    await userEvent.click(screen.getByRole("button", { name: WORDS.tryAgain }));
    expect(await screen.findByLabelText(WORDS.name)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: START.event.name }),
    ).toBeVisible();
  });

  it("says a code from earlier has changed", async () => {
    answers({
      start: {
        error: { statusCode: 403, code: "council_check_in.code", message: "" },
      },
    });
    scan();
    expect(
      await screen.findByRole("heading", { name: WORDS.changed }),
    ).toBeVisible();
    expect(screen.getByText(WORDS.changedLine)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: WORDS.tryAgain })).toBeNull();
  });
});
