import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  identities: [] as { provider: string; identity_data?: { email?: string } }[],
  identitiesFail: false,
  unlinkIdentity: vi.fn(),
  linkIdentity: vi.fn(),
  deleteAccount: vi.fn(),
  signOut: vi.fn(),
  confirmDrop: vi.fn(),
  alumni: { status: "ready", error: null, retry: () => {}, email: null } as {
    status: string;
    error: unknown;
    retry: () => void;
    email: string | null;
  },
  removeAlumni: vi.fn(),
  formOptions: null as object | null,
  form: {} as Record<string, unknown>,
}));
const toast = vi.hoisted(() => vi.fn());

// The beta list emptied, so a row hidden only while dues is beta-off would
// show here: these pin that the dues rows are gone, not hidden (#7928).
vi.mock("@repo/validation/beta-off-modules", () => ({
  BETA_OFF_MODULES: [],
  isBetaOffModule: () => false,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getUserIdentities: async () =>
        state.identitiesFail
          ? { data: null, error: new Error("no") }
          : { data: { identities: state.identities }, error: null },
      getUser: async () => ({
        data: { user: { email: "maya@example.edu" } },
      }),
      unlinkIdentity: state.unlinkIdentity,
      linkIdentity: state.linkIdentity,
    },
  }),
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: state.signOut,
}));
vi.mock("@/lib/desktop/bridge", () => ({ desktopBridge: () => null }));
vi.mock("../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: state.confirmDrop,
    dialog: null,
  }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useDeleteAccount: () => ({ mutateAsync: state.deleteAccount }),
  };
});

vi.mock("@repo/hooks/use-alumni-email", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAlumniEmail: () => state.alumni,
  useRemoveAlumniEmail: () => ({
    mutate: state.removeAlumni,
    isPending: false,
  }),
  useAlumniEmailForm: (options: object) => {
    state.formOptions = options;
    return state.form;
  },
}));

import { AccountPage } from "./account-page";

function draw() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<AccountPage />, { wrapper });
}

function row(name: string) {
  return within(
    screen
      .getByText(name, { selector: "div, span" })
      .closest("[class*='fr:min-h-row']")! as HTMLElement,
  );
}

/** Settings › Account in the new look (3F3, #7445; R15Settings). */
describe("Account", () => {
  beforeEach(() => {
    state.identities = [
      { provider: "email", identity_data: { email: "maya@example.edu" } },
      { provider: "google", identity_data: { email: "maya@example.edu" } },
    ];
    state.identitiesFail = false;
    for (const fn of [
      state.unlinkIdentity,
      state.linkIdentity,
      state.deleteAccount,
      state.signOut,
      state.confirmDrop,
      toast,
    ]) {
      fn.mockReset();
    }
    state.unlinkIdentity.mockResolvedValue({ error: null });
    state.linkIdentity.mockResolvedValue({ error: null });
    state.deleteAccount.mockResolvedValue(undefined);
    state.signOut.mockResolvedValue(undefined);
    state.confirmDrop.mockResolvedValue(true);
    state.removeAlumni.mockReset();
    state.alumni = {
      status: "ready",
      error: null,
      retry: vi.fn(),
      email: null,
    };
    state.form = {
      sentTo: null,
      email: "",
      setEmail: vi.fn(),
      code: "",
      setCode: vi.fn(),
      error: null,
      changed: false,
      pending: false,
      checking: false,
      wait: 0,
      main: { label: "Send code", unmet: null, press: vi.fn() },
      check: vi.fn(),
      resend: vi.fn(),
      useAnother: vi.fn(),
      reset: vi.fn(),
    };
  });

  it("lists how you sign in: a check on each you have, Link on one you don't", async () => {
    draw();
    await screen.findByText("Apple");
    expect(
      row("Email").getByRole("button", { name: "Connected" }),
    ).toBeInTheDocument();
    expect(
      row("Google").getByRole("button", { name: "Connected" }),
    ).toBeInTheDocument();
    await userEvent.click(
      row("Apple").getByRole("button", { name: "Link Apple" }),
    );
    expect(state.linkIdentity).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "apple" }),
    );
  });

  it("offers Unlink only while another way in is left, and asks first", async () => {
    draw();
    await screen.findByText("Apple");
    expect(row("Email").queryByRole("button", { name: /More for/ })).toBeNull();
    await userEvent.click(
      row("Google").getByRole("button", { name: "More for Google" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Unlink" }));
    expect(state.unlinkIdentity).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Unlink Google?" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Unlink" }),
    );
    await waitFor(() => expect(state.unlinkIdentity).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Google unlinked" }),
    );
  });

  it("offers no Unlink on the only way in", async () => {
    state.identities = [{ provider: "google" }];
    draw();
    await screen.findByText("Apple");
    expect(
      row("Google").queryByRole("button", { name: "More for Google" }),
    ).toBeNull();
  });

  it("says a failed read with a way to read it again", async () => {
    state.identitiesFail = true;
    draw();
    expect(
      await screen.findByText("Couldn't load how you sign in"),
    ).toBeInTheDocument();
  });

  it("asks before deleting the account, then deletes and signs out", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete account" }),
    );
    expect(state.deleteAccount).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete account" }),
    );
    await waitFor(() => expect(state.deleteAccount).toHaveBeenCalled());
    await waitFor(() => expect(state.signOut).toHaveBeenCalled());
    expect(assign).toHaveBeenCalledWith("/sign-in");
    vi.unstubAllGlobals();
  });

  it("signs out", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(state.signOut).toHaveBeenCalled());
    expect(assign).toHaveBeenCalledWith("/sign-in");
    vi.unstubAllGlobals();
  });

  it("says a Link that came back, once, and strips it", async () => {
    window.history.replaceState(
      null,
      "",
      "/preferences?section=account&linking=google",
    );
    draw();
    await screen.findByText("Apple");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Google linked" }),
    );
    expect(window.location.search).toBe("?section=account");
    window.history.replaceState(null, "", "/");
  });

  it("says why a Link failed", async () => {
    window.history.replaceState(
      null,
      "",
      "/preferences?section=account&linking=apple&linkError=identity_already_exists",
    );
    draw();
    await screen.findByText("Apple");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't link Apple\. /),
      }),
    );
    expect(window.location.search).toBe("?section=account");
    window.history.replaceState(null, "", "/");
  });

  it("adds an email for after graduation: the address, then its code (#8922)", async () => {
    const view = draw();
    await screen.findByText("Apple");
    await userEvent.click(row("None yet").getByRole("button", { name: "Add" }));
    const dialog = screen.getByRole("dialog", {
      name: "Email after graduation",
    });
    await userEvent.type(within(dialog).getByLabelText("Email"), "a");
    expect(state.form.setEmail).toHaveBeenCalledWith("a");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send code" }),
    );
    expect((state.form.main as { press: () => void }).press).toHaveBeenCalled();

    state.form = {
      ...state.form,
      sentTo: "ana@example.com",
      error: "That code isn't right.",
      wait: 40,
      main: { label: "Confirm", unmet: "Code needed", press: vi.fn() },
    };
    view.rerender(<AccountPage />);
    expect(dialog).toHaveTextContent("ana@example.com");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "That code isn't right.",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Send a new code" }),
    ).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Use another email" }),
    );
    expect(state.form.useAnother).toHaveBeenCalled();
  });

  it("offers Change and Remove on a confirmed one", async () => {
    state.alumni = { ...state.alumni, email: "ana@example.com" };
    draw();
    await screen.findByText("Apple");
    const its = row("ana@example.com");
    expect(its.getByRole("button", { name: "Confirmed" })).toBeInTheDocument();
    await userEvent.click(
      its.getByRole("button", { name: "More for Email after graduation" }),
    );
    expect(screen.getByRole("menuitem", { name: "Change" })).toBeVisible();
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    // It asks first, as Unlink does.
    expect(state.removeAlumni).not.toHaveBeenCalled();
    const asks = screen.getByRole("dialog", {
      name: "Remove your email after graduation?",
    });
    expect(asks).toHaveTextContent("ana@example.com");
    await userEvent.click(within(asks).getByRole("button", { name: "Remove" }));
    expect(state.removeAlumni).toHaveBeenCalledOnce();
  });

  it("has no My invoices row", () => {
    draw();
    expect(screen.queryByText("My invoices")).toBeNull();
  });
});
