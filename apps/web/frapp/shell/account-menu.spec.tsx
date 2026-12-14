import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Callbacks = { onSuccess?: () => void; onError?: (error: unknown) => void };
const state = vi.hoisted(() => ({
  previewOn: true,
  pending: false,
  unread: false,
  status: "online" as "online" | "idle" | "dnd" | "invisible",
  line: null as string | null,
  name: "Jordan Hale",
  mutate: vi.fn<(on: boolean, callbacks?: Callbacks) => void>(),
  shape: "soft" as "soft" | "balanced" | "crisp",
  saveSettings: vi.fn<(body: object, callbacks?: Callbacks) => void>(),
}));
const toast = vi.hoisted(() => vi.fn());

const prefetch = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/x/messages",
  useRouter: () => ({ prefetch }),
}));
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: () => Promise.resolve(),
}));
vi.mock("@/lib/whats-new", () => ({
  useWhatsNewUnread: () => state.unread,
}));
vi.mock("../ui/toast", () => ({ toast }));
vi.mock("@repo/hooks", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/new-frapp-preview")
  >("@repo/hooks/new-frapp-preview");
  return {
    newFrappFailureCopy: actual.newFrappFailureCopy,
    useCurrentUser: () => ({
      data: {
        id: "u1",
        display_name: state.name,
        email: "jordan@example.com",
      },
    }),
    useMemberAvatarPaint: () => () => null,
    useNewFrappPreview: () => ({ data: { on: state.previewOn } }),
    useOwnStatusAt: () => ({ status: state.status, line: state.line }),
    useSetNewFrappPreview: () => ({
      mutate: state.mutate,
      isPending: state.pending,
    }),
    useUpdateUserSettings: () => ({ mutate: state.saveSettings }),
    useUserSettings: () => ({ data: { shape: state.shape } }),
  };
});

import { NEW_FRAPP_COOKIE, readNewFrappCookie } from "../preview.js";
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

/** Your menu at the foot (R10MenuB), and the new shell's way out (#6443). */
describe("your menu", () => {
  const replace = vi.fn();

  beforeEach(() => {
    document.cookie = `${NEW_FRAPP_COOKIE}=1; path=/`;
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: "?page=2",
      replace,
    });
    state.previewOn = true;
    state.pending = false;
    state.unread = false;
    state.mutate.mockReset();
    state.shape = "soft";
    state.saveSettings.mockReset();
    toast.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    replace.mockReset();
    document.cookie = `${NEW_FRAPP_COOKIE}=; path=/; max-age=0`;
  });

  it("keeps Status, Profile, Settings, Appearance, What's new and Sign out, then the way back", async () => {
    const { menu } = await openMenu();
    expect(rowWords(menu)).toEqual([
      "Online",
      "Set a custom status",
      "Profile",
      "Settings",
      "Appearance",
      "What's new",
      "Sign out",
      "Back to the current Frapp",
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

  it("has no way back for an account whose switch is off", async () => {
    state.previewOn = false;
    const { menu } = await openMenu();
    expect(rowWords(menu)).not.toContain("Back to the current Frapp");
  });

  it("marks What's new while an entry waits to be read", async () => {
    state.unread = true;
    const { menu } = await openMenu();
    expect(
      within(menu).getByRole("menuitem", { name: /What's new/ }).textContent,
    ).toContain("New since you last looked");
  });

  it("turns the switch off, and changes nothing here until the API answers", async () => {
    const { user, menu } = await openMenu();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Back to the current Frapp" }),
    );
    expect(state.mutate).toHaveBeenCalledTimes(1);
    expect(state.mutate.mock.calls[0]![0]).toBe(false);
    expect(readNewFrappCookie()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it("then clears the cookie and reloads the real address, query kept", async () => {
    const cookieAtReload: boolean[] = [];
    replace.mockImplementation(() => cookieAtReload.push(readNewFrappCookie()));
    const { user, menu } = await openMenu();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Back to the current Frapp" }),
    );
    state.mutate.mock.calls[0]![1]!.onSuccess!();
    expect(replace.mock.calls).toEqual([["/messages?page=2"]]);
    // Cleared before the reload: a cookie still on would be rewritten back.
    expect(cookieAtReload).toEqual([false]);
  });

  it("says in plain words when the write got no answer, and stays in the new Frapp", async () => {
    const { user, menu } = await openMenu();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Back to the current Frapp" }),
    );
    state.mutate.mock.calls[0]![1]!.onError!(new TypeError("Failed to fetch"));
    expect(toast).toHaveBeenCalledWith({
      line: "Couldn't switch back. Check your connection and try again.",
    });
    expect(replace).not.toHaveBeenCalled();
    expect(readNewFrappCookie()).toBe(true);
  });

  it("can't be pressed twice while the write is in flight", async () => {
    state.pending = true;
    const { menu } = await openMenu();
    expect(
      within(menu).getByRole("menuitem", { name: "Back to the current Frapp" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
  it("opens Profile, Settings and What's new at their pages", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<AccountMenu form="full" onOpen={onOpen} />);
    for (const [row, path] of [
      ["Profile", "/profile"],
      ["Settings", "/settings"],
      ["What's new", "/whats-new"],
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
    expect(button.querySelector("[data-face-fill]")).not.toBeNull();
  });

  it("the full row keeps your face whole, and says the word under your name and in its name", () => {
    state.status = "dnd";
    render(<AccountMenu form="full" onOpen={vi.fn()} />);
    const button = screen.getByRole("button", {
      name: "Jordan Hale, Do Not Disturb, your menu",
    });
    expect(button.querySelector("[data-face-fill]")).toBeNull();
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
    expect(button.querySelector("[data-face-fill]")).toBeNull();
    expect(button).toHaveTextContent("At practice");
    expect(button).not.toHaveTextContent("Online");
  });
});
