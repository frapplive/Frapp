import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignedInDevice } from "@repo/hooks/signed-in-devices";
import type { WelcomeBackData } from "@repo/hooks";

/**
 * Back in a new browser (Cutover 4.6, #6564): Welcome back, its long-away
 * variant, the "Signed in on this browser" card in the first channel, and
 * what the browser remembers. People are made up.
 */
const state = vi.hoisted(() => ({
  data: null as unknown as WelcomeBackData,
  replace: vi.fn(),
  reduced: false,
  userId: "u-jordan" as string | null,
  devices: undefined as SignedInDevice[] | undefined,
  mutate: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useWelcomeBackData: () => state.data,
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => state.userId,
}));
vi.mock("@repo/hooks/signed-in-devices", () => ({
  useSignedInDevices: () => ({ data: state.devices }),
  useSignOutDevice: () => ({ mutate: state.mutate, isPending: false }),
}));
vi.mock("../../ui/reduced-motion", () => ({
  usePrefersReducedMotion: () => state.reduced,
}));

const { SIGNED_IN_CARD_WORDS, WELCOME_BACK_WORDS } =
  await import("@repo/validation");
const { WelcomeBackPage, asksForSomewhere } =
  await import("./welcome-back-page");
const { SignedInCard } = await import("./signed-in-card");
const memory = await import("./welcome-back-memory");

const base: WelcomeBackData = {
  ready: true,
  userId: "u-jordan",
  name: "Jordan Reyes",
  chapter: { name: "Northfield", university: "State University" },
  houseCounts: null,
  cameWithYou: ["profile", "channels", "settings"],
  away: null,
  rows: [],
  announcementsId: "ch-announce",
  landingId: "ch-general",
};

const device = (over: Partial<SignedInDevice>): SignedInDevice => ({
  session_id: "s",
  app: "mobile",
  platform: "ios",
  label: "iPhone 17",
  current: false,
  signed_in_at: null,
  last_seen_at: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  memory.resetWelcomeBackMemoryForTests();
  state.data = { ...base };
  state.reduced = false;
  state.userId = "u-jordan";
  state.devices = [
    device({
      session_id: "here",
      app: "web",
      label: "Chrome on Mac",
      current: true,
    }),
    device({
      session_id: "old",
      label: "iPhone 13",
      last_seen_at: "2026-11-02T12:00:00Z",
    }),
  ];
});
afterEach(cleanup);

describe("Welcome back on the web (#6564)", () => {
  it("greets the member with what came with them, and no front door", () => {
    render(<WelcomeBackPage />);
    expect(
      screen.getByText("Northfield · State University"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Welcome back, Jordan." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your name and photo, your channels and your settings came with you.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Go inside")).toBeNull();
  });

  it("Continue opens the chapter's channel, marks the browser, and owes the card", async () => {
    render(<WelcomeBackPage />);
    await userEvent.click(
      screen.getByRole("button", { name: WELCOME_BACK_WORDS.next }),
    );
    expect(state.replace).toHaveBeenCalledWith("/chat");
    expect(window.localStorage.getItem("frapp.web.accounts-held")).toBe(
      JSON.stringify(["u-jordan"]),
    );
    expect(window.localStorage.getItem("frapp.web.signed-in-card")).toBe(
      "u-jordan",
    );
  });

  it("Continue stays on a page the member was headed to, the link kept (#6564 review)", async () => {
    window.history.replaceState(null, "", "/events?event=e1");
    try {
      render(<WelcomeBackPage />);
      await userEvent.click(
        screen.getByRole("button", { name: WELCOME_BACK_WORDS.next }),
      );
      // The gate opens the page it drew this over once the browser holds
      // the account: nothing replaces the address.
      expect(state.replace).not.toHaveBeenCalled();
      expect(window.localStorage.getItem("frapp.web.accounts-held")).toBe(
        JSON.stringify(["u-jordan"]),
      );
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("tells a page asked for from the app's own landing", () => {
    expect(asksForSomewhere("/", "")).toBe(false);
    expect(asksForSomewhere("/messages", "")).toBe(false);
    expect(asksForSomewhere("/chat", "")).toBe(false);
    expect(asksForSomewhere("/chat", "?channel=c1")).toBe(true);
    expect(asksForSomewhere("/events", "")).toBe(true);
  });

  it("draws the phone's still shape while the account and chapter read (#6564 review)", () => {
    state.data = { ...base, ready: false };
    render(<WelcomeBackPage />);
    expect(
      screen.getByRole("status", { name: WELCOME_BACK_WORDS.title(null) }),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-house-state="empty"]')).not.toBeNull();
  });

  it("back after a long time: the days, the new faces and what was missed", async () => {
    state.data = {
      ...base,
      away: { days: 41, newFaces: 4 },
      rows: [
        { kind: "announcements", count: 6, latest: "Formal tickets" },
        { kind: "events", count: 2, next: "Chapter · Sunday" },
        { kind: "tasks", count: 1, due: "Due Friday" },
      ],
    };
    render(<WelcomeBackPage />);
    expect(
      screen.getByText("41 days away · 4 new faces in the house"),
    ).toBeInTheDocument();
    expect(screen.getByText("Latest: Formal tickets")).toBeInTheDocument();
    expect(screen.getByText("events this week")).toBeInTheDocument();
    expect(screen.getByText("Due Friday")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: WELCOME_BACK_WORDS.catchUp }),
    );
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=ch-announce");
  });

  it("Go to Messages skips", async () => {
    state.data = { ...base, away: { days: 41, newFaces: 0 } };
    render(<WelcomeBackPage />);
    expect(screen.getByText("41 days away")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: WELCOME_BACK_WORDS.skip }),
    );
    expect(state.replace).toHaveBeenCalledWith("/messages");
  });

  it("draws nothing to read until the account and chapter answer", () => {
    state.data = { ...base, ready: false };
    render(<WelcomeBackPage />);
    expect(screen.queryByRole("heading")).toBeNull();
  });
});

describe("the house on Welcome back (#6564)", () => {
  const houseState = () =>
    document
      .querySelector("[data-house-state]")
      ?.getAttribute("data-house-state");
  const houseCounts = { home: 1, total: 1, yours: "home" as const };

  it("lights the house, then your window last", () => {
    state.data = { ...base, houseCounts };
    render(<WelcomeBackPage />);
    expect(houseState()).toBe("arriving");
  });

  it("back after a long time: rings the new faces", () => {
    state.data = {
      ...base,
      houseCounts: { ...houseCounts, home: 5, total: 5, arrived: 4 },
      away: { days: 40, newFaces: 4 },
    };
    render(<WelcomeBackPage />);
    expect(houseState()).toBe("newFaces");
  });
});

describe("Signed in on this browser (#6564)", () => {
  it("shows nothing when no card is owed", () => {
    const view = render(<SignedInCard hidden={false} />);
    expect(view.container.textContent).toBe("");
  });

  it("names the phone still signed in, and signs it out", async () => {
    memory.owesSignedInCard("u-jordan");
    state.mutate.mockImplementation(
      (_id: string, handlers: { onSuccess: () => void }) =>
        handlers.onSuccess(),
    );
    const view = render(<SignedInCard hidden={false} />);
    expect(
      screen.getByText(SIGNED_IN_CARD_WORDS.browserTitle),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your iPhone 13 is still signed in."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: SIGNED_IN_CARD_WORDS.signOut }),
    );
    expect(state.mutate).toHaveBeenCalledWith("old", expect.anything());
    expect(view.container.textContent).toBe("");
    expect(window.localStorage.getItem("frapp.web.signed-in-card")).toBeNull();
  });

  it("says so when signing out fails", async () => {
    memory.owesSignedInCard("u-jordan");
    state.mutate.mockImplementation(
      (_id: string, handlers: { onError: () => void }) => handlers.onError(),
    );
    render(<SignedInCard hidden={false} />);
    await userEvent.click(
      screen.getByRole("button", { name: SIGNED_IN_CARD_WORDS.signOut }),
    );
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: SIGNED_IN_CARD_WORDS.signOutFailed,
      }),
    );
  });

  it("with no other phone, only dismisses, for good", async () => {
    memory.owesSignedInCard("u-jordan");
    state.devices = [device({ app: "web", current: true })];
    const view = render(<SignedInCard hidden={false} />);
    expect(screen.getByText(SIGNED_IN_CARD_WORDS.plain)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: SIGNED_IN_CARD_WORDS.signOut }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: SIGNED_IN_CARD_WORDS.dismiss }),
    );
    expect(view.container.textContent).toBe("");
  });

  it("gives way to another line, and is never another account's", () => {
    memory.owesSignedInCard("u-someone-else");
    const view = render(<SignedInCard hidden={false} />);
    expect(view.container.textContent).toBe("");
    view.unmount();
    memory.owesSignedInCard("u-jordan");
    const hidden = render(<SignedInCard hidden />);
    expect(hidden.container.textContent).toBe("");
  });
});

describe("the browser's memory (#6564)", () => {
  it("keeps going when storage is refused", () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    try {
      expect(() => memory.rememberHeldAccount("u-jordan")).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
  });

  it("never drops an account another tab added since this one read (#6564 review)", () => {
    memory.resetWelcomeBackMemoryForTests();
    memory.rememberHeldAccount("u-here");
    // Another tab remembers its own account in the meantime.
    window.localStorage.setItem(
      "frapp.web.accounts-held",
      JSON.stringify(["u-here", "u-other-tab"]),
    );
    memory.rememberHeldAccount("u-next");
    const written = JSON.parse(
      window.localStorage.getItem("frapp.web.accounts-held") ?? "[]",
    ) as string[];
    expect([...written].sort()).toEqual(["u-here", "u-next", "u-other-tab"]);
    expect(written.at(-1)).toBe("u-next");
  });

  it("reads what an earlier visit left", () => {
    window.localStorage.setItem("frapp.web.accounts-held", '["u-old"]');
    memory.resetWelcomeBackMemoryForTests();
    memory.rememberHeldAccount("u-new");
    expect(window.localStorage.getItem("frapp.web.accounts-held")).toBe(
      JSON.stringify(["u-old", "u-new"]),
    );
  });
});
