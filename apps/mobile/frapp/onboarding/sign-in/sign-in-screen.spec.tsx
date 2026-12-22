import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams } from "expo-router";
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

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => state,
}));
// The crest is a bundled PNG, which only Metro can load.
vi.mock("../../chat/system-avatar", () => ({ systemAvatar: () => 1 }));

import {
  EMAIL_CODE_COPY,
  OAUTH_MEMBERSHIP_HINT,
} from "@repo/hooks/auth-error-copy";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { FIRST_SCREEN_SCENE, JOIN_WORDS } from "@repo/validation";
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
 * Sign-in in the new Frapp on the phone (#8311): Frapp's name over a chapter
 * using it and the ways in, then the address and the code as screens of
 * their own. People are made up.
 */
describe("the phone's sign-in", () => {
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

  it("opens on Frapp's name over a chapter using it and the ways in, with nothing else", () => {
    const words = draw();
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "image" &&
          node.props.accessibilityLabel === SIGN_IN_WORDS.eyebrow,
      ),
    ).not.toHaveLength(0);
    const scene = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        node.props.testID === "chapter-in-use",
    );
    expect(scene).toHaveLength(1);
    expect(scene[0]!.props.accessibilityLabel).toBe(FIRST_SCREEN_SCENE.label);
    // The house is gone from sign-in (Paul, 2026-12-19).
    expect(
      tree!.root.findAll((node) =>
        String(node.props.testID ?? "").startsWith("house-"),
      ),
    ).toHaveLength(0);
    for (const way of [JOIN_WORDS.apple, JOIN_WORDS.google, JOIN_WORDS.email]) {
      expect(press.find(way), way).toHaveLength(1);
    }
    // Today's password accounts are under the address, not among the ways in.
    expect(press.find(SIGN_IN_WORDS.havePassword)).toHaveLength(0);
    expect(words).toContain(JOIN_WORDS.terms.terms);
    // No title, no slogan, no paste row and no university note.
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "header"),
    ).toHaveLength(0);
    expect(words).not.toMatch(/joining a chapter|paste/i);
    expect(words).not.toContain(OAUTH_MEMBERSHIP_HINT);
    expect(words).not.toMatch(/old phone/i);
  });

  it("asks for the address on a screen of its own, with Send code over the keyboard", async () => {
    draw();
    await press.press(JOIN_WORDS.email);
    const words = screenText(tree!);
    expect(words).toContain(SIGN_IN_WORDS.emailTitle);
    // One thing asked: the picture and the other ways in step aside.
    expect(
      tree!.root.findAll((node) => node.props.testID === "chapter-in-use"),
    ).toHaveLength(0);
    expect(press.find(JOIN_WORDS.apple)).toHaveLength(0);
    // The keyboard is up with the screen (Paul, 2026-12-19: "Keyboard
    // doesn't open").
    expect(field(JOIN_WORDS.emailLabel).props.autoFocus).toBe(true);
    expect(press.find(EMAIL_CODE_COPY.sendLabel)).toHaveLength(1);
    expect(press.find(SIGN_IN_WORDS.havePassword)).toHaveLength(1);
    // The bar's Back returns to the first screen.
    await press.press(JOIN_WORDS.back);
    expect(press.find(JOIN_WORDS.apple)).toHaveLength(1);
    expect(
      tree!.root.findAll((node) => node.props.testID === "chapter-in-use"),
    ).not.toHaveLength(0);
  });

  it("puts Apple's and Google's marks on their buttons", () => {
    draw();
    const marks = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Svg" &&
        node.props.viewBox !== undefined &&
        node.props.accessibilityElementsHidden === true,
    );
    expect(marks.length).toBeGreaterThanOrEqual(2);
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
    await press.press(JOIN_WORDS.email);
    await press.press(SIGN_IN_WORDS.havePassword);
    expect(screenText(tree!)).toContain(SIGN_IN_WORDS.passwordTitle);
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
    expect(redirect[0]?.props.href).toBe("/join?token=tok-north");
  });

  it("says why a dead email link failed", () => {
    state.callbackError = "That link has expired.";
    draw();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "That link has expired.",
      }),
    );
  });

  it("draws nothing once signed in: the auth gate owns the next hop", () => {
    state.status = "authenticated";
    expect(draw()).toBe("");
  });
});
