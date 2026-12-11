import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ push: vi.fn(), pathname: "/x/events" }));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));

import { FrappLoading, FrappNotFound } from "./system-pages";

/** The new Frapp's system pages (3H, #7693; boards P3HNotFound, P3HLoading). */
describe("FrappNotFound", () => {
  beforeEach(() => state.push.mockReset());

  it("says so in one line, with the one way on to Messages", () => {
    render(<FrappNotFound />);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText("This page doesn't exist, or it moved.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Messages" }));
    expect(state.push).toHaveBeenCalledWith("/messages");
  });
});

describe("FrappLoading", () => {
  it("names the page the address belongs to over the still shape of its rows", () => {
    state.pathname = "/x/events";
    render(<FrappLoading />);
    expect(screen.getByRole("heading", { name: "Calendar" })).toBeInTheDocument();
    expect(screen.getByLabelText("Loading Calendar")).toBeInTheDocument();
  });

  it("draws no header where the shell doesn't know the page", () => {
    state.pathname = "/x/nowhere";
    render(<FrappLoading />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
  });
});
