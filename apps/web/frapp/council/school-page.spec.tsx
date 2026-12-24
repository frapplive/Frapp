import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { SCHOOL_PAGE_WORDS as WORDS } from "@repo/hooks/council-school";
import { DELETE_ACCOUNT_WORDS, moreLabel } from "@repo/validation";

/** What a council shares with its school, at `/school` (#8827). */
const h = vi.hoisted(() => ({
  GET: vi.fn(),
  session: "signed-in",
  recheck: vi.fn(),
  signOut: vi.fn(),
  download: vi.fn(),
}));
vi.mock("../start/use-start-session", () => ({
  useStartSession: () => ({
    state: h.session,
    userId: h.session === "signed-in" ? "user-1" : null,
    email: h.session === "signed-in" ? "dana@northfield.edu" : null,
    recheck: h.recheck,
  }),
}));
vi.mock("../start/sign-in-here", () => ({
  SignInHere: ({ line, path }: { line: string; path: string }) => (
    <>
      <p>{line}</p>
      <p>{`in:${path}`}</p>
    </>
  ),
}));
vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  signOutCurrentSession: h.signOut,
}));
vi.mock("../download", () => ({ downloadBlob: h.download }));

const { CouncilSchoolPage } = await import("./school-page");

const page = (over: object = {}) => ({
  council_id: "council-1",
  council_name: "Interfraternity Council",
  council_mark_text: null,
  term: "Spring 2027",
  shared_by: "Jordan Reyes",
  pieces: ["numbers", "chapter_numbers", "chapters"],
  numbers: { signed_up: 412, joined: 31 },
  chapters: [
    { id: "dr", name: "Delta Rho", mark_text: null, interested: 44, joined: 2 },
  ],
  candidates: null,
  officers: null,
  ...over,
});
const draw = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={h as never} chapterId={null}>
        <CouncilSchoolPage />
      </FrappClientProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.session = "signed-in";
  h.signOut.mockResolvedValue(undefined);
  h.GET.mockResolvedValue({ data: [page()] });
});

describe("the school's page", () => {
  it("asks for the address the council added, and comes back here", () => {
    h.session = "signed-out";
    draw();
    expect(screen.getByText(WORDS.signInLine)).toBeInTheDocument();
    expect(screen.getByText("in:/school")).toBeInTheDocument();
    expect(h.GET).not.toHaveBeenCalled();
  });

  it("shows the numbers and the one list shared, with no switch", async () => {
    draw();
    expect(
      await screen.findByRole("heading", { name: "Interfraternity Council" }),
    ).toBeInTheDocument();
    expect(screen.getByText("412")).toBeInTheDocument();
    expect(screen.getByText("Delta Rho")).toBeInTheDocument();
    expect(
      screen.queryByRole("radiogroup", { name: WORDS.views }),
    ).not.toBeInTheDocument();
  });

  it("downloads the list on show", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.download }),
    );
    const [blob, name] = h.download.mock.calls[0]!;
    expect(await (blob as Blob).text()).toContain("Delta Rho");
    expect(name).toMatch(/\.csv$/);
  });

  it("signs out of a shared computer", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.signOut }),
    );
    expect(h.signOut).toHaveBeenCalled();
    expect(h.recheck).toHaveBeenCalled();
  });

  it("says which address is signed in when nothing is shared with it", async () => {
    h.GET.mockResolvedValue({ data: [] });
    draw();
    expect(await screen.findByText(WORDS.noneTitle)).toBeInTheDocument();
    expect(
      screen.getByText(WORDS.signedInAs("dana@northfield.edu")),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: WORDS.otherAccount }),
    );
    expect(h.recheck).toHaveBeenCalled();
  });

  it("moves between councils when more than one shares with them", async () => {
    h.GET.mockResolvedValue({
      data: [
        page(),
        page({ council_id: "council-2", council_name: "Panhellenic Council" }),
      ],
    });
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Council/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Panhellenic Council" }),
    );
    expect(
      screen.getByRole("heading", { name: "Panhellenic Council" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["with a page", [page()]],
    ["with nothing shared", []],
  ])("offers to delete the account, %s", async (_, pages) => {
    h.GET.mockResolvedValue({ data: pages });
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: moreLabel("your account") }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: DELETE_ACCOUNT_WORDS.action,
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: DELETE_ACCOUNT_WORDS.title }),
    ).toBeInTheDocument();
  });
});
