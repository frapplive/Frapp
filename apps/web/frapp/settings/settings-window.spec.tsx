import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: undefined as string[] | undefined,
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useCurrentUser: () => ({ data: { display_name: "Elias Brandt" } }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions,
        aiAvailable: true,
        isModuleEnabled: () => true,
      };
      return { pages: actual.settingsPagesFor(context), context };
    },
  };
});

import { SettingsWindow } from "./settings-window";

const MEMBER = ["members:view"];
const CHAIR = ["members:view", "channels:manage"];

function list() {
  return within(screen.getByRole("navigation", { name: "Settings" }));
}

/** The Settings window (R12You, R12Member, R12Chair, R12Search), as drawn. */
describe("the Settings window", () => {
  beforeEach(() => {
    state.permissions = MEMBER;
    state.push.mockReset();
  });

  it("gives a member the five pages under User, opened at the first (R12Member)", () => {
    render(<SettingsWindow area="personal" />);
    const pages = list()
      .getAllByRole("button")
      .map((row) => row.textContent);
    expect(pages).toEqual([
      "Notifications",
      "Chat",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
    ]);
    expect(list().getByText("Elias Brandt")).toBeInTheDocument();
    expect(list().queryByText("Chapter")).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Notifications" }),
    ).toBeInTheDocument();
    expect(
      list().getByRole("button", { name: "Notifications" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("lists an unbuilt page's settings, each opening today's page lit at it", () => {
    render(<SettingsWindow area="personal" slug="chat" />);
    expect(screen.getByRole("link", { name: "Read receipts" })).toHaveAttribute(
      "href",
      "/preferences?section=chat&setting=read-receipts",
    );
  });

  it("opens a chair's one area from the chapter's door (R12Chair)", () => {
    state.permissions = CHAIR;
    render(<SettingsWindow area="chapter" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chat" }),
    ).toBeInTheDocument();
    expect(list().getByText("Northfield")).toBeInTheDocument();
    // Chat's page holds the chair's channel tools under its Chat tab.
    expect(screen.getByRole("link", { name: "Channels" })).toBeInTheDocument();
  });

  it("gives an exec all nineteen, with breaks between the Chapter clusters (R12You)", () => {
    state.permissions = ["*"];
    const { container } = render(
      <SettingsWindow area="chapter" slug="points" />,
    );
    expect(list().getAllByRole("button")).toHaveLength(19);
    expect(container.ownerDocument.querySelectorAll("nav hr")).toHaveLength(3);
    expect(
      screen.getByRole("heading", { level: 1, name: "Points and hours" }),
    ).toBeInTheDocument();
    // A feature page's settings sit under its tabs.
    expect(
      screen.getByRole("heading", { name: "Service hours" }),
    ).toBeInTheDocument();
  });

  it("opens a page from the list at its own address", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    await userEvent.click(
      list().getByRole("button", { name: "Roles and permissions" }),
    );
    expect(state.push).toHaveBeenCalledWith("/settings/chapter/roles");
  });

  it("says so at a page the viewer has nothing on", () => {
    render(<SettingsWindow area="chapter" slug="roles" />);
    expect(
      screen.getByText("Your role can't change anything on this page."),
    ).toBeInTheDocument();
  });

  it("searches settings, titled by the count, under User and Chapter (R12Search)", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "points",
    );
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toMatch(/^\d+ results$/);
    expect(screen.getByRole("heading", { name: "User" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Chapter" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Points and hours · Points").length,
    ).toBeGreaterThan(0);
  });

  it("says when nothing matches", async () => {
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "zzqx",
    );
    expect(
      screen.getByText("No settings match. Try another word."),
    ).toBeInTheDocument();
  });

  it("closes back to chat", async () => {
    render(<SettingsWindow area="personal" />);
    await userEvent.click(
      screen.getByRole("button", { name: "Close settings" }),
    );
    expect(state.push).toHaveBeenCalledWith("/chat");
  });
});
