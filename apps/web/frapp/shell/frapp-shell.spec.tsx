import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Callbacks = { onSuccess?: () => void };
type FailureCopy = { title: string; body: string };
const write = vi.hoisted(() => ({
  mutate: vi.fn<(on: boolean, callbacks?: Callbacks) => void>(),
  isPending: false,
  isError: false,
  error: null as unknown,
}));
/** Set, it is what the shared failure copy answers, whatever failed. */
const shared = vi.hoisted(() => ({
  copy: null as FailureCopy | null,
  chapter: undefined as { theme_palette?: Record<string, unknown> } | undefined,
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/x/messages" }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@repo/hooks", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/new-frapp-preview")
  >("@repo/hooks/new-frapp-preview");
  return {
    newFrappFailureCopy: (kind: "open" | "leave", error: unknown) =>
      shared.copy ?? actual.newFrappFailureCopy(kind, error),
    useCurrentChapter: () => ({ data: shared.chapter }),
    useSetNewFrappPreview: () => write,
  };
});

import { FrappShell } from "./frapp-shell";
import { NEW_FRAPP_COOKIE, readNewFrappCookie } from "../preview.js";

/**
 * "Back to the current Frapp", the new shell's way out (#6443): it turns the
 * account's switch off, and only once the API has, clears this browser's
 * cookie and reloads the same address in today's app.
 */
describe("FrappShell: Back to the current Frapp", () => {
  const replace = vi.fn();
  const back = () =>
    screen.getByRole("button", { name: "Back to the current Frapp" });

  beforeEach(() => {
    document.cookie = `${NEW_FRAPP_COOKIE}=1; path=/`;
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: "?page=2",
      replace,
    });
    write.mutate.mockReset();
    write.isPending = false;
    write.isError = false;
    write.error = null;
    shared.copy = null;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    replace.mockReset();
    document.cookie = `${NEW_FRAPP_COOKIE}=; path=/; max-age=0`;
  });

  it("turns the switch off, and leaves nothing changed until the API answers", () => {
    render(<FrappShell>page</FrappShell>);
    fireEvent.click(back());

    expect(write.mutate).toHaveBeenCalledTimes(1);
    expect(write.mutate.mock.calls[0]![0]).toBe(false);
    expect(readNewFrappCookie()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it("then clears the cookie and reloads the real address, query kept", () => {
    const cookieAtReload: boolean[] = [];
    replace.mockImplementation(() => cookieAtReload.push(readNewFrappCookie()));
    render(<FrappShell>page</FrappShell>);
    fireEvent.click(back());
    write.mutate.mock.calls[0]![1]!.onSuccess!();

    expect(replace.mock.calls).toEqual([["/messages?page=2"]]);
    // Cleared before the reload: a cookie still on would be rewritten back.
    expect(cookieAtReload).toEqual([false]);
  });

  it("can't be pressed twice while the write is in flight", () => {
    write.isPending = true;
    render(<FrappShell>page</FrappShell>);
    expect(back()).toHaveProperty("disabled", true);
  });

  it("says nothing while nothing has failed", () => {
    render(<FrappShell>page</FrappShell>);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says in plain words when the write got no answer, and stays pressable", () => {
    write.isError = true;
    write.error = new TypeError("Failed to fetch");
    render(<FrappShell>page</FrappShell>);
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn't switch back. Check your connection and try again.",
    );
    expect(back()).toHaveProperty("disabled", false);
    expect(replace).not.toHaveBeenCalled();
    expect(readNewFrappCookie()).toBe(true);
  });

  it("doesn't blame the connection for a write the API refused", () => {
    write.isError = true;
    write.error = { statusCode: 400 };
    render(<FrappShell>page</FrappShell>);
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn't switch back. Something went wrong. Try again in a moment.",
    );
  });

  it("takes its words from the copy both apps share", () => {
    shared.copy = { title: "Shared title", body: "Shared body." };
    write.isError = true;
    write.error = { statusCode: 500 };
    render(<FrappShell>page</FrappShell>);
    expect(screen.getByRole("alert").textContent).toBe(
      "Shared title. Shared body.",
    );
  });
});

/**
 * The chapter's colour (#6444): the shell sets the palette's seven roles on
 * its own element, and every class under it reads them there.
 */
describe("FrappShell: the chapter's colour", () => {
  afterEach(() => {
    shared.chapter = undefined;
  });
  const ROLES = [
    "primary",
    "hover",
    "ring",
    "subtle-bg",
    "border",
    "text",
    "on-primary",
  ];
  const palette = (prefix: string) =>
    Object.fromEntries(
      ROLES.map((role, i) => [`${prefix}${role}`, `#00000${i}`]),
    );
  const shell = () => screen.getByRole("navigation").parentElement!;

  it("sets the palette's roles on the shell", () => {
    shared.chapter = { theme_palette: palette("--accent-") };
    render(<FrappShell>page</FrappShell>);
    expect(shell().style.getPropertyValue("--accent-text")).toBe("#000005");
    expect(shell().style.getPropertyValue("--accent-primary")).toBe("#000000");
  });

  it("reads a palette the sweep hasn't reached yet, by its legacy keys", () => {
    shared.chapter = { theme_palette: palette("--signet-accent-") };
    render(<FrappShell>page</FrappShell>);
    expect(shell().style.getPropertyValue("--accent-text")).toBe("#000005");
  });

  it("sets nothing, and so draws the house default, with no chapter or half a palette", () => {
    render(<FrappShell>page</FrappShell>);
    expect(shell().getAttribute("style")).toBeNull();
    shared.chapter = { theme_palette: { "--accent-text": "#000005" } };
    render(<FrappShell>page</FrappShell>);
    expect(
      screen
        .getAllByRole("navigation")[1]!
        .parentElement!.getAttribute("style"),
    ).toBeNull();
  });
});
