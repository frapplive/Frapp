import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { AUTH_ROUTES, PROTECTED_ROUTE_PREFIXES } from "../../proxy";
import { AUTH_FLIP_MAP } from "../flip-map.js";

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  send: vi.fn(),
  verify: vi.fn(),
  password: vi.fn(),
  startOAuth: vi.fn(),
  toast: vi.fn(),
  clearShellCache: vi.fn(),
  replace: vi.fn(),
  assign: vi.fn(),
  GET: vi.fn(),
  view: null as HouseView | null,
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useSearchParams: () => state.params,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { verifyOtp: state.verify, signInWithPassword: state.password },
  }),
}));
vi.mock("@/lib/auth/email-code", () => ({ requestEmailCode: state.send }));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.startOAuth,
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));
vi.mock("@/lib/shell-cache/shell-cache-clear", () => ({
  clearShellCache: state.clearShellCache,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../house/house", () => ({
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));

const { SignInPage } = await import("./sign-in-page");

const EMAIL = "casey@example.com";
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const field = (name: string) => screen.getByLabelText(name);
const heading = (name: string) => screen.findByRole("heading", { name });

function open(params: Record<string, string> = {}) {
  state.params = new URLSearchParams(params);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FrappClientProvider client={state as never} chapterId={null}>
        <SignInPage />
      </FrappClientProvider>
    </QueryClientProvider>,
  );
}
async function toTheCode(params?: Record<string, string>) {
  open(params);
  await press(START_WORDS.email);
  await userEvent.type(field(START_WORDS.emailLabel), EMAIL);
  await press(START_WORDS.sendCode);
  await heading(START_WORDS.codeTitle);
}
const enterCode = () => userEvent.type(field(START_WORDS.codeLabel), "482913");

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/sign-in");
  state.send.mockResolvedValue(undefined);
  state.verify.mockResolvedValue({ error: null });
  state.password.mockResolvedValue({ error: null });
  state.startOAuth.mockResolvedValue({ error: null, handedOff: true });
  state.GET.mockResolvedValue({ data: [{ id: "chapter-1" }] });
  vi.stubGlobal("location", {
    ...window.location,
    origin: "https://app.frapp.test",
    assign: state.assign,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * Signing in at Frapp's house on the web: what each step draws, and where it
 * leads. What comes next when one fails is `use-sign-in-flow.spec.ts`'s.
 */
describe("the web's sign-in", () => {
  describe("the ways in", () => {
    it("are Frapp's name, the house, the ways in and the Terms, with nothing else", () => {
      open();
      expect(state.view).toMatchObject({ place: "street", letters: null });
      expect(screen.getByRole("img", { name: "Frapp" })).toBeInTheDocument();
      expect(
        screen.getAllByRole("button").map((button) => button.textContent),
      ).toEqual([START_WORDS.apple, START_WORDS.google, START_WORDS.email]);
      expect(screen.getByRole("link", { name: "Terms" })).toBeInTheDocument();
      expect(screen.queryByRole("heading")).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
      // Whoever signs in next starts with no kept shell (#5049).
      expect(state.clearShellCache).toHaveBeenCalled();
    });

    it("come back to where you were going, and never to another site", async () => {
      open({ redirectTo: "/events?day=2026-12-16" });
      await press(START_WORDS.google);
      expect(state.startOAuth).toHaveBeenLastCalledWith(
        expect.anything(),
        "google",
        "https://app.frapp.test",
        "/events?day=2026-12-16",
      );
      cleanup();
      open({ redirectTo: "https://evil.test/" });
      await press(START_WORDS.google);
      expect(state.startOAuth.mock.lastCall?.[3]).toMatch(/^\/(?!\/)/);
    });

    it("say in a toast that one didn't open, or that the browser has it", async () => {
      state.startOAuth.mockResolvedValueOnce({ error: new Error("no") });
      open();
      await press(START_WORDS.apple);
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: "Unable to start sign-in." }),
      );
      await press(START_WORDS.apple);
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: "Sign-in opened in your browser" }),
      );
    });
  });

  describe("an address and its code", () => {
    it("asks for the address up at the door, and goes back by the arrow or the browser", async () => {
      open();
      await press(START_WORDS.email);
      expect(await heading(START_WORDS.emailTitle)).toBeInTheDocument();
      expect(field(START_WORDS.emailLabel)).toHaveFocus();
      expect(state.view).toMatchObject({ place: "porch" });
      expect(screen.queryByRole("button", { name: START_WORDS.apple })).toBe(
        null,
      );
      await press(START_WORDS.back);
      expect(
        screen.getByRole("button", { name: START_WORDS.apple }),
      ).toBeInTheDocument();

      await press(START_WORDS.email);
      act(() => window.history.back());
      expect(
        await screen.findByRole("button", { name: START_WORDS.apple }),
      ).toBeInTheDocument();
    });

    it("says where the code went, and lights the door as it goes in", async () => {
      await toTheCode();
      expect(state.send).toHaveBeenCalledExactlyOnceWith(EMAIL);
      expect(screen.getByText(START_WORDS.codeLine(EMAIL))).toBeInTheDocument();
      expect(state.view).toMatchObject({ place: "porch", digits: 0 });
      await userEvent.type(field(START_WORDS.codeLabel), "48");
      expect(state.view).toMatchObject({ digits: 2 });
    });

    it("says a wrong code under the boxes, and the door is knocked on", async () => {
      state.verify.mockResolvedValueOnce({
        error: Object.assign(new Error("Token has expired or is invalid"), {
          code: "otp_expired",
        }),
      });
      await toTheCode();
      await enterCode();
      await waitFor(() => expect(state.view?.knocks).toBe(1));
      expect(
        screen.getAllByRole("alert").some((alert) => alert.textContent !== ""),
      ).toBe(true);
      expect(state.assign).not.toHaveBeenCalled();
    });
  });

  it("signs in with a password, for an account that has one", async () => {
    open();
    await press(START_WORDS.email);
    await press(START_WORDS.havePassword);
    await heading(START_WORDS.passwordTitle);
    // Once the last step's field has handed over the keyboard and gone.
    await userEvent.type(
      await screen.findByLabelText(START_WORDS.emailLabel),
      EMAIL,
    );
    await userEvent.type(field(START_WORDS.passwordLabel), "a long password");
    await press(START_WORDS.signIn);
    expect(state.password).toHaveBeenCalledExactlyOnceWith({
      email: EMAIL,
      password: "a long password",
    });
    await waitFor(() => expect(state.assign).toHaveBeenCalled());
  });

  describe("signed in", () => {
    it("opens the door on the page you were going to", async () => {
      await toTheCode({ redirectTo: "/check-in?event=e1" });
      await enterCode();
      await waitFor(() =>
        expect(state.assign).toHaveBeenCalledExactlyOnceWith(
          "/check-in?event=e1",
        ),
      );
      expect(state.view).toMatchObject({ place: "through" });
      expect(state.replace).not.toHaveBeenCalled();
    });

    it("walks an account with no chapter into the room", async () => {
      state.GET.mockResolvedValue({ data: [] });
      await toTheCode();
      await enterCode();
      await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/join"));
      expect(state.assign).not.toHaveBeenCalled();
    });

    it("goes back to an invite without asking which chapters there are", async () => {
      await toTheCode({ redirectTo: "/join?token=abc" });
      await enterCode();
      await waitFor(() =>
        expect(state.replace).toHaveBeenCalledWith("/join?token=abc"),
      );
      expect(state.GET).not.toHaveBeenCalled();
    });

    it("lets the app's own gate decide when the chapters can't be read", async () => {
      state.GET.mockRejectedValue(new TypeError("Failed to fetch"));
      await toTheCode();
      await enterCode();
      await waitFor(() => expect(state.assign).toHaveBeenCalledOnce());
    });
  });

  it("says once why you are back here", async () => {
    open({ signedOut: "session_ended" });
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledExactlyOnceWith({
        line: SIGN_IN_WORDS.sessionEnded,
      }),
    );
    cleanup();
    state.toast.mockClear();
    open({ authError: "otp_expired" });
    await waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
  });
});

describe("its address", () => {
  it("is never signed in first, and takes sign-up's", () => {
    for (const route of ["/sign-in", "/desktop-sign-in"]) {
      expect(
        PROTECTED_ROUTE_PREFIXES.some(
          (prefix) => route === prefix || route.startsWith(`${prefix}/`),
        ),
        route,
      ).toBe(false);
    }
    // Signed in, the proxy sends a visit to sign-in on to where it was going.
    expect(AUTH_ROUTES).toEqual(["/sign-in"]);
    expect(AUTH_FLIP_MAP["/sign-in"]).toEqual({ kind: "home" });
    expect(AUTH_FLIP_MAP["/desktop-sign-in"]).toEqual({ kind: "home" });
    expect(AUTH_FLIP_MAP["/sign-up"]).toMatchObject({
      kind: "redirect",
      to: "/sign-in",
    });
  });
});
