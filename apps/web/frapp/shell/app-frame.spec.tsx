// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import { ConversationFrame } from "../chat/conversation-frame";
import { pressAttributes } from "@repo/ui/web/press-name";
import { windowFormFor } from "@repo/ui/web/window-form";
import { PanelBesideContext } from "./use-window-form";

const state = vi.hoisted(() => ({ pathname: "/chat" }));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { AppFrame } from "./app-frame";

const MEMBERS_COOKIE = "frapp_chat_members_hidden";

/**
 * The app before the gate opens. The server draws it for everyone, so it
 * must draw without a browser, say nothing about an account, and take the
 * shape of the page that is coming.
 */
describe("AppFrame", () => {
  beforeEach(() => {
    state.pathname = "/chat";
  });
  afterEach(() => {
    cleanup();
    document.cookie = `${MEMBERS_COOKIE}=; Path=/; Max-Age=0`;
  });

  it("is in the server's own HTML, with the places as links that work before any code runs", () => {
    const html = renderToString(<AppFrame />);
    for (const href of ["/messages", "/events", "/documents"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toContain("Loading");
  });

  // Half a conversation's bars were painted, then climbed as the rest came.
  it("shows only once the browser has read all of it", () => {
    const seen = (html: string) => {
      document.body.innerHTML = html;
      return getComputedStyle(screen.getByRole("main", { hidden: true }))
        .visibility;
    };
    const html = renderToString(<AppFrame />);
    expect(seen(html.slice(0, html.lastIndexOf("<style")))).toBe("hidden");
    expect(seen(html)).toBe("visible");
    document.body.innerHTML = "";
  });

  it("offers nothing that can't answer yet: New, Search and the bell are out of reach", () => {
    render(<AppFrame />);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("lights the row of the page being opened", () => {
    state.pathname = "/events";
    render(<AppFrame />);
    // A council's own Calendar is in the frame too, hidden.
    const lit = screen
      .getAllByRole("link", { name: "Calendar" })
      .filter((link) => link.getAttribute("href") === "/events")
      .map((link) => link.getAttribute("aria-current"));
    expect(new Set(lit)).toEqual(new Set(["page"]));
    expect(
      screen
        .getAllByRole("link", { name: "Resources" })
        .every((link) => !link.hasAttribute("aria-current")),
    ).toBe(true);
  });

  it("names the page being opened, and draws a channel as a conversation", () => {
    state.pathname = "/documents";
    const view = render(<AppFrame />);
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { name: "Resources" })).toBeTruthy();
    view.unmount();

    state.pathname = "/chat";
    render(<AppFrame />);
    expect(screen.getByRole("region", { name: "Members" })).toBeTruthy();
  });

  it("draws one column for the page while Frapp Intelligence is docked beside it", () => {
    render(
      <PanelBesideContext.Provider value={true}>
        <ConversationFrame />
      </PanelBesideContext.Provider>,
    );
    expect(screen.queryByRole("region", { name: "Members" })).toBeNull();
  });

  it("hands a focused row's place to the sidebar that takes over", async () => {
    const app = (
      <nav>
        <a href="/events" {...pressAttributes("calendar row")}>
          The real row
        </a>
      </nav>
    );
    const view = render(<AppFrame />);
    screen.getAllByRole("link", { name: "Calendar" })[0]!.focus();
    view.rerender(app);
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("The real row"),
    );
  });

  it("leaves the members out for someone who closed them", () => {
    document.cookie = `${MEMBERS_COOKIE}=1; Path=/`;
    render(<AppFrame />);
    expect(screen.queryByRole("region", { name: "Members" })).toBeNull();
  });

  // The frame folds by a breakpoint and the running shell by measuring: the
  // breakpoints come from the same tokens (`frapp-css.ts`), and this holds
  // the shell to them.
  it("folds where the running shell does", () => {
    expect(windowFormFor(size.windowRail - 1)).toBe("rail");
    expect(windowFormFor(size.windowRail)).toBe("narrow");
    expect(windowFormFor(size.windowNarrow)).toBe("wide");
  });
});
