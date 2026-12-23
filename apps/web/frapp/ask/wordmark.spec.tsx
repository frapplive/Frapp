import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ASK_COPY } from "@repo/validation";
import { FrappIntelligenceMark, WithMark } from "./wordmark";

/** The mark is two words of type, and reads as the one name (#8548). */
describe("Frapp Intelligence's mark", () => {
  it("reads as the whole name", () => {
    render(
      <p data-testid="line">
        <FrappIntelligenceMark size="body" />
      </p>,
    );
    expect(screen.getByTestId("line").textContent).toBe(ASK_COPY.name);
  });

  it("takes the name's place in a line, and changes none of its words", () => {
    const words = `Ask ${ASK_COPY.name} about "banquet"`;
    const { container } = render(<WithMark words={words} size="label" />);
    expect(container.textContent).toBe(words);
    expect(screen.getByText("Intelligence")).toHaveClass("fr:text-house-gold");
  });

  it("leaves words that don't say it as they are", () => {
    const { container } = render(<WithMark words="Search" size="label" />);
    expect(container.innerHTML).toBe("Search");
  });
});
