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
