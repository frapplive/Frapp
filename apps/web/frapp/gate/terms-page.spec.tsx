import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LEGAL_ACCEPTANCE_LABEL, TERMS_PROMPT_COPY } from "@repo/validation";

const accept = vi.hoisted(() => ({
  mutateAsync: vi.fn<() => Promise<void>>(),
  isPending: false,
  isSuccess: false,
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    termsPromptErrorCopy: actual.termsPromptErrorCopy,
    useAcceptLegalTerms: () => accept,
  };
});
vi.mock("./use-leave-account", () => ({
  useLeaveAccount: () => ({
    leaving: null,
    signOut: vi.fn(),
    askToDelete: vi.fn(),
    confirmDialog: null,
  }),
}));

import { Checkbox } from "../ui/checkbox";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { splitAcceptanceLabel, TermsPage } from "./terms-page";

describe("Checkbox", () => {
  it("is the browser's own checkbox, named by its words, and ticks on a press", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Checkbox checked={false} onCheckedChange={onCheckedChange}>
        Remind me the day before
      </Checkbox>,
    );
    const box = screen.getByRole("checkbox", {
      name: "Remind me the day before",
    });
    expect(box).not.toBeChecked();
    await user.click(screen.getByText("Remind me the day before"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("takes no press when it can't be changed", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Checkbox checked disabled onCheckedChange={onCheckedChange}>
        Required by your chapter
      </Checkbox>,
    );
    const box = screen.getByRole("checkbox", {
      name: "Required by your chapter",
    });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    await user.click(box);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});

/** The new tree's own Terms page (#6447), behind the app gate. */
describe("the Terms page", () => {
  beforeEach(() => {
    accept.mutateAsync.mockReset().mockResolvedValue();
    accept.isPending = false;
    accept.isSuccess = false;
  });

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

  it("links both documents from inside the checkbox's words, in a new tab", () => {
    render(<TermsPage />);
    expect(
      screen.getByRole("link", { name: "Terms of Service" }),
    ).toHaveAttribute("href", TERMS_URL);
    expect(
      screen.getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", PRIVACY_URL);
    expect(
      screen.getByRole("link", { name: "Terms of Service" }),
    ).toHaveAttribute("target", "_blank");
  });

  it("says why Agree waits until the box is ticked, and agrees nothing", async () => {
    const user = userEvent.setup();
    render(<TermsPage />);
    const agree = screen.getByRole("button", { name: TERMS_PROMPT_COPY.cta });
    expect(agree).toHaveAttribute("aria-disabled", "true");
    await user.click(agree);
    expect(accept.mutateAsync).not.toHaveBeenCalled();
  });

  it("agrees once the box is ticked", async () => {
    const user = userEvent.setup();
    render(<TermsPage />);
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: TERMS_PROMPT_COPY.cta }),
    );
    expect(accept.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("says what went wrong when agreeing fails, and keeps the page", async () => {
    accept.mutateAsync.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    render(<TermsPage />);
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: TERMS_PROMPT_COPY.cta }),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: expect.any(String) }),
      ),
    );
    expect(
      screen.getByRole("heading", { name: TERMS_PROMPT_COPY.title }),
    ).toBeInTheDocument();
  });
});
