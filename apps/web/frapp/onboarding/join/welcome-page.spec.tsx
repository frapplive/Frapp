import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JOIN_WORDS,
  NAME_LOCK_COPY,
  NICKNAME_COPY,
  REAL_NAME_COPY,
} from "@repo/validation";

/**
 * After a join on web (Cutover 4.2, #6560): Your room, then the front door
 * once per person, then the chapter's channel. Your room is the web's last
 * question, so leaving it finishes onboarding (#5815).
 */
const HOUSE = {
  classes: [{ id: "f26", name: "Fall 2026" }],
  members: [{ id: "m1", pledge_class_id: "f26" as string | null }],
  viewer_member_id: "m1",
  invited_pending: 0,
};

const state = vi.hoisted(() => ({
  me: {
    id: "u1",
    email: "jordan@state.edu",
    display_name: "Jordan Reyes",
    avatar_url: null,
  } as Record<string, unknown> | undefined,
  house: undefined as unknown,
  frontDoorPending: true as boolean | undefined,
  updateUser: vi.fn(async () => undefined),
  updateOnboarding: vi.fn(async () => undefined),
  markSeen: vi.fn(),
  replace: vi.fn(),
  pick: vi.fn(),
  only: null as string | null,
  nicknames: undefined as
    { enabled: boolean; nickname: string | null } | undefined,
  setNickname: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () =>
    new URLSearchParams(state.only ? `only=${state.only}` : ""),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({ data: state.me, isError: false }),
  useHouse: () => ({ data: state.house }),
  useUpdateUser: () => ({ mutateAsync: state.updateUser }),
  useOwnNickname: () => ({ data: state.nicknames }),
  useSetOwnNickname: () => ({ mutateAsync: state.setNickname }),
  useUpdateOnboarding: () => ({ mutateAsync: state.updateOnboarding }),
  useFrontDoorPending: () => state.frontDoorPending,
  useMarkFrontDoorSeen: () => ({ mutate: state.markSeen }),
  useChapterAccent: () => null,
}));
vi.mock("./join-session", () => ({
  useJoinSession: () => ({ state: "signed-in", user: null, recheck: vi.fn() }),
}));
vi.mock("../../profile/photo-change", () => ({
  usePhotoChange: () => ({ busy: false, pick: state.pick, input: null }),
}));

const { WelcomePage, WelcomeSteps } = await import("./welcome-page");

beforeEach(() => {
  vi.clearAllMocks();
  state.me = {
    id: "u1",
    email: "jordan@state.edu",
    display_name: "Jordan Reyes",
    avatar_url: null,
  };
  state.house = HOUSE;
  state.frontDoorPending = true;
  state.only = null;
  state.nicknames = undefined;
});
afterEach(cleanup);

const firstBox = () =>
  screen.getByRole("textbox", { name: REAL_NAME_COPY.firstLabel });
const lastBox = () =>
  screen.getByRole("textbox", { name: REAL_NAME_COPY.lastLabel });
const leave = () =>
  userEvent.click(screen.getByRole("button", { name: JOIN_WORDS.continue }));

describe("Your room", () => {
  it("fills the first and last name from the account, and shows the class an officer set", () => {
    render(<WelcomePage />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.roomTitle }),
    ).toBeInTheDocument();
    expect(firstBox()).toHaveValue("Jordan");
    expect(lastBox()).toHaveValue("Reyes");
    // No line on where the name came from (Paul, 2026-12-17).
    expect(screen.queryByText(/your Google account/)).toBeNull();
    // The room says whose it is: the name and the class written on it, and
    // the class is no greyed box beside the names (Paul, 2026-12-18).
    // Outside the photo's button, whose label would hide them from a screen
    // reader.
    for (const words of ["Jordan Reyes", "Fall 2026"]) {
      expect(screen.getByText(words).closest("button")).toBeNull();
    }
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    // No narration of where the room is (Paul, 2026-12-18).
    expect(screen.queryByText(/ground floor/i)).toBeNull();
  });

  it("writes the name on the room as it is typed", async () => {
    render(<WelcomePage />);
    await userEvent.clear(firstBox());
    await userEvent.type(firstBox(), "Jordy");
    expect(screen.getByText("Jordy Reyes")).toBeInTheDocument();
  });

  it("says an officer sets the class until one has", () => {
    state.house = { ...HOUSE, members: [{ id: "m1", pledge_class_id: null }] };
    render(<WelcomePage />);
    expect(screen.getByText(JOIN_WORDS.classSetBy)).toBeInTheDocument();
  });

  it("says nothing of the class while the house is still read", () => {
    state.house = undefined;
    render(<WelcomePage />);
    expect(screen.queryByText(JOIN_WORDS.classSetBy)).toBeNull();
  });

  it("fills the room with the photo at portrait size, the room changing it", () => {
    state.me = { ...state.me, avatar_url: "https://example.com/me.jpg" };
    render(<WelcomePage />);
    const room = screen.getByRole("button", { name: JOIN_WORDS.changePhoto });
    expect(room.querySelector(".fr\\:size-face-portrait")).not.toBeNull();
    expect(room.querySelector(".fr\\:size-face-large")).toBeNull();
  });

  it("adds a photo from the room", async () => {
    render(<WelcomePage />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.addPhoto }),
    );
    expect(state.pick).toHaveBeenCalled();
  });

  it("holds Continue until both boxes hold a name", async () => {
    state.me = { ...state.me, display_name: "jordan", email: "jordan@x.edu" };
    render(<WelcomePage />);
    expect(firstBox()).toHaveValue("");
    await userEvent.type(firstBox(), "Jordan");
    await leave();
    expect(state.updateUser).not.toHaveBeenCalled();
    await userEvent.type(lastBox(), "Reyes2");
    await userEvent.tab();
    expect(screen.getByText(REAL_NAME_COPY.notAName)).toBeInTheDocument();
    await leave();
    expect(state.updateUser).not.toHaveBeenCalled();
    expect(state.updateOnboarding).not.toHaveBeenCalled();
  });

  it("saves the first and last name and finishes onboarding, then opens the front door", async () => {
    render(<WelcomePage />);
    await userEvent.clear(lastBox());
    await userEvent.type(lastBox(), "O'Neil-Reyes");
    await leave();
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Jordan",
      last_name: "O'Neil-Reyes",
    });
    expect(state.updateOnboarding).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(
      await screen.findByRole("heading", { name: "You're in, Jordan." }),
    ).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("shows a locked name read-only and saves nothing", async () => {
    state.me = {
      ...state.me,
      first_name: "Jordan",
      last_name: "Reyes",
      name_confirmed_at: "2026-12-17T00:00:00.000Z",
      display_name_locked: true,
    };
    render(<WelcomePage />);
    expect(firstBox()).toHaveAttribute("readonly");
    expect(screen.getByText(NAME_LOCK_COPY.lockedLine)).toBeInTheDocument();
    await leave();
    expect(state.updateUser).not.toHaveBeenCalled();
  });

  it("goes straight to the chapter for someone who has walked through the door before", async () => {
    state.frontDoorPending = false;
    render(<WelcomePage />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    // Sent unchanged too: it is what confirms the name (#8209).
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Jordan",
      last_name: "Reyes",
    });
    expect(state.updateOnboarding).toHaveBeenCalledTimes(1);
  });

  it("a member back only for their name sees Your room alone, finishing nothing", async () => {
    state.only = "name";
    render(<WelcomePage />);
    await leave();
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.updateUser).toHaveBeenCalled();
    expect(state.updateOnboarding).not.toHaveBeenCalled();
  });

  it("offers to keep an old name as the nickname, ticked, and saves it after the name (#8231)", async () => {
    state.only = "name";
    state.me = { ...state.me, display_name: "Big Mike" };
    state.nicknames = { enabled: true, nickname: null };
    render(<WelcomePage />);
    await userEvent.clear(firstBox());
    await userEvent.type(firstBox(), "Michael");
    await userEvent.clear(lastBox());
    await userEvent.type(lastBox(), "Smith");
    const keep = screen.getByRole("checkbox", {
      name: NICKNAME_COPY.keepOld("Big Mike"),
    });
    expect(keep).toBeChecked();
    await leave();
    await waitFor(() =>
      expect(state.setNickname).toHaveBeenCalledWith("Big Mike"),
    );
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Michael",
      last_name: "Smith",
    });
  });

  it("says so when keeping the nickname fails, and goes on without it next (#8231)", async () => {
    state.only = "name";
    state.me = { ...state.me, display_name: "Big Mike" };
    state.nicknames = { enabled: true, nickname: null };
    state.setNickname.mockRejectedValueOnce(new Error("offline"));
    render(<WelcomePage />);
    await userEvent.clear(firstBox());
    await userEvent.type(firstBox(), "Michael");
    await userEvent.clear(lastBox());
    await userEvent.type(lastBox(), "Smith");
    await leave();
    expect(await screen.findByText(NICKNAME_COPY.keepFailed)).toBeTruthy();
    expect(state.replace).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", { name: NICKNAME_COPY.keepOld("Big Mike") }),
    ).not.toBeChecked();
    await leave();
    await waitFor(() => expect(state.replace).toHaveBeenCalled());
    expect(state.setNickname).toHaveBeenCalledTimes(1);
  });

  it("keeps no nickname when the offer is unticked, or where the chapter shows none", async () => {
    state.only = "name";
    state.me = { ...state.me, display_name: "Big Mike" };
    state.nicknames = { enabled: true, nickname: null };
    const { unmount } = render(<WelcomePage />);
    await userEvent.clear(firstBox());
    await userEvent.type(firstBox(), "Michael");
    await userEvent.click(
      screen.getByRole("checkbox", { name: NICKNAME_COPY.keepOld("Big Mike") }),
    );
    await leave();
    await waitFor(() => expect(state.replace).toHaveBeenCalled());
    expect(state.setNickname).not.toHaveBeenCalled();
    unmount();

    state.nicknames = { enabled: false, nickname: null };
    render(<WelcomePage />);
    await userEvent.clear(firstBox());
    await userEvent.type(firstBox(), "Michael");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("waits on the account before drawing a step", () => {
    state.frontDoorPending = undefined;
    render(<WelcomePage />);
    expect(
      screen.queryByRole("heading", { name: JOIN_WORDS.roomTitle }),
    ).toBeNull();
  });
});

describe("the front door after Your room", () => {
  it("records the walk-through once it opens", async () => {
    render(<WelcomePage />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.goInside }),
    );
    expect(state.markSeen).toHaveBeenCalledTimes(1);
  });
});

/**
 * After a yes to a bid (Cutover 4.3, #6561): the same steps, the name from
 * the rush sign-up when the account has none, ending in the class's channel.
 */
describe("the steps after a yes to a bid", () => {
  it("offers the rush sign-up's name, then ends in the class's channel", async () => {
    state.me = {
      id: "u2",
      email: "leo@state.edu",
      display_name: null,
      avatar_url: null,
    };
    state.frontDoorPending = false;
    render(
      <WelcomeSteps
        finishPath="/chat?channel=spring"
        prefill={{ first: "Leo", last: "Park" }}
      />,
    );
    expect(firstBox()).toHaveValue("Leo");
    expect(lastBox()).toHaveValue("Park");
    await leave();
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Leo",
      last_name: "Park",
    });
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith("/chat?channel=spring"),
    );
  });

  it("keeps the account's own name over the rush sign-up's", () => {
    render(<WelcomeSteps prefill={{ first: "Leo", last: "Park" }} />);
    expect(firstBox()).toHaveValue("Jordan");
    expect(lastBox()).toHaveValue("Reyes");
  });

  it("goes through the front door before the class's channel", async () => {
    render(<WelcomeSteps finishPath="/chat?channel=spring" />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    expect(
      await screen.findByRole("heading", { name: "You're in, Jordan." }),
    ).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });
});

describe("Welcome back after joining (#6564)", () => {
  it("joining in this browser marks the account held, so Welcome back never follows", () => {
    window.localStorage.removeItem("frapp.web.accounts-held");
    render(<WelcomePage />);
    expect(window.localStorage.getItem("frapp.web.accounts-held")).toContain(
      "u1",
    );
  });

  it("a name-only visit leaves Welcome back to come on a new browser (#8209)", () => {
    window.localStorage.removeItem("frapp.web.accounts-held");
    render(<WelcomeSteps nameOnly />);
    expect(
      window.localStorage.getItem("frapp.web.accounts-held") ?? "",
    ).not.toContain("u1");
  });
});
