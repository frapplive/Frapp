import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet } from "react-native";

const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  callbackError: null as string | null,
  isConfigured: true,
  sendEmailCode: vi.fn(async () => undefined),
  verifyEmailCode: vi.fn(async () => undefined),
  resendConfirmation: vi.fn(async () => undefined),
  signInWithPassword: vi.fn(async () => undefined),
  signInWithOAuthProvider: vi.fn(async () => undefined),
}));

vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => state,
}));

import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { INVITE_PASTE_COPY, JOIN_WORDS } from "@repo/validation";
import {
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { color } from "../../theme";
import { ONE_TIME_CODE_AUTOFILL } from "../../ui/code-boxes";
import { FrappUi } from "../../ui/provider";
import { SignInScreen } from "./sign-in-screen";

/**
 * Sign-in in the new Frapp on the phone (Cutover 4.6, #6564; `M-Phone` 1,
 * `N-PhoneStates` 1). People are made up.
 */
describe("the phone's sign-in in the house", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    resetRememberedInviteForTests();
    state.status = "unauthenticated";
    state.callbackError = null;
    state.isConfigured = true;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <SignInScreen />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  /** The one field whose label is `label`. */
  const field = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    );
  const type = (label: string, value: string) =>
    act(() => field(label).props.onChangeText(value));

  async function sendCode() {
    draw();
    await press.press(JOIN_WORDS.email);
    type(JOIN_WORDS.emailLabel, "Jordan@State.edu");
    await press.press(EMAIL_CODE_COPY.sendLabel);
  }

  it("speaks in Frapp's gold, with Paste above the ways in and no old-phone code", () => {
    const words = draw();
    expect(words).toContain(SIGN_IN_WORDS.eyebrow);
    expect(words).toContain(SIGN_IN_WORDS.title.phone);
    expect(words).toContain(SIGN_IN_WORDS.joining);
    const eyebrow = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.children === SIGN_IN_WORDS.eyebrow,
    );
    expect(StyleSheet.flatten(eyebrow.props.style).color).toBe(color.houseGold);
    for (const way of [
      SIGN_IN_WORDS.paste,
      JOIN_WORDS.apple,
      JOIN_WORDS.google,
      JOIN_WORDS.email,
      SIGN_IN_WORDS.havePassword,
    ]) {
      expect(press.find(way), way).toHaveLength(1);
    }
    expect(words).toContain(JOIN_WORDS.terms.terms);
    expect(words).not.toMatch(/old phone/i);
  });

  it("starts Apple first on an iPhone", async () => {
    draw();
    await press.press(JOIN_WORDS.apple);
    expect(state.signInWithOAuthProvider).toHaveBeenCalledWith("apple");
  });

  it("turns into Check your email. with the masked address and six gold-glowing boxes", async () => {
    await sendCode();
    expect(state.sendEmailCode).toHaveBeenCalledWith({
      email: "jordan@state.edu",
      screen: "/sign-in",
    });
    const words = screenText(tree!);
    expect(words).toContain(SIGN_IN_WORDS.codeTitle);
    expect(words).toContain(SIGN_IN_WORDS.codeLine("j•••@state.edu"));
    expect(words).toContain("Send again in 1:00");
    expect(words).not.toContain(SIGN_IN_WORDS.joining);

    const code = field(EMAIL_CODE_COPY.codeLabel);
    expect(code.props.textContentType).toBe("oneTimeCode");
    expect(code.props.autoComplete).toBe(ONE_TIME_CODE_AUTOFILL.autoComplete);
    expect(code.props.keyboardType).toBe("number-pad");

    type(EMAIL_CODE_COPY.codeLabel, "482");
    const lit = tree!.root.findAll(
      (node) => node.props.testID === "code-box-lit",
    );
    expect(lit).toHaveLength(1);
    expect(StyleSheet.flatten(lit[0]!.props.style).borderColor).toBe(
      color.houseGold,
    );
    expect(screenText(tree!)).toContain("4\n8\n2");
  });

  it("signs in with all six digits, and the session carries the screen on", async () => {
    await sendCode();
    await act(async () =>
      field(EMAIL_CODE_COPY.codeLabel).props.onChangeText("482913"),
    );
    expect(state.verifyEmailCode).toHaveBeenCalledWith({
      email: "jordan@state.edu",
      code: "482913",
      screen: "/sign-in",
    });
  });

  it("opens on the password form from today's invite card (password=1)", () => {
    rememberInviteToken("tok-north");
    vi.mocked(useLocalSearchParams).mockReturnValue({ password: "1" });
    draw();
    expect(field(SIGN_IN_WORDS.passwordLabel)).toBeTruthy();
    expect(press.find(SIGN_IN_WORDS.signIn)).toHaveLength(1);
  });

  it("asks an unconfirmed password account for its sign-up code", async () => {
    state.signInWithPassword.mockRejectedValueOnce({
      code: "email_not_confirmed",
      status: 400,
    });
    draw();
    await press.press(SIGN_IN_WORDS.havePassword);
    type(JOIN_WORDS.emailLabel, "jordan@state.edu");
    type(SIGN_IN_WORDS.passwordLabel, "hunter22");
    await press.press(SIGN_IN_WORDS.signIn);
    expect(state.signInWithPassword).toHaveBeenCalledWith({
      email: "jordan@state.edu",
      password: "hunter22",
    });
    const words = screenText(tree!);
    expect(words).toContain(SIGN_IN_WORDS.confirmTitle);
    await press.press(SIGN_IN_WORDS.sendAgain);
    expect(state.resendConfirmation).toHaveBeenCalledWith({
      email: "jordan@state.edu",
    });
  });

  it("opens a remembered invite's house, which signs in and joins in one tap", () => {
    rememberInviteToken("tok-north");
    draw();
    const redirect = tree!.root.findAll(
      (node) => (node.type as unknown) === "Redirect",
    );
    expect(redirect[0]?.props.href).toBe("/x/join?token=tok-north");
  });

  it("opens a copied invite from Paste", async () => {
    vi.mocked(Clipboard.getStringAsync).mockResolvedValueOnce(
      "https://app.frapp.live/join?token=0b9b6c0e-3f4a-4c55-9a51-2d3c4b5a6f70", // gitleaks:allow (a made-up invite token)
    );
    draw();
    await press.press(SIGN_IN_WORDS.paste);
    expect(router.push).toHaveBeenCalledWith(
      "/x/join?token=0b9b6c0e-3f4a-4c55-9a51-2d3c4b5a6f70", // gitleaks:allow (a made-up invite token)
    );
  });

  it("opens the field to paste into when the clipboard holds no invite", async () => {
    vi.mocked(Clipboard.getStringAsync).mockResolvedValueOnce("hello");
    draw();
    await press.press(SIGN_IN_WORDS.paste);
    const words = screenText(tree!);
    expect(words).toContain(INVITE_PASTE_COPY.notInvite);
    expect(field(JOIN_WORDS.pasteLabel)).toBeTruthy();
  });

  it("says why a dead email link failed", () => {
    state.callbackError = "That link has expired.";
    expect(draw()).toContain("That link has expired.");
  });

  it("draws nothing once signed in: the auth gate owns the next hop", () => {
    state.status = "authenticated";
    expect(draw()).toBe("");
  });
});
