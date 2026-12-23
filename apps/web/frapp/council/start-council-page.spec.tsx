import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Start a council in the new Frapp (3H step 3, #7695). */
const state = vi.hoisted(() => ({
  schools: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null as unknown,
  },
  memberships: [] as unknown[],
  create: vi.fn(),
  select: vi.fn(async () => true),
  push: vi.fn(),
  assign: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMySchools: () => ({ ...state.schools, refetch: vi.fn() }),
  useAccessibleChapters: () => ({ data: state.memberships }),
  useCreateCouncil: () => ({ mutateAsync: state.create, isPending: false }),
  // The school email step's own reads (`school-verify.spec.tsx` walks it).
  useSchoolSearch: () => ({ data: undefined, isPending: false }),
  useStartSchoolVerification: () => ({ mutateAsync: vi.fn() }),
  useConfirmSchoolVerification: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: async () => true,
    dialog: null,
  }),
}));

const { StartCouncilPage } = await import("./start-council-page");

const RPI = {
  id: "school-rpi",
  name: "Rensselaer Polytechnic Institute",
  short_name: "RPI",
};
const mine = (school: Record<string, unknown> = RPI) => ({
  school,
  status: "member",
});

beforeEach(() => {
  vi.clearAllMocks();
  state.schools = {
    data: [mine()],
    isPending: false,
    isError: false,
    isFetching: false,
    error: null,
  };
  state.memberships = [{ chapter_id: "c1" }];
  state.create.mockResolvedValue({ id: "council-1", name: "RPI IFC" });
  state.select.mockResolvedValue(true);
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign: state.assign },
  });
});

async function pick(label: string, option: string) {
  await userEvent.click(
    screen.getByRole("button", { name: new RegExp(label) }),
  );
  await userEvent.click(
    await screen.findByRole("option", { name: new RegExp(option) }),
  );
}

const startButton = () => screen.getByRole("button", { name: "Start council" });

describe("Start a council", () => {
  // With no verified school, the school email step stands in for the form
  // in the same pane (#8150), and Start council isn't offered yet.
  it("with no verified school, asks for the school email first", () => {
    state.schools.data = [];
    render(<StartCouncilPage />);
    expect(
      screen.getByText("Starting a council takes a verified school email."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "School" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start council" })).toBeNull();
  });

  it("names the council after its type until the founder types one", async () => {
    render(<StartCouncilPage />);
    const name = screen.getByRole("textbox", { name: "Council name" });
    expect(name).toHaveValue("");
    await pick("Council type", "Interfraternity Council");
    expect(name).toHaveValue("RPI IFC");
    await pick("Council type", "Panhellenic");
    expect(name).toHaveValue("RPI Panhellenic");
    await userEvent.clear(name);
    await userEvent.type(name, "Our IFC");
    await pick("Council type", "Interfraternity Council");
    expect(name).toHaveValue("Our IFC");
  });

  it("waits on the Terms, saying so, and starts once they're agreed", async () => {
    render(<StartCouncilPage />);
    await pick("Council type", "Interfraternity Council");
    await pick("Your title", "President");
    expect(startButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Terms not agreed")).toBeInTheDocument();
    await userEvent.click(startButton());
    expect(state.create).not.toHaveBeenCalled();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Council's website or Instagram" }),
      " @northfieldifc ",
    );
    await userEvent.click(screen.getByRole("checkbox"));
    expect(startButton()).not.toHaveAttribute("aria-disabled");
    await userEvent.click(startButton());
    expect(state.create).toHaveBeenCalledWith({
      school_id: "school-rpi",
      council_type: "ifc",
      name: "RPI IFC",
      title_key: "president",
      reference: "@northfieldifc",
      accept_terms_privacy: true,
    });
    expect(state.select).toHaveBeenCalledWith("council-1");
    expect(state.assign).toHaveBeenCalledWith("/messages");
  });

  it("starts nothing from Enter while something is missing", async () => {
    render(<StartCouncilPage />);
    await userEvent.type(
      screen.getByRole("textbox", { name: "Council name" }),
      "Our IFC{Enter}",
    );
    expect(state.create).not.toHaveBeenCalled();
    // Said under the Type row once Start was asked for.
    expect(
      screen
        .getAllByText("Pick a council type.")
        .some((node) => !node.closest("[hidden]")),
    ).toBe(true);
  });

  it("clears a title the new type doesn't have", async () => {
    render(<StartCouncilPage />);
    await pick("Council type", "Interfraternity Council");
    await pick("Your title", "President");
    await pick("Council type", "Panhellenic");
    await userEvent.click(screen.getByRole("checkbox"));
    expect(startButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getAllByText("Title needed").length).toBeGreaterThan(0);
  });

  it("sends a title of the founder's own words", async () => {
    render(<StartCouncilPage />);
    await pick("Council type", "Interfraternity Council");
    await pick("Your title", "Something else");
    await userEvent.type(
      screen.getByRole("textbox", { name: "Your title, as you'd write it" }),
      "Rush Chair",
    );
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(startButton());
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title_key: "custom",
        custom_title: "Rush Chair",
      }),
    );
  });

  it("opens a council made but not opened, rather than making a second", async () => {
    state.select.mockResolvedValueOnce(false);
    render(<StartCouncilPage />);
    await pick("Council type", "Interfraternity Council");
    await pick("Your title", "President");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(startButton());
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "RPI IFC is set up, but it didn't open.",
        }),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Open RPI IFC" }));
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.select).toHaveBeenCalledTimes(2);
    expect(state.assign).toHaveBeenCalledWith("/messages");
  });

  it("lets a founder with several schools pick one", async () => {
    state.schools.data = [
      mine(),
      mine({ id: "school-suny", name: "SUNY Albany", short_name: "UAlbany" }),
    ];
    render(<StartCouncilPage />);
    // Asked to pick one, never told to verify an address they have.
    expect(screen.getByText("School needed")).toBeInTheDocument();
    await pick("School", "SUNY Albany");
    await pick("Council type", "Interfraternity Council");
    expect(screen.getByRole("textbox", { name: "Council name" })).toHaveValue(
      "UAlbany IFC",
    );
  });

  it("closes back to the founder's space, or to joining with none", async () => {
    const { unmount } = render(<StartCouncilPage />);
    await userEvent.click(screen.getByRole("button", { name: /Close/ }));
    expect(state.push).toHaveBeenLastCalledWith("/messages");
    unmount();
    state.memberships = [];
    render(<StartCouncilPage />);
    await userEvent.click(screen.getByRole("button", { name: /Close/ }));
    expect(state.push).toHaveBeenLastCalledWith("/join");
  });
});
