import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams, usePathname } from "expo-router";
import { Platform } from "react-native";

const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  callbackError: null as string | null,
  isConfigured: true,
  sendEmailCode: vi.fn(),
  verifyEmailCode: vi.fn(),
  resendConfirmation: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOAuthProvider: vi.fn(),
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
const house = vi.hoisted(() => ({ view: {} as Record<string, unknown> }));

vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("../house/house", () => ({
  useHouse: (view: Record<string, unknown>) => {
    house.view = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: () => state }));

import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { setRecorder } from "@repo/observability/identified-posthog";
import { START_WORDS } from "@repo/validation";
import {
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { flatStyle } from "@/test/flat-style";
import { nextFieldTakesKeyboard } from "@/test/next-field";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { MoveTiming } from "../shell/move-timer";
import { color, timing } from "@repo/theme/phone";
import { contentAway } from "../ui/content-ready";
import { FrappUi } from "../ui/provider";
import { SignInScreen } from "./sign-in-screen";

const EMAIL = "casey@example.com";
const OFFLINE = new TypeError("Failed to fetch");

/**
 * Signing in at Frapp's house on the phone: what each step draws, and what the
 * phone's session is asked. What comes next when one fails is
 * `use-sign-in-flow.spec.ts`'s.
 */
describe("the phone's sign-in", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    vi.mocked(usePathname).mockReturnValue("/sign-in");
    resetRememberedInviteForTests();
    Object.assign(state, {
      status: "unauthenticated",
      callbackError: null,
      isConfigured: true,
    });
    for (const call of [
      state.sendEmailCode,
      state.verifyEmailCode,
      state.resendConfirmation,
      state.signInWithPassword,
      state.signInWithOAuthProvider,
    ]) {
      call.mockReset().mockResolvedValue(undefined);
    }
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    Platform.OS = "ios";
    vi.useRealTimers();
  });

  const drawn = () => (
    <FrappUi>
      <MoveTiming>
        <SignInScreen />
      </MoveTiming>
    </FrappUi>
  );
  const open = () => {
    act(() => {
      tree = create(drawn());
    });
    return screenText(tree!);
  };
  /** Past the relay, once the last step's field has gone. */
  const settled = () => {
    nextFieldTakesKeyboard(tree!);
    act(() => void vi.advanceTimersByTime(timing.fieldRelay));
  };
  const field = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    );
  const type = (label: string, value: string) =>
    act(async () => field(label).props.onChangeText(value));
  async function toTheAddress() {
    open();
    await press(START_WORDS.email);
    settled();
  }
  async function toTheCode() {
    await toTheAddress();
    await type(START_WORDS.emailLabel, "Casey@Example.com");
    await press(START_WORDS.sendCode);
    settled();
  }

  async function toThePassword() {
    await toTheAddress();
    await type(START_WORDS.emailLabel, EMAIL);
    await press(START_WORDS.havePassword);
    settled();
  }

  describe("the ways in", () => {
    it("are Frapp's name, the house, the ways in and the Terms, with nothing else", () => {
      const words = open();
      expect(house.view).toMatchObject({ place: "street", letters: null });
      for (const way of [
        START_WORDS.apple,
        START_WORDS.google,
        START_WORDS.email,
      ]) {
        expect(find(way), way).toHaveLength(1);
      }
      expect(words).toContain(START_WORDS.terms.terms);
      // A password is under the address, not among the ways in.
      expect(find(START_WORDS.havePassword)).toHaveLength(0);
      expect(
        tree!.root.findAll((node) => node.props.accessibilityRole === "header"),
      ).toHaveLength(0);
      expect(find(START_WORDS.back)).toHaveLength(0);
    });

    it("puts Apple first on an iPhone (App Store Guideline 4.8)", async () => {
      open();
      const [first] = tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "button" && node.props.onPress,
      );
      expect(first!.props.accessibilityLabel).toBe(START_WORDS.apple);
      await press(START_WORDS.apple);
      expect(state.signInWithOAuthProvider).toHaveBeenCalledWith("apple");
    });

    it("keeps Apple behind a quiet option on Android, for an account made on an iPhone", async () => {
      Platform.OS = "android";
      open();
      expect(find(START_WORDS.apple)).toHaveLength(0);
      await press(START_WORDS.otherWays);
      expect(find(START_WORDS.apple)).toHaveLength(1);
      expect(find(START_WORDS.otherWays)).toHaveLength(0);
    });

    it("hold while one is open, and come back when its page is closed", async () => {
      let close!: () => void;
      state.signInWithOAuthProvider.mockReturnValueOnce(
        new Promise<void>((resolve) => (close = resolve)),
      );
      open();
      await press(START_WORDS.google);
      const held = () =>
        find(START_WORDS.email)[0]!.props.accessibilityState?.busy;
      expect(held()).toBe(true);
      await act(async () => close());
      expect(held()).toBeFalsy();
      expect(said.toast).not.toHaveBeenCalled();
    });

    it("say in a toast that one didn't open", async () => {
      state.signInWithOAuthProvider.mockRejectedValueOnce(OFFLINE);
      open();
      await press(START_WORDS.google);
      expect(said.toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ tone: "error" }),
      );
    });

    it("say so in a build with no keys, and hold every one of them", () => {
      state.isConfigured = false;
      const words = open();
      expect(words).toContain("EXPO_PUBLIC_SUPABASE_URL");
      expect(find(START_WORDS.email)[0]!.props.accessibilityState.busy).toBe(
        true,
      );
    });
  });

  describe("an address and its code", () => {
    it("asks for the address up at the door, with the keyboard up", async () => {
      await toTheAddress();
      expect(house.view).toMatchObject({ place: "porch", digits: null });
      expect(screenText(tree!)).toContain(START_WORDS.emailTitle);
      expect(field(START_WORDS.emailLabel).props).toMatchObject({
        autoFocus: true,
        // It stays up through the send, for the code.
        submitBehavior: "submit",
      });
      expect(find(START_WORDS.apple)).toHaveLength(0);
      await press(START_WORDS.back);
      expect(house.view.place).toBe("street");
    });

    it("says beside the field what is wrong with an address, and sends nothing", async () => {
      await toTheAddress();
      await type(START_WORDS.emailLabel, "casey");
      await press(START_WORDS.sendCode);
      expect(screenText(tree!)).toContain(EMAIL_CODE_COPY.invalidEmail);
      expect(state.sendEmailCode).not.toHaveBeenCalled();
      expect(said.toast).not.toHaveBeenCalled();
    });

    it("says in a toast that the code couldn't be sent, whose Try again sends it", async () => {
      state.sendEmailCode.mockRejectedValueOnce(OFFLINE);
      await toTheCode();
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      );
      await act(async () => said.toast.mock.calls[0]![0].retry());
      expect(state.sendEmailCode).toHaveBeenCalledTimes(2);
      expect(screenText(tree!)).toContain(START_WORDS.codeTitle);
    });

    it("lights the lights over the door as the digits go in, and signs in with the last", async () => {
      await toTheCode();
      expect(state.sendEmailCode).toHaveBeenCalledWith({
        email: EMAIL,
        screen: "/sign-in",
      });
      expect(screenText(tree!)).toContain(START_WORDS.codeLine(EMAIL));
      expect(house.view).toMatchObject({ place: "porch", digits: 0 });
      await type(START_WORDS.codeLabel, "482");
      expect(house.view.digits).toBe(3);
      await type(START_WORDS.codeLabel, "482913");
      expect(state.verifyEmailCode).toHaveBeenCalledWith({
        email: EMAIL,
        code: "482913",
        screen: "/sign-in",
      });
    });

    it("rattles the door for a wrong one, and says so under the boxes", async () => {
      state.verifyEmailCode.mockRejectedValueOnce({
        code: "otp_expired",
        status: 403,
      });
      await toTheCode();
      await type(START_WORDS.codeLabel, "000000");
      expect(house.view).toMatchObject({ knocks: 1, digits: 0 });
      expect(screenText(tree!)).toContain(EMAIL_CODE_COPY.wrongCode);
      const [, box] = tree!.root.findAll(
        ({ type, props }) =>
          typeof type === "string" && props.testID === "code-boxes.box",
      );
      expect(flatStyle(box!.props.style).borderColor).toBe(color.bad);
      // Heard again by a screen reader that lands back in the boxes.
      expect(
        field(`${START_WORDS.codeLabel}, ${EMAIL_CODE_COPY.wrongCode}`),
      ).toBeTruthy();
    });

    it("sends another only once a minute is up", async () => {
      await toTheCode();
      const again = () =>
        tree!.root.findAll(
          (node) =>
            node.props.accessibilityRole === "button" &&
            /again/i.test(node.props.accessibilityLabel ?? ""),
        )[0]!;
      expect(again().props.disabled).toBe(true);
      act(() => void vi.advanceTimersByTime(60_000));
      await press(START_WORDS.sendAgain);
      expect(state.sendEmailCode).toHaveBeenCalledTimes(2);
    });
  });

  describe("a password", () => {
    it("is under the address, which is kept", async () => {
      await toThePassword();
      expect(screenText(tree!)).toContain(START_WORDS.passwordTitle);
      expect(field(START_WORDS.emailLabel).props.value).toBe(EMAIL);
      await press(START_WORDS.signIn);
      expect(state.signInWithPassword).not.toHaveBeenCalled();
      expect(field(START_WORDS.passwordLabel).props).toMatchObject({
        autoFocus: true,
        secureTextEntry: true,
      });
      await type(START_WORDS.passwordLabel, "hunter22");
      await press(START_WORDS.signIn);
      expect(state.signInWithPassword).toHaveBeenCalledWith({
        email: EMAIL,
        password: "hunter22",
      });
    });

    it("asks an account that was never confirmed for its sign-up code", async () => {
      state.signInWithPassword.mockRejectedValueOnce({
        code: "email_not_confirmed",
        status: 400,
      });
      vi.mocked(useLocalSearchParams).mockReturnValue({ password: "1" });
      open();
      await type(START_WORDS.emailLabel, EMAIL);
      await type(START_WORDS.passwordLabel, "hunter22");
      await press(START_WORDS.signIn);
      settled();
      expect(screenText(tree!)).toContain(START_WORDS.confirmTitle);
      await press(START_WORDS.sendAgain);
      expect(state.resendConfirmation).toHaveBeenCalledWith({ email: EMAIL });
    });

    it("opens at once for an invite's Have a password? (password=1)", () => {
      rememberInviteToken("tok");
      vi.mocked(useLocalSearchParams).mockReturnValue({ password: "1" });
      open();
      expect(find(START_WORDS.signIn)).toHaveLength(1);
    });
  });

  // The app sees the touch on a box, and none of the keyboard's keys.
  it.each([
    ["a code's last digit", toTheCode, START_WORDS.codeLabel],
    ["the keyboard's button", toThePassword, START_WORDS.passwordLabel],
  ])("is waited for from %s on", async (_from, toTheBox, label) => {
    const waited = vi.fn();
    setRecorder({ screenOpened: waited, screenShown: vi.fn() } as never);
    await toTheBox();
    const [app] = tree!.root.findAll(
      (node) => !!node.props.onStartShouldSetResponderCapture,
    );
    app!.props.onStartShouldSetResponderCapture();
    for (const typed of ["1", "12", "123", "1234", "12345", "123456"]) {
      act(() => void vi.advanceTimersByTime(1_000));
      await type(label, typed);
    }
    if (label === START_WORDS.passwordLabel) {
      await act(async () => field(label).props.onSubmitEditing());
    }
    act(() => void vi.advanceTimersByTime(700));
    // The auth gate sends them on.
    vi.mocked(usePathname).mockReturnValue("/chat");
    act(() => tree!.update(drawn()));
    setRecorder(null);
    contentAway();
    expect(waited).toHaveBeenLastCalledWith("home", 700);
  });

  it("opens a remembered invite's house, which signs in and joins", () => {
    rememberInviteToken("tok");
    open();
    const [redirect] = tree!.root.findAll(
      (node) => (node.type as unknown) === "Redirect",
    );
    expect(redirect!.props.href).toBe("/join?token=tok");
  });

  it("says why a Google or Apple return failed", () => {
    state.callbackError = "Your Google or Apple sign-in expired. Try again.";
    open();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: state.callbackError }),
    );
  });

  // The house's door opens from here: taking the screen down would start over.
  it("stays where it is once signed in: the auth gate owns the next hop (#957)", () => {
    state.status = "authenticated";
    rememberInviteToken("tok");
    open();
    expect(house.view.place).toBe("street");
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "Redirect"),
    ).toHaveLength(0);
  });
});
