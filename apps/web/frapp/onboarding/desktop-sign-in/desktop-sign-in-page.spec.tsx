// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let search = "";
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useSearchParams: () => new URLSearchParams(search),
}));

import { DesktopSignInPage } from "./desktop-sign-in-page";

const assign = vi.fn();
let hostname = "app.frapp.live";
vi.stubGlobal("location", {
  ...window.location,
  assign,
  get hostname() {
    return hostname;
  },
});

afterEach(() => {
  cleanup();
  assign.mockReset();
  hostname = "app.frapp.live";
});

/** The new look's `/desktop-sign-in`: today's page's jobs, kept. */
describe("/desktop-sign-in in the new look", () => {
  it("opens the desktop app with the code, and offers the same link to press", () => {
    search = "next=%2Fchat&flow=f-1&handoff=abc-123";
    render(<DesktopSignInPage />);

    const link =
      "frapp-desktop://auth/callback?code=abc-123&next=%2Fchat&flow=f-1";
    expect(assign).toHaveBeenCalledWith(link);
    expect(
      screen.getByRole("heading", { name: "Opening Frapp." }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Open Frapp" }).getAttribute("href"),
    ).toBe(link);
    expect(
      screen.getByText("You can close this tab once the app is open."),
    ).toBeTruthy();
  });

  // A member may have both apps: the staging origin opens Frapp Staging and
  // says so, on the page and in the advice when a sign-in fails.
  it("opens and names Frapp Staging on the staging origin", () => {
    hostname = "app.staging.frapp.live";
    search = "flow=f-1&handoff=abc-123";
    render(<DesktopSignInPage />);

    const link = "frapp-desktop-staging://auth/callback?code=abc-123&flow=f-1";
    expect(assign).toHaveBeenCalledWith(link);
    expect(
      screen.getByRole("heading", { name: "Opening Frapp Staging." }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open Frapp Staging" })
        .getAttribute("href"),
    ).toBe(link);

    cleanup();
    search = "authError=access_denied";
    render(<DesktopSignInPage />);
    expect(
      screen.getByText("Go back to the Frapp Staging app and try again."),
    ).toBeTruthy();
  });

  it("says the sign-in didn't finish when the provider returned no code", () => {
    search = "authError=access_denied";
    render(<DesktopSignInPage />);

    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Sign-in didn't finish." }),
    ).toBeTruthy();
    expect(
      screen.getByText("Go back to the Frapp app and try again."),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open Frapp" })).toBeNull();
  });

  it("says which way to sign in when the email already has an account", () => {
    search = "authError=identity_already_exists";
    render(<DesktopSignInPage />);

    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.getByText(/An account with this email already exists/),
    ).toBeTruthy();
  });
});
