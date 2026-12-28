import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as WebBrowser from "expo-web-browser";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  signOut: vi.fn(async () => undefined),
  accept: vi.fn(async () => undefined),
  house: null as unknown,
}));

vi.mock("@repo/hooks/legal-acceptance", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAcceptLegalTerms: () => ({
    mutateAsync: state.accept,
    isPending: false,
    isSuccess: false,
  }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDeleteAccount: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("../../house/house", () => ({
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    email: "casey@example.com",
    signOut: state.signOut,
  }),
}));

import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { START_WORDS, TERMS_PROMPT_COPY } from "@repo/validation";
import { PRIVACY_LINK, TERMS_LINK } from "@/lib/more/legal";
import {
  peekRememberedInviteToken,
  rememberInviteToken,
} from "@/lib/onboarding/invite-token";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { MoreMenu } from "@repo/ui/phone/menu";
import { TermsStep } from "./terms-step";

/**
 * The Terms, when they have changed since this account agreed (#2302). What
 * agreeing does is `use-terms-step.spec.ts`'s.
 */
describe("the Terms, asked again", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);

  const open = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <TermsStep />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const menu = () => tree!.root.findByType(MoreMenu).props.entries;

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "authenticated";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("says that they changed, with what they are a press away", () => {
    const words = open();
    expect(words).toContain(START_WORDS.termsTitle);
    for (const [word, link] of [
      [START_WORDS.terms.terms, TERMS_LINK],
      [START_WORDS.terms.privacy, PRIVACY_LINK],
    ] as const) {
      const [linked] = tree!.root.findAll(
        ({ props }) =>
          props.accessibilityRole === "link" && props.children === word,
      );
      act(() => linked!.props.onPress());
      expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(link.url);
    }
    // Frapp's own house is behind them, and nothing of a chapter.
    expect(state.house).toEqual(FRAPP_HOUSE);
  });

  it("agrees with the one main button", async () => {
    open();
    await press(START_WORDS.agree);
    expect(state.accept).toHaveBeenCalledTimes(1);
  });

  it("says in a toast that agreeing failed, whose Try again agrees", async () => {
    state.accept.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    open();
    await press(START_WORDS.agree);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(state.accept).toHaveBeenCalledTimes(2);
  });

  it("signs out from its corner, and leaves no invite for the next account", async () => {
    rememberInviteToken("tok");
    open();
    await act(async () => menu()[0].onSelect());
    expect(state.signOut).toHaveBeenCalledTimes(1);
    expect(peekRememberedInviteToken()).toBeNull();
  });

  it("says that signing out failed, and tries it again", async () => {
    state.signOut.mockRejectedValueOnce(new Error("offline"));
    open();
    await act(async () => menu()[0].onSelect());
    const [message] = said.toast.mock.calls[0]!;
    expect(message.line).toBe(TERMS_PROMPT_COPY.signOutFailed);
    await act(async () => message.retry());
    expect(state.signOut).toHaveBeenCalledTimes(2);
  });

  // Settings can't be reached from here (Apple, 5.1.1(v), #2295).
  it("deletes the account from its corner, for one that won't agree", async () => {
    open();
    expect(menu().map(({ label }: { label: string }) => label)).toEqual([
      START_WORDS.signOut,
      START_WORDS.deleteAccount,
    ]);
    await act(async () => menu()[1].onSelect());
    expect(screenText(tree!)).toContain(START_WORDS.deleteAccount);
  });

  it("sends a signed-out visit to sign-in", () => {
    state.status = "unauthenticated";
    open();
    expect(find(START_WORDS.agree)).toHaveLength(0);
    const [redirect] = tree!.root.findAll(
      (node) => (node.type as unknown) === "Redirect",
    );
    expect(redirect!.props.href).toBe("/sign-in");
  });
});
