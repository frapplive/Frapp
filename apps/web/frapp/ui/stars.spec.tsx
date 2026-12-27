import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stars } from "./stars";

describe("Stars", () => {
  it("lights the whole stars, and says the rest in figures (#7674)", () => {
    const { container } = render(
      <Stars lit={4} average="4.5" count="14 ratings" />,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(5);
    expect(container.querySelectorAll("svg[data-lit]")).toHaveLength(4);
    expect(screen.getByText("4.5")).toBeInTheDocument();
    expect(screen.getByText("14 ratings")).toBeInTheDocument();
    // To read, never to press.
    expect(screen.queryByRole("button")).toBeNull();
  });
});
