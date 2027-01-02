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
  emails: {} as ReturnType<typeof useContactEmails>,
  preferEmail: vi.fn(),
  removeEmail: vi.fn(),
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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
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
  uploadsDropNotice: () => null,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useDeleteAccount: () => ({ mutateAsync: state.deleteAccount }),
  };
});

/** Whether a council gets their email (#8921); null for most people. */
const council = vi.hoisted(() => ({
  coming: false,
  share: null as {
    failed: false;
    label: string;
    shared: boolean;
    pending: boolean;
    set: (shared: boolean) => void;
  } | null,
}));
vi.mock("@repo/hooks/use-council-officers", () => ({
  useCouncilEmailSwitch: () => council.share,
  useCouncilEmailComing: () => council.coming,
}));

vi.mock("@repo/hooks/use-contact-email", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useContactEmails: () => state.emails,
  usePreferContactEmail: () => ({
    mutate: state.preferEmail,
    isPending: false,
  }),
  useRemoveContactEmail: () => ({
    mutate: state.removeEmail,
    isPending: false,
  }),
  useContactEmailForm: (options: object) => {
    state.formOptions = options;
    return state.form;
  },
}));

import {
  contactEmailRows,
  type useContactEmails,
} from "@repo/hooks/use-contact-email";
import { AccountPage } from "./account-page";

/** Signs in with one, added another. */
const MINE = {
  email: "maya@school.edu",
  contact_emails: ["maya@example.com"],
};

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
      .closest(".ui-row-row")! as HTMLElement,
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
    state.preferEmail.mockReset();
    state.removeEmail.mockReset();
    state.emails = {
      status: "ready",
      coming: false,
      error: null,
      retry: vi.fn(),
      rows: contactEmailRows(MINE),
      full: null,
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
      await screen.findByRole("button", { name: "Delete account" }),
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

  it("holds Session back while a council's switch over it is read (#9265)", async () => {
    council.coming = true;
    draw();
    await screen.findByText("Apple");
    expect(screen.getByRole("button", { name: "Add email" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    council.coming = false;
  });

  it("holds each part back while one over it is read (#9265)", async () => {
    state.emails = { ...state.emails, coming: true };
    draw();
    // The emails stand beside Sign in, and under it only once it is read.
    const beside = screen
      .getByRole("button", { name: "Add email" })
      .closest("section")!.parentElement;
    expect(beside).toHaveClass("fr:@max-two-up:hidden");
    await screen.findByText("Apple");
    expect(beside).not.toHaveClass("fr:@max-two-up:hidden");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("signs out", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: "Sign out" }),
    );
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

  it("adds an email: the address, then its code (#8944)", async () => {
    const view = draw();
    await screen.findByText("Apple");
    await userEvent.click(screen.getByRole("button", { name: "Add email" }));
    const dialog = screen.getByRole("dialog", {
      name: "Add email",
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

  it("marks the preferred email, and offers Make preferred and Remove on another", async () => {
    draw();
    await screen.findByText("Apple");
    const mine = row("maya@school.edu");
    expect(mine.getByText("Preferred")).toBeInTheDocument();
    // The one you sign in with has nothing to do while it is preferred.
    expect(mine.queryByRole("button")).toBeNull();

    const other = row("maya@example.com");
    expect(other.queryByText("Preferred")).toBeNull();
    const more = other.getByRole("button", {
      name: "More for maya@example.com",
    });
    await userEvent.click(more);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Make preferred" }),
    );
    expect(state.preferEmail.mock.calls[0]![0]).toBe("maya@example.com");

    await userEvent.click(more);
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    // It asks first, as Unlink does.
    expect(state.removeEmail).not.toHaveBeenCalled();
    const asks = screen.getByRole("dialog", { name: "Remove this email?" });
    expect(asks).toHaveTextContent("maya@example.com");
    await userEvent.click(within(asks).getByRole("button", { name: "Remove" }));
    expect(state.removeEmail.mock.calls[0]![0]).toBe("maya@example.com");
  });

  it("greys Add email when there is no room for another", async () => {
    state.emails = { ...state.emails, full: "5 emails added" };
    draw();
    await userEvent.click(
      await screen.findByRole("button", { name: "Add email" }),
    );
    expect(screen.queryByRole("dialog", { name: "Add email" })).toBeNull();
  });

  it("has no My invoices row", () => {
    draw();
    expect(screen.queryByText("My invoices")).toBeNull();
  });

  it("lets a council's officer stop sharing their email (#8921)", async () => {
    const { unmount } = draw();
    await screen.findByRole("button", { name: "Add email" });
    expect(screen.queryByRole("switch")).toBeNull();
    unmount();
    const set = vi.fn();
    council.share = {
      failed: false,
      label: "Share your email with Interfraternity Council",
      shared: true,
      pending: false,
      set,
    };
    draw();
    await userEvent.click(
      await screen.findByRole("switch", {
        name: "Share your email with Interfraternity Council",
      }),
    );
    expect(set).toHaveBeenCalledWith(false);
    council.share = null;
  });
});
