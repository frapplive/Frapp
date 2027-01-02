import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { drawQr } from "@repo/formatting/qr";
import { COUNCIL_FORM_WORDS as WORDS } from "@repo/hooks/council-form";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import { FrappClientProvider } from "@repo/hooks";
import { moreLabel } from "@repo/validation";

/** The council's sign-up form for its officers (#8802): what it shares, and
 * what only the people who run recruitment can change. The API is a stand-in
 * at the client; the page state is real. */
const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
}));

const member = vi.hoisted(() => ({ permissions: ["*"] as string[] }));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: member.permissions,
      enabledModules: {},
      kind: "council",
      recruitmentModel: "formal",
    },
  }),
}));

const { CouncilFormPage } = await import("./form-page");

const code = (label: string) => ({
  id: `id-${label}`,
  label,
  path: `/f/abc?src=${label}`,
  created_at: "2027-01-02T00:00:00.000Z",
});
const SETTINGS = {
  form: { id: "form-1", slug: "abc", path: "/f/abc", is_open: true },
  labels: [code("quad-table")],
  approved: true,
  takes_signups: true,
  opens_at: null,
  chapters: 22,
  left_off: [] as string[],
};
const LIST = "/v1/council/recruitment/pnms";
const PEOPLE = [
  { forms: [{ chapter_id: null, label: "quad-table", filled_at: "" }] },
  { forms: [{ chapter_id: "dr", label: null, filled_at: "" }] },
];
/** The form's read answers this, beside the list it counts from. */
const reads = (form: object, list: object = { data: { candidates: PEOPLE } }) =>
  api.GET.mockImplementation((path: string) =>
    Promise.resolve(path === LIST ? list : form),
  );

const draw = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={api as never} chapterId="council-1">
        <CouncilFormPage />
      </FrappClientProvider>
    </QueryClientProvider>,
  );
const more = () =>
  screen.queryByRole("button", { name: moreLabel(WORDS.title) });

/** The code on show, by the place it is for. */
const codeFor = (place: string) =>
  screen.queryByRole("img", { name: FORM_CODE_WORDS.qrFor(place) });

beforeEach(() => {
  vi.clearAllMocks();
  member.permissions = ["*"];
  reads({ data: SETTINGS });
});

describe("the council's sign-up form page", () => {
  it("shows the link, and each place with how many it brought", async () => {
    draw();
    expect(await screen.findByText(/\/f\/abc$/)).toBeInTheDocument();
    const quad = screen.getByText("Quad table").closest("[role=listitem]")!;
    expect(
      await within(quad as HTMLElement).findByText("1"),
    ).toBeInTheDocument();
    // The season that matters now, whichever one the list was left on.
    expect(
      api.GET.mock.calls.find(([path]) => path === LIST)![1],
    ).toMatchObject({ params: { query: {} } });
    expect(screen.getByText(WORDS.chapterForms)).toBeInTheDocument();
  });

  it("says a count didn't load, rather than that nobody came", async () => {
    reads({ data: SETTINGS }, { error: { status: 500, message: "no" } });
    draw();
    expect(
      (await screen.findAllByRole("img", { name: WORDS.notCounted })).length,
    ).toBe(3);
  });

  it("draws a place's own code once it is picked", async () => {
    draw();
    await userEvent.click(await screen.findByText("Quad table"));
    expect(codeFor("Quad table")!.querySelector("path")).toHaveAttribute(
      "d",
      drawQr(`${window.location.origin}/f/abc?src=quad-table`, { mark: true })
        .path,
    );
    // The council's form has no page to print yet.
    expect(
      screen.queryByRole("button", { name: FORM_CODE_WORDS.print }),
    ).toBeNull();
  });

  it("adds a code and shows it", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.newCode }),
    );
    api.POST.mockResolvedValue({
      data: { ...SETTINGS, labels: [...SETTINGS.labels, code("instagram")] },
    });
    await userEvent.type(
      screen.getByLabelText(WORDS.newCodeField),
      "Instagram",
    );
    await userEvent.click(screen.getByRole("button", { name: WORDS.addCode }));
    expect(api.POST).toHaveBeenCalledWith(
      "/v1/council/recruitment/form/labels",
      { body: { label: "Instagram" } },
    );
    await waitFor(() => expect(codeFor("Instagram")).toBeInTheDocument());
  });

  it("keeps the dialog and the typed name when a code is refused", async () => {
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: WORDS.newCode }),
    );
    api.POST.mockResolvedValue({
      error: {
        status: 409,
        code: "interest_form.label.exists",
        message: "The form already has a quad-table code.",
      },
    });
    const field = screen.getByLabelText(WORDS.newCodeField);
    await userEvent.type(field, "Quad table");
    await userEvent.click(screen.getByRole("button", { name: WORDS.addCode }));
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(field).toHaveValue("Quad table");
    expect(screen.getByText(WORDS.codeTaken("Quad table"))).toBeInTheDocument();
  });

  it("stops sign-ups from the menu, and takes them again from the strip", async () => {
    draw();
    await screen.findByText("Quad table");
    const stopped = {
      ...SETTINGS,
      takes_signups: false,
      form: { ...SETTINGS.form, is_open: false },
    };
    api.PATCH.mockResolvedValueOnce({ data: stopped });
    await userEvent.click(more()!);
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.stop }),
    );
    expect(await screen.findByText(WORDS.stopped)).toBeInTheDocument();
    api.PATCH.mockResolvedValueOnce({ data: SETTINGS });
    await userEvent.click(screen.getByRole("button", { name: WORDS.start }));
    await waitFor(() =>
      expect(screen.queryByText(WORDS.stopped)).not.toBeInTheDocument(),
    );
    expect(api.PATCH.mock.calls.map((call) => call[1].body.is_open)).toEqual([
      false,
      true,
    ]);
  });

  it("asks before it replaces the link", async () => {
    draw();
    await screen.findByText("Quad table");
    await userEvent.click(more()!);
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.replace }),
    );
    expect(await screen.findByText(WORDS.replaceLine)).toBeInTheDocument();
    expect(api.POST).not.toHaveBeenCalled();
    api.POST.mockResolvedValue({
      data: { ...SETTINGS, form: { ...SETTINGS.form, path: "/f/new" } },
    });
    await userEvent.click(screen.getByRole("button", { name: WORDS.replace }));
    expect(await screen.findByText(/\/f\/new$/)).toBeInTheDocument();
  });

  it("only shares for someone who can't run recruitment", async () => {
    reads({
      data: { ...SETTINGS, form: { ...SETTINGS.form, is_open: false } },
    });
    member.permissions = ["council:recruitment_view"];
    draw();
    await screen.findByText(WORDS.stopped);
    expect(
      screen.getByRole("button", { name: FORM_CODE_WORDS.fullScreen }),
    ).toBeEnabled();
    expect(more()).toBeNull();
    for (const name of [WORDS.newCode, WORDS.start]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("tells someone who can't open Recruitment so, and reads nothing", async () => {
    member.permissions = ["members:view"];
    draw();
    expect(
      await screen.findByText(COUNCIL_RECRUITMENT_WORDS.noAccess),
    ).toBeInTheDocument();
    expect(
      api.GET.mock.calls.filter(([path]) =>
        String(path).startsWith("/v1/council/"),
      ),
    ).toHaveLength(0);
  });

  it("offers another try when it didn't load", async () => {
    reads({ error: { status: 500, message: "no" } });
    draw();
    expect(await screen.findByText(WORDS.cantLoad)).toBeInTheDocument();
    reads({ data: SETTINGS });
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Quad table")).toBeInTheDocument();
  });
});
