import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Callbacks = { onSuccess?: () => void; onError?: (error: unknown) => void };
const state = vi.hoisted(() => ({
  unread: false,
  status: "online" as "online" | "idle" | "dnd" | "invisible",
  line: null as string | null,
  name: "Jordan Hale",
  shape: "soft" as "soft" | "balanced" | "crisp",
  saveSettings: vi.fn<(body: object, callbacks?: Callbacks) => void>(),
}));
const access = vi.hoisted(() => ({
  kind: "chapter" as "chapter" | "council",
}));
vi.mock("./use-shell-access", () => ({
  useShellAccess: () => ({ access }),
}));
const toast = vi.hoisted(() => vi.fn());

const prefetch = vi.hoisted(() => vi.fn());
vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ prefetch }),
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: () => Promise.resolve(),
}));
vi.mock("@/lib/whats-new-unread", () => ({
  useWhatsNewUnread: () => state.unread,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", () => {
  return {
    useCurrentUser: () => ({
      data: {
        id: "u1",
        display_name: state.name,
        email: "jordan@example.com",
      },
    }),
    useMemberAvatarPaint: () => () => null,
    useOwnStatusAt: () => ({ status: state.status, line: state.line }),
    useUpdateUserSettings: () => ({ mutate: state.saveSettings }),
    useUserSettings: () => ({ data: { shape: state.shape } }),
  };
});

import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { AccountMenu } from "./account-menu";

async function openMenu() {
  const user = userEvent.setup();
  render(<AccountMenu form="full" onOpen={vi.fn()} />);
  await user.click(
    screen.getByRole("button", { name: "Jordan Hale, your menu" }),
  );
  return { user, menu: await screen.findByRole("menu") };
}

const rowWords = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole("menuitem")
    .map((row) => row.textContent);

/** Your menu at the foot (R10MenuB). */
describe("your menu", () => {
  beforeEach(() => {
    state.unread = false;
    access.kind = "chapter";
    state.shape = "soft";
    state.saveSettings.mockReset();
    toast.mockReset();
  });
  it("has no Suggestions for Frapp in a council's space, which has no board (#8869)", async () => {
    access.kind = "council";
    const { menu } = await openMenu();
    expect(rowWords(menu)).not.toContain("Suggestions for Frapp");
  });

  it("keeps Status, Profile, Settings, Appearance, What's new, Suggestions for Frapp and Sign out", async () => {
    const { menu } = await openMenu();
    expect(rowWords(menu)).toEqual([
      "Online",
      "Set a custom status",
      "Profile",
      "Settings",
      "Appearance",
      "What's new",
      "Suggestions for Frapp",
      "Sign out",
    ]);
  });

  it("opens Set a custom status from the menu, as the status pill's menu does (#7898 row 8)", async () => {
    const { user, menu } = await openMenu();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Set a custom status" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Set a custom status" }),
    ).toBeInTheDocument();
  });

  it("marks What's new while an entry waits to be read", async () => {
    state.unread = true;
    const { menu } = await openMenu();
    expect(
      within(menu).getByRole("menuitem", { name: /What's new/ }).textContent,
    ).toContain("New since you last looked");
  });

  it("opens Profile, Settings, What's new and the board at their pages", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<AccountMenu form="full" onOpen={onOpen} />);
    for (const [row, path] of [
      ["Profile", "/profile"],
      ["Settings", "/settings"],
      ["What's new", "/whats-new"],
      ["Suggestions for Frapp", "/suggestions"],
    ] as const) {
      await user.click(
        screen.getByRole("button", { name: "Jordan Hale, your menu" }),
      );
      const menu = await screen.findByRole("menu");
      await user.click(
        within(menu).getByRole("menuitem", { name: new RegExp(`^${row}`) }),
      );
      expect(onOpen).toHaveBeenLastCalledWith(path);
    }
    // Settings and Appearance are fetched as the menu opens (#7605).
    expect(prefetch).toHaveBeenCalledWith("/settings", { kind: "full" });
    expect(prefetch).toHaveBeenCalledWith("/settings/appearance", {
      kind: "full",
    });
  });

  it("opens Profile at the side of the page, and Back closes it", async () => {
    inShell({
      at: "/documents",
      draw: ({ address }) => <h1>{address}</h1>,
      sidebar: (open) => <AccountMenu form="full" onOpen={open} />,
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Jordan Hale, your menu" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Profile" }),
    );
    await waitFor(() =>
      expect(spotOf(screen.getByText("/profile"))).toBe("side"),
    );
    expect(spotOf(screen.getByText("/documents"))).toBe("middle");
    await goBack();
    expect(shown().address).toBe("/documents");
  });

  // Corners and spacing moved to its own page (#6720).
  it("opens Appearance at its own address, and holds no list of sets", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<AccountMenu form="full" onOpen={onOpen} />);
    await user.click(
      screen.getByRole("button", { name: "Jordan Hale, your menu" }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).queryByRole("menuitem", { name: /Corners and spacing/ }),
    ).toBeNull();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Appearance" }),
    );
    expect(onOpen).toHaveBeenCalledWith("/settings/appearance");
    expect(state.saveSettings).not.toHaveBeenCalled();
  });
});

/** Away on your own face (#6680): dimmed in the rail, said on both. */
describe("your face when you are away", () => {
  afterEach(() => {
    state.status = "online";
    state.line = null;
    state.name = "Jordan Hale";
  });

  it("the rail dims your face and says your status in its name", () => {
    state.status = "idle";
    render(<AccountMenu form="rail" onOpen={vi.fn()} />);
    const button = screen.getByRole("button", {
      name: "Jordan Hale, Idle, your menu",
    });
    expect(button.querySelector(".ui-face-fill")).not.toBeNull();
  });

  it("the full row keeps your face whole, and says the word under your name and in its name", () => {
    state.status = "dnd";
    render(<AccountMenu form="full" onOpen={vi.fn()} />);
    const button = screen.getByRole("button", {
      name: "Jordan Hale, Do Not Disturb, your menu",
    });
    expect(button.querySelector(".ui-face-fill")).toBeNull();
    expect(button).toHaveTextContent("Do Not Disturb");
  });

  it("your own line never hides that you are away", () => {
    state.status = "invisible";
    state.line = "In class till 3";
    render(<AccountMenu form="full" onOpen={vi.fn()} />);
    const button = screen.getByRole("button", {
      name: "Jordan Hale, Invisible, your menu",
    });
    expect(button).toHaveTextContent("Invisible · In class till 3");
  });

  it("says the word with no name too", () => {
    state.status = "idle";
    state.name = "";
    render(<AccountMenu form="rail" onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Your menu, Idle" }),
    ).toBeTruthy();
  });

  it("online is not away, and your line stands alone", () => {
    state.line = "At practice";
    render(<AccountMenu form="full" onOpen={vi.fn()} />);
    const button = screen.getByRole("button", {
      name: "Jordan Hale, your menu",
    });
    expect(button.querySelector(".ui-face-fill")).toBeNull();
    expect(button).toHaveTextContent("At practice");
    expect(button).not.toHaveTextContent("Online");
  });
});
