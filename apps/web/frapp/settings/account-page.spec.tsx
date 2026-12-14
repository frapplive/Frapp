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
  previewOn: true,
  leave: vi.fn(),
  confirmDrop: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", () => ({ toast }));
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
vi.mock("../shell/use-leave-preview", () => ({
  useLeavePreview: () => ({
    on: state.previewOn,
    leave: state.leave,
    leaving: false,
  }),
}));
vi.mock("../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({
    confirmDrop: state.confirmDrop,
    dialog: null,
  }),
}));
const duesOn = vi.hoisted(() => ({ value: false }));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    // Dues are off for the beta; a spec stands in for the registry's answer.
    isSettingListed: (
      entry: Parameters<typeof actual.isSettingListed>[0],
      ctx: Parameters<typeof actual.isSettingListed>[1],
    ) =>
      entry.id === "my-invoices"
        ? duesOn.value
        : actual.isSettingListed(entry, ctx),
    useDeleteAccount: () => ({ mutateAsync: state.deleteAccount }),
  };
});
// Its own spec proves the list (`my-invoices.spec.tsx`).
vi.mock("./my-invoices", () => ({ MyInvoices: () => <p>Your invoices</p> }));

import { AccountPage } from "./account-page";

const CONTEXT = {
  platform: "web" as const,
  newSettings: true,
  permissions: [],
  aiAvailable: true,
  isModuleEnabled: () => true,
};

function draw(view?: "my-invoices") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<AccountPage context={CONTEXT} view={view} />, { wrapper });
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
    state.previewOn = true;
    for (const fn of [
      state.unlinkIdentity,
      state.linkIdentity,
      state.deleteAccount,
      state.signOut,
      state.leave,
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
    expect(toast).toHaveBeenCalledWith({ line: "Google unlinked" });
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

  it("leaves the preview when New Frapp is turned off", async () => {
    draw();
    const toggle = screen.getByRole("switch", { name: "New Frapp" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await userEvent.click(toggle);
    expect(state.leave).toHaveBeenCalled();
  });

  it("says a Link that came back, once, and strips it", async () => {
    window.history.replaceState(
      null,
      "",
      "/preferences?section=account&linking=google",
    );
    draw();
    await screen.findByText("Apple");
    expect(toast).toHaveBeenCalledWith({ line: "Google linked" });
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
    expect(toast).toHaveBeenCalledWith({
      line: expect.stringMatching(/^Couldn't link Apple\. /),
    });
    expect(window.location.search).toBe("?section=account");
    window.history.replaceState(null, "", "/");
  });

  it("hides My invoices while dues are off for the beta", () => {
    duesOn.value = false;
    draw("my-invoices");
    expect(screen.queryByText("My invoices")).toBeNull();
    expect(screen.queryByText("Your invoices")).toBeNull();
  });

  it("opens My invoices as its own list, here, once dues are on (#7900)", async () => {
    duesOn.value = true;
    draw();
    await userEvent.click(screen.getByRole("button", { name: "My invoices" }));
    expect(screen.getByText("Your invoices")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.queryByText("Your invoices")).toBeNull();
    duesOn.value = false;
  });

  it("opens straight on My invoices where search sends it", () => {
    duesOn.value = true;
    draw("my-invoices");
    expect(screen.getByText("Your invoices")).toBeInTheDocument();
    duesOn.value = false;
  });
});
