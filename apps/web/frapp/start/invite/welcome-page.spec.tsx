import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  me: {} as Record<string, unknown>,
  nicknames: undefined as
    { enabled: boolean; nickname: string | null } | undefined,
  updateUser: vi.fn(),
  setNickname: vi.fn(),
  finish: vi.fn(),
  toast: vi.fn(),
  replace: vi.fn(),
  view: null as unknown,
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () => state.params,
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
vi.mock("../leaving", () => ({
  useLeaving: () => ({
    menu: [{ label: "Sign out", onSelect: vi.fn() }],
    dialog: null,
  }),
}));
vi.mock("../gate/own-email", () => ({ useOwnEmail: () => null }));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: vi.fn(),
    input: null,
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import { NICKNAME_COPY, REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { WelcomePage } from "./welcome-page";

const open = (search = "") => {
  state.params = new URLSearchParams(search);
  return render(<WelcomePage />);
};
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const type = (label: string, name: string) =>
  userEvent.type(screen.getByLabelText(label), name);
const account = (over: Record<string, unknown> = {}) => {
  state.me = {
    data: { id: "u-rusty", display_name: "Rusty Cartwright", ...over },
    isError: false,
    refetch: vi.fn(),
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  state.nicknames = undefined;
  account();
  for (const call of [state.updateUser, state.setNickname, state.finish])
    call.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

/**
 * The web's `/welcome`, for a member who left halfway through joining: their
 * name where it was never given, and joining is over. Which step comes when is
 * `use-welcome-flow.spec.ts`'s.
 */
describe("the web's welcome for a member who hasn't finished joining", () => {
  it("asks nothing while the account is read", () => {
    state.me = { data: undefined, isError: false };
    open();
    expect(screen.queryByRole("button")).toBeNull();
    expect(state.finish).not.toHaveBeenCalled();
  });

  it("takes their name in their own chapter's room, which ends joining", async () => {
    account({ display_name: null });
    open();
    await press(START_WORDS.continue);
    expect(state.updateUser).not.toHaveBeenCalled();
    await type(REAL_NAME_COPY.firstLabel, "Rusty");
    await type(REAL_NAME_COPY.lastLabel, "Cartwright");
    expect(state.view).toMatchObject({
      place: "room",
      name: "Kappa Tau Gamma",
      you: { initials: "RC", waiting: false },
    });
    await press(START_WORDS.continue);
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Rusty",
      last_name: "Cartwright",
    });
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.finish).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
  });

  it("is over by itself with a name that is theirs already", async () => {
    account({ display_name_locked: true });
    open();
    expect(screen.queryByRole("button")).toBeNull();
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.finish).toHaveBeenCalledTimes(1);
    expect(state.updateUser).not.toHaveBeenCalled();
  });

  it("stays when that can't be marked, and says so, with a way on", async () => {
    account({ display_name_locked: true });
    state.finish.mockRejectedValueOnce({ statusCode: 503 });
    open();
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(state.replace).not.toHaveBeenCalled();
    await press(START_WORDS.continue);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
  });

  it("has the account's menu, since nothing else here leads out of it", () => {
    open();
    expect(
      screen.getByRole("button", { name: START_WORDS.menu }),
    ).toBeInTheDocument();
  });

  it("finishes nothing for a member who only owes their name (#8209)", async () => {
    open("only=name");
    await press(START_WORDS.continue);
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.updateUser).toHaveBeenCalledTimes(1);
    expect(state.finish).not.toHaveBeenCalled();
  });

  it("offers to keep an old name as the nickname, where the chapter shows them (#8231)", async () => {
    account({ display_name: "Spitter" });
    open();
    expect(screen.queryByText(NICKNAME_COPY.keepOld("Spitter"))).toBeNull();
    cleanup();
    state.nicknames = { enabled: true, nickname: null };
    open();
    await type(REAL_NAME_COPY.firstLabel, "Rusty");
    await type(REAL_NAME_COPY.lastLabel, "Cartwright");
    expect(
      screen.getByRole("checkbox", { name: NICKNAME_COPY.keepOld("Spitter") }),
    ).toBeChecked();
    await press(START_WORDS.continue);
    await waitFor(() =>
      expect(state.setNickname).toHaveBeenCalledWith("Spitter"),
    );
  });

  it("says an account that couldn't be read, and reads it again", () => {
    const refetch = vi.fn();
    state.me = {
      data: undefined,
      isError: true,
      error: { statusCode: 503 },
      refetch,
    };
    open();
    const [message] = state.toast.mock.calls[0]!;
    expect(message).toMatchObject({ tone: "error" });
    message.retry();
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
