import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  signOut: vi.fn(async () => undefined),
  accept: vi.fn(async () => undefined),
  deleteAccount: vi.fn(async () => undefined),
}));

vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
  useAcceptLegalTerms: () => ({
    mutateAsync: state.accept,
    isPending: false,
    isSuccess: false,
  }),
  useDeleteAccount: () => ({
    mutateAsync: state.deleteAccount,
    isPending: false,
  }),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: state.status, signOut: state.signOut }),
}));

import { ACCOUNT_PAGE_WORDS } from "@repo/hooks";
import { LEGAL_ACCEPTANCE_LABEL, TERMS_PROMPT_COPY } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { TermsScreen } from "./terms-screen";

/**
 * The Terms prompt in the new look on the phone (Cutover 4.6, #6564): the
 * replacement for today's `(auth)/terms.tsx`, in web's words.
 */
describe("the phone's Terms prompt in the new look", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "authenticated";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <TermsScreen />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  it("says what changed, with the box, Agree, Sign out and Delete account", () => {
    const words = draw();
    expect(words).toContain(TERMS_PROMPT_COPY.title);
    expect(words).toContain(TERMS_PROMPT_COPY.body);
    expect(words).toContain("Terms of Service");
    expect(words).toContain("Privacy Policy");
    for (const label of [
      LEGAL_ACCEPTANCE_LABEL,
      TERMS_PROMPT_COPY.cta,
      TERMS_PROMPT_COPY.signOut,
      ACCOUNT_PAGE_WORDS.deleteAccount,
    ]) {
      expect(press.find(label), label).toHaveLength(1);
    }
  });

  it("agrees only once the box is ticked", async () => {
    draw();
    await press.press(TERMS_PROMPT_COPY.cta);
    expect(state.accept).not.toHaveBeenCalled();
    await press.press(LEGAL_ACCEPTANCE_LABEL);
    await press.press(TERMS_PROMPT_COPY.cta);
    expect(state.accept).toHaveBeenCalledTimes(1);
  });

  it("says in an error toast that agreeing failed, whose Try again agrees", async () => {
    state.accept.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    draw();
    await press.press(LEGAL_ACCEPTANCE_LABEL);
    await press.press(TERMS_PROMPT_COPY.cta);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(state.accept).toHaveBeenCalledTimes(2);
  });

  it("signs out", async () => {
    draw();
    await press.press(TERMS_PROMPT_COPY.signOut);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("sends a signed-out visit to the new sign-in", () => {
    state.status = "unauthenticated";
    draw();
    const redirect = tree!.root.findAll(
      (node) => (node.type as unknown) === "Redirect",
    );
    expect(redirect[0]?.props.href).toBe("/sign-in");
  });
});
