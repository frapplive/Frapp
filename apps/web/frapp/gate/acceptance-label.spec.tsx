import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LEGAL_ACCEPTANCE_LABEL } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { AcceptanceLabel, splitAcceptanceLabel } from "./acceptance-label";

describe("the words of a checkbox that agrees to the Terms", () => {
  it("splits the shared acceptance line around its two documents", () => {
    const parts = splitAcceptanceLabel();
    expect(parts).not.toBeNull();
    expect(parts!.join("")).toBe(
      LEGAL_ACCEPTANCE_LABEL.replace("Terms of Service", "").replace(
        "Privacy Policy",
        "",
      ),
    );
    expect(splitAcceptanceLabel("No documents named here")).toBeNull();
  });

  it("links both documents, in a new tab", () => {
    render(<AcceptanceLabel />);
    const terms = screen.getByRole("link", { name: "Terms of Service" });
    expect(terms).toHaveAttribute("href", TERMS_URL);
    expect(terms).toHaveAttribute("target", "_blank");
    expect(
      screen.getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", PRIVACY_URL);
  });
});
