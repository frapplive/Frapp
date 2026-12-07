import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { faceTint } from "@repo/theme/tokens";
import { Face } from "./face";

/** A face that is away (#6680): the picture fades, the letters don't. */
afterEach(cleanup);

describe("Face, away", () => {
  it("says the word with the name", () => {
    render(<Face name="Maya Kim" tint={faceTint[1]} away="Idle" />);
    expect(screen.getByRole("img", { name: "Maya Kim, Idle" })).toBeTruthy();
  });

  it("fades the fill, never the root or the letters", async () => {
    render(<Face name="Maya Kim" tint={faceTint[1]} away="Offline" />);
    const face = screen.getByRole("img", { name: "Maya Kim, Offline" });
    expect(face.className).not.toContain("opacity");
    expect(face.style.backgroundColor).toBe("");
    const fill = face.querySelector<HTMLElement>("[data-face-fill]")!;
    expect(fill.className).toContain("fr:opacity-away");
    expect(fill.style.backgroundColor).not.toBe("");
    await waitFor(() => expect(face.textContent).toBe("MK"));
    const letters = face.querySelector<HTMLElement>("[data-face-fill] ~ span")!;
    expect(letters.className).not.toContain("opacity");
    // Positioned, so the letters paint above the absolute fill, not under
    // its fade.
    expect(letters.className).toContain("fr:relative");
  });

  it("is not away with no word: the name alone, the fill on the face", () => {
    render(<Face name="Maya Kim" tint={faceTint[1]} away={null} />);
    const face = screen.getByRole("img", { name: "Maya Kim" });
    expect(face.querySelector("[data-face-fill]")).toBeNull();
    expect(face.style.backgroundColor).not.toBe("");
  });
});

/** A notification's kind on a face's corner, and a notice's round tile (#6672). */
describe("Face, badge and notice", () => {
  it("draws the badge outside the face's clip, hidden from a screen reader", () => {
    const { container } = render(
      <Face name="Maya Kim" tint={faceTint[1]} badge="@" />,
    );
    const face = screen.getByRole("img", { name: "Maya Kim" });
    const badge = container.querySelector<HTMLElement>("[data-face-badge]")!;
    expect(badge).toHaveTextContent("@");
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    expect(face.contains(badge)).toBe(false);
    expect(face.parentElement).toBe(badge.parentElement);
  });

  it("draws no badge and no wrapper without one", () => {
    const { container } = render(<Face name="Maya Kim" />);
    expect(container.querySelector("[data-face-badge]")).toBeNull();
    expect(container.firstElementChild).toBe(
      screen.getByRole("img", { name: "Maya Kim" }),
    );
  });

  it("draws a notice round, a thing square", () => {
    render(
      <>
        <Face name="Notice" shape="notice" />
        <Face name="File" shape="thing" />
      </>,
    );
    expect(screen.getByRole("img", { name: "Notice" }).className).toContain(
      "fr:rounded-full",
    );
    expect(screen.getByRole("img", { name: "File" }).className).toContain(
      "fr:rounded-tile",
    );
  });
});
