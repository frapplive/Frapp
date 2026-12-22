import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const auth = vi.hoisted(() => ({
  signInWithOAuthProvider: vi.fn(async () => undefined),
  sendEmailCode: vi.fn(async () => undefined),
  verifyEmailCode: vi.fn(async () => undefined),
  resendConfirmation: vi.fn(async () => undefined),
  signInWithPassword: vi.fn(async () => undefined),
}));

vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: () => auth }));

import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { CodeBoxes } from "../../ui/code-boxes";
import { FrappUi } from "../../ui/provider";
import { SignInWays } from "./sign-in-ways";

const OFFLINE = new TypeError("Failed to fetch");

/** What a way in says when it fails on the phone (#8544), as web's does. */
describe("the phone's ways in, when one fails", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const typeEmail = async (email: string) => {
    act(() => {
      tree = create(
        <FrappUi>
          <SignInWays screen="join" onStart={() => undefined} />
        </FrappUi>,
      );
    });
    await press.press(JOIN_WORDS.email);
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText(email));
  };

  it("says beside the field what is wrong with an address, and sends nothing", async () => {
    await typeEmail("jordan");
    await press.press(EMAIL_CODE_COPY.sendLabel);
    expect(screenText(tree!)).toContain(EMAIL_CODE_COPY.invalidEmail);
    expect(auth.sendEmailCode).not.toHaveBeenCalled();
    expect(said.toast).not.toHaveBeenCalled();
  });

  it("says in an error toast that the code couldn't be sent, whose Try again sends it", async () => {
    auth.sendEmailCode.mockRejectedValueOnce(OFFLINE);
    await typeEmail("jordan@state.edu");
    await press.press(EMAIL_CODE_COPY.sendLabel);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(auth.sendEmailCode).toHaveBeenCalledTimes(2);
    expect(tree!.root.findAllByType(CodeBoxes)).toHaveLength(1);
  });

  it("keeps the digits of a check that failed, and sends them again from the toast or the page", async () => {
    auth.verifyEmailCode
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(OFFLINE);
    await typeEmail("jordan@state.edu");
    await press.press(EMAIL_CODE_COPY.sendLabel);
    const boxes = () => tree!.root.findByType(CodeBoxes);
    await act(async () => {
      boxes().props.onChange("482913");
      boxes().props.onComplete("482913");
    });
    expect(boxes().props.value).toBe("482913");
    await act(async () => said.toast.mock.calls[0]![0].retry());
    await press.press(SIGN_IN_WORDS.tryAgain);
    expect(auth.verifyEmailCode).toHaveBeenCalledTimes(3);
    expect(auth.verifyEmailCode).toHaveBeenLastCalledWith(
      expect.objectContaining({ code: "482913" }),
    );
  });
});
