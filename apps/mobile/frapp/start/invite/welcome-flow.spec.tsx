import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  me: {} as Record<string, unknown>,
  nicknames: undefined as
    { enabled: boolean; nickname: string | null } | undefined,
  updateUser: vi.fn(),
  setNickname: vi.fn(),
  finish: vi.fn(),
  house: null as unknown,
  primer: {
    showPrimer: true,
    ready: true,
    action: "ask" as const,
    isRequesting: false,
    turnOn: vi.fn(),
    notNow: vi.fn(),
  },
}));

vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentUser: () => state.me,
  useUpdateUser: () => ({ mutateAsync: state.updateUser }),
}));
vi.mock("@repo/hooks/use-nickname", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnNickname: () => ({ data: state.nicknames }),
  useSetOwnNickname: () => ({ mutateAsync: state.setNickname }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateOnboarding: () => ({ mutateAsync: state.finish }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Kappa Tau Gamma" } }),
}));
vi.mock("@repo/hooks/use-house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: () => ({ data: undefined }),
}));
// What the app opens on, read ahead (`app-ahead.spec.tsx`).
vi.mock("../app-ahead", () => ({ AppAhead: () => null }));
vi.mock("../leaving", () => ({
  useLeaving: () => ({
    menu: [{ label: "Sign out", onSelect: vi.fn() }],
    dialog: null,
  }),
}));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: vi.fn(),
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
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
  useAuthSession: () => ({ status: state.status }),
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushPrimer: () => state.primer,
}));

import { NICKNAME_COPY, REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { HOME_PATH } from "../../shell/places";
import { FrappUi } from "../../ui/provider";
import { WelcomeFlow } from "./welcome-flow";

/**
 * The phone's `/welcome`, for a member who left halfway through joining: their
 * name where it was never given, then notifications, and joining is over only
 * once those are answered (#5815). Which step comes when is
 * `use-welcome-flow.spec.ts`'s.
 */
describe("the phone's welcome for a member who hasn't finished joining", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const here = (label: string) => find(label).length > 0;

  const open = (nameOnly = false) => {
    act(() => {
      tree = create(
        <FrappUi>
          <WelcomeFlow nameOnly={nameOnly} />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const type = (label: string, name: string) =>
    act(() => find(label, "onChangeText")[0]!.props.onChangeText(name));
  const account = (over: Record<string, unknown> = {}) => {
    state.me = {
      data: { id: "u-rusty", display_name: "Rusty Cartwright", ...over },
      isError: false,
      refetch: vi.fn(),
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    state.status = "authenticated";
    state.nicknames = undefined;
    state.primer.showPrimer = true;
    account();
    for (const call of [state.updateUser, state.setNickname, state.finish])
      call.mockReset().mockResolvedValue(undefined);
    state.primer.turnOn.mockReset().mockResolvedValue("allowed");
    state.primer.notNow.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("asks nothing while the account is read", () => {
    state.me = { data: undefined, isError: false };
    open();
    expect(here(START_WORDS.continue)).toBe(false);
    expect(here(START_WORDS.notifyOn)).toBe(false);
  });

  it("takes their name, then asks about notifications, which ends joining", async () => {
    account({ display_name: null });
    open();
    await press(START_WORDS.continue);
    expect(state.updateUser).not.toHaveBeenCalled();
    type(REAL_NAME_COPY.firstLabel, "Rusty");
    type(REAL_NAME_COPY.lastLabel, "Cartwright");
    expect(state.house).toMatchObject({
      place: "room",
      name: "Kappa Tau Gamma",
      you: { initials: "RC", waiting: false },
    });
    await press(START_WORDS.continue);
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Rusty",
      last_name: "Cartwright",
    });
    expect(state.finish).not.toHaveBeenCalled();
    await press(START_WORDS.notNow);
    expect(state.finish).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("doesn't ask for a name that is theirs already", () => {
    account({ display_name_locked: true });
    open();
    expect(here(START_WORDS.notifyOn)).toBe(true);
  });

  it("is over by itself with a name and nothing to ask the phone", async () => {
    account({ display_name_locked: true });
    state.primer.showPrimer = false;
    open();
    await act(async () => undefined);
    expect(state.finish).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("stays when joining can't be marked as over, and says so, with a way on", async () => {
    account({ display_name_locked: true });
    state.finish.mockRejectedValueOnce({ statusCode: 503 });
    open();
    await press(START_WORDS.notNow);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    expect(router.replace).not.toHaveBeenCalled();
    expect(here(START_WORDS.notNow)).toBe(false);
    await press(START_WORDS.continue);
    expect(state.finish).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("has the account's menu on both steps, since nothing else leads out", () => {
    open();
    expect(here(START_WORDS.menu)).toBe(true);
    act(() => tree!.unmount());
    account({ display_name_locked: true });
    open();
    expect(here(START_WORDS.notifyOn)).toBe(true);
    expect(here(START_WORDS.menu)).toBe(true);
  });

  it("goes home after the name alone, for a member who only owes that (#8209)", async () => {
    open(true);
    await press(START_WORDS.continue);
    expect(state.updateUser).toHaveBeenCalledTimes(1);
    expect(here(START_WORDS.notifyOn)).toBe(false);
    expect(state.finish).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("offers to keep an old name as the nickname, where the chapter shows them (#8231)", async () => {
    account({ display_name: "Spitter" });
    open();
    expect(screenText(tree!)).not.toContain(NICKNAME_COPY.keepOld("Spitter"));
    act(() => tree!.unmount());
    state.nicknames = { enabled: true, nickname: null };
    open();
    type(REAL_NAME_COPY.firstLabel, "Rusty");
    type(REAL_NAME_COPY.lastLabel, "Cartwright");
    expect(screenText(tree!)).toContain(NICKNAME_COPY.keepOld("Spitter"));
    await press(START_WORDS.continue);
    expect(state.setNickname).toHaveBeenCalledWith("Spitter");
  });

  it("says an account that couldn't be read, and reads it again", async () => {
    const refetch = vi.fn();
    state.me = {
      data: undefined,
      isError: true,
      error: { statusCode: 503 },
      refetch,
    };
    open();
    const [message] = said.toast.mock.calls[0]!;
    expect(message).toMatchObject({ tone: "error" });
    message.retry();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("is no place for someone signed out", () => {
    state.status = "unauthenticated";
    open();
    expect(here(START_WORDS.continue)).toBe(false);
  });
});
