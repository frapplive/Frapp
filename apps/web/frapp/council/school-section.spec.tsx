import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { FrappClientProvider } from "@repo/hooks";
import {
  COUNCIL_SCHOOL_WORDS as WORDS,
  SCHOOL_PAGE_WORDS,
} from "@repo/hooks/council-school";

/** The school addresses on a council's People (#8827). The API is a stand-in
 * at the client; the form's state is real. */
const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
}));
const access = vi.hoisted(() => ({
  value: { kind: "council", permissions: ["*"] as string[] },
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: access.value }),
}));

const { SchoolSection } = await import("./school-section");

const SHARES = "/v1/council/school-shares";
const DANA = {
  id: "share-1",
  email: "dana@northfield.edu",
  pieces: ["numbers", "chapter_numbers", "chapters"],
  created_at: "2027-01-02T00:00:00.000Z",
  mail_due_at: null,
  opened_at: null,
  opened_by_name: null,
};
const school = (over: object = {}) => ({
  domains: ["northfield.edu"],
  recruits: true,
  shares: [DANA],
  ...over,
});
const PREVIEW = {
  council_id: "council-1",
  council_name: "Interfraternity Council",
  council_mark_text: null,
  term: "Spring 2027",
  shared_by: null,
  pieces: ["numbers", "names", "emails", "phones", "joined", "picks"],
  numbers: { signed_up: 412, joined: 31 },
  chapters: [],
  candidates: [
    {
      id: "p1",
      first_name: "Owen",
      last_name: "Bradley",
      preferred_name: null,
      class_year: 2030,
      registered_at: "2027-01-02T00:00:00.000Z",
      school_email: "owen@northfield.edu",
      phone: null,
      has_phone: true,
      joined: [],
      forms: [],
      picked: [],
    },
  ],
  officers: [],
};
const reads = (answer: object) =>
  api.GET.mockImplementation((path: string) =>
    Promise.resolve({ data: path === SHARES ? answer : PREVIEW }),
  );
const draw = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={api as never} chapterId="council-1">
        <SchoolSection />
      </FrappClientProvider>
    </QueryClientProvider>,
  );
const openAdd = async () => {
  await userEvent.click(await screen.findByRole("button", { name: WORDS.add }));
  return within(await screen.findByRole("dialog"));
};

beforeEach(() => {
  vi.clearAllMocks();
  access.value = { kind: "council", permissions: ["*"] };
  reads(school());
});

describe("the school on a council's People", () => {
  it("lists each address with what it sees and whether it was opened", async () => {
    draw();
    expect(await screen.findByText("dana@northfield.edu")).toBeInTheDocument();
    expect(screen.getByText("Numbers, chapters")).toBeInTheDocument();
    expect(screen.getByText(WORDS.notOpened)).toBeInTheDocument();
  });

  it("is only for who runs a council's recruitment, and reads none of it for others", () => {
    access.value = { kind: "council", permissions: ["members:view"] };
    const { container, unmount } = draw();
    expect(container).toBeEmptyDOMElement();
    unmount();
    access.value = { kind: "chapter", permissions: ["*"] };
    expect(draw().container).toBeEmptyDOMElement();
    // The council's own record is the shell's read, not this section's.
    expect(api.GET.mock.calls.map(([path]) => path)).not.toContain(SHARES);
  });

  it("shares numbers alone until a name is ticked, and a column ticks names", async () => {
    draw();
    const dialog = await openAdd();
    expect(await dialog.findByText("412")).toBeInTheDocument();
    expect(dialog.queryByText("Owen Bradley")).not.toBeInTheDocument();
    await userEvent.click(dialog.getByLabelText("School emails"));
    expect(dialog.getByLabelText("Candidates' names and class")).toBeChecked();
    expect(await dialog.findByText("Owen Bradley")).toBeInTheDocument();
    await userEvent.click(dialog.getByLabelText("Candidates' names and class"));
    expect(dialog.getByLabelText("School emails")).not.toBeChecked();
    expect(dialog.queryByText("Owen Bradley")).not.toBeInTheDocument();
  });

  it("refuses an address off campus, and keeps saying so while ticks change", async () => {
    draw();
    const dialog = await openAdd();
    await userEvent.type(
      dialog.getByLabelText(WORDS.address),
      "dana@gmail.com",
    );
    await userEvent.tab();
    const refusal = "Use an address ending in @northfield.edu.";
    expect(await dialog.findByText(refusal)).toBeInTheDocument();
    await userEvent.click(dialog.getByLabelText("Council officers"));
    expect(dialog.getByText(refusal)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: WORDS.add }));
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("adds an address with just what was ticked", async () => {
    draw();
    const dialog = await openAdd();
    await userEvent.type(
      dialog.getByLabelText(WORDS.address),
      "fsl@northfield.edu",
    );
    api.POST.mockResolvedValue({
      data: school({
        shares: [DANA, { ...DANA, id: "share-2", email: "fsl@northfield.edu" }],
      }),
    });
    await userEvent.click(dialog.getByRole("button", { name: WORDS.add }));
    expect(api.POST).toHaveBeenCalledWith(SHARES, {
      body: {
        email: "fsl@northfield.edu",
        pieces: ["numbers", "chapter_numbers", "chapters"],
      },
    });
    expect(await screen.findByText("fsl@northfield.edu")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says why the server refused it, once, and re-reads the list", async () => {
    draw();
    const dialog = await openAdd();
    await userEvent.type(
      dialog.getByLabelText(WORDS.address),
      "dana@northfield.edu",
    );
    api.POST.mockResolvedValue({
      error: { statusCode: 409, code: "council_school.exists" },
    });
    await userEvent.click(dialog.getByRole("button", { name: WORDS.add }));
    expect(
      await dialog.findByText("You already share with that address."),
    ).toBeInTheDocument();
    expect(api.POST).toHaveBeenCalledTimes(1);
    const lists = api.GET.mock.calls.filter(([path]) => path === SHARES);
    expect(lists).toHaveLength(2);
  });

  it("says so when the ticks make an empty page", async () => {
    draw();
    const dialog = await openAdd();
    await dialog.findByText("412");
    await userEvent.click(dialog.getByLabelText("Sign-up numbers"));
    await userEvent.click(dialog.getByLabelText("Chapters"));
    expect(dialog.getByLabelText("Numbers by chapter")).not.toBeChecked();
    expect(dialog.getByText(SCHOOL_PAGE_WORDS.nothing)).toBeInTheDocument();
  });

  it("asks before it stops sharing", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", {
        name: WORDS.actions("dana@northfield.edu"),
      }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.stop }),
    );
    expect(api.DELETE).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("dialog"));
    api.DELETE.mockResolvedValue({ data: school({ shares: [] }) });
    await userEvent.click(dialog.getByRole("button", { name: WORDS.stop }));
    await waitFor(() =>
      expect(
        screen.getByText(EMPTY_PLACES.schoolShares.line),
      ).toBeInTheDocument(),
    );
  });

  it("only stops sharing while the council isn't paying", async () => {
    api.GET.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === "/v1/chapters/current" ? { chat_only: true } : school(),
      }),
    );
    draw();
    await userEvent.click(
      await screen.findByRole("button", {
        name: WORDS.actions("dana@northfield.edu"),
      }),
    );
    expect(
      await screen.findByRole("menuitem", { name: WORDS.stop }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: WORDS.change })).toBeNull();
    expect(
      screen.queryByRole("button", { name: WORDS.add, hidden: true }),
    ).toBeNull();
  });

  it("offers nothing about candidates on a council that doesn't recruit", async () => {
    reads(school({ recruits: false, shares: [] }));
    draw();
    const dialog = await openAdd();
    expect(dialog.queryByLabelText("Sign-up numbers")).not.toBeInTheDocument();
    expect(
      dialog.queryByLabelText("Numbers by chapter"),
    ).not.toBeInTheDocument();
    expect(dialog.getByLabelText("Council officers")).toBeInTheDocument();
  });
});
