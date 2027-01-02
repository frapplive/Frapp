import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ push: vi.fn(), pathname: "/events" }));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));

import { CALENDAR_WORDS } from "@repo/hooks/calendar-view";
import { FrappLoading, FrappNotFound } from "./system-pages";

/** The new Frapp's system pages (3H, #7693; boards P3HNotFound, P3HLoading). */
describe("FrappNotFound", () => {
  beforeEach(() => state.push.mockReset());

  it("says so in one line, with the one way on to Messages", () => {
    render(<FrappNotFound />);
    expect(
      screen.getByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This page doesn't exist, or it moved."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Messages" }));
    expect(state.push).toHaveBeenCalledWith("/messages");
  });
});

describe("FrappLoading", () => {
  it("names the page the address belongs to over that page's own bars", () => {
    state.pathname = "/events";
    render(<FrappLoading />);
    expect(
      screen.getByRole("heading", { name: "Calendar" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(CALENDAR_WORDS.loading)).toBeInTheDocument();
  });

  it.each(["/settings/appearance", "/settings/chapter/logs"])(
    "draws the page %s opens its window over, not a page of its own",
    (pathname) => {
      state.pathname = pathname;
      const { container } = render(<FrappLoading />);
      const drawn = container.innerHTML;
      state.pathname = "/chat";
      const behind = render(<FrappLoading />);
      expect(drawn).toBe(behind.container.innerHTML);
      expect(
        screen.queryByRole("heading", { name: /settings|Appearance/i }),
      ).toBeNull();
    },
  );

  it("draws plain rows for a page with no bars of its own", () => {
    state.pathname = "/whats-new";
    render(<FrappLoading />);
    expect(screen.getByRole("status", { name: /^Loading / })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  it("draws no header where the shell doesn't know the page", () => {
    state.pathname = "/nowhere";
    render(<FrappLoading />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
  });
});
