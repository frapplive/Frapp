import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONBOARDING_YOU_COPY, JOIN_WORDS } from "@repo/validation";

/**
 * After a join on web (Cutover 4.2, #6560): Your room, then the front door
 * once per person, then the chapter's channel. Your room is the web's last
 * question, so leaving it finishes onboarding (#5815).
 */
const state = vi.hoisted(() => ({
  me: {
    id: "u1",
    email: "jordan@state.edu",
    display_name: "Jordan Reyes",
    avatar_url: null,
  } as Record<string, unknown> | undefined,
  house: {
    classes: [{ id: "f26", name: "Fall 2026" }],
    members: [{ id: "m1", pledge_class_id: "f26" }],
    viewer_member_id: "m1",
    invited_pending: 0,
  } as unknown,
  frontDoorPending: true as boolean | undefined,
  updateUser: vi.fn(async () => undefined),
  updateOnboarding: vi.fn(async () => undefined),
  markSeen: vi.fn(),
  replace: vi.fn(),
  pick: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({ data: state.me, isError: false }),
  useHouse: () => ({ data: state.house }),
  useUpdateUser: () => ({ mutateAsync: state.updateUser }),
  useUpdateOnboarding: () => ({ mutateAsync: state.updateOnboarding }),
  useFrontDoorPending: () => state.frontDoorPending,
  useMarkFrontDoorSeen: () => ({ mutate: state.markSeen }),
  useChapterAccent: () => null,
}));
vi.mock("./join-session", () => ({
  useJoinSession: () => ({ state: "signed-in", user: null, recheck: vi.fn() }),
  signInProviderOf: () => "google",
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
  state.frontDoorPending = true;
});
afterEach(cleanup);

const nameField = () =>
  screen.getByRole("textbox", { name: JOIN_WORDS.nameLabel });

describe("Your room", () => {
  it("fills the name from the account, says where from, and shows the class an officer set", () => {
    render(<WelcomePage />);
    expect(
      screen.getByRole("heading", { name: JOIN_WORDS.roomTitle }),
    ).toBeInTheDocument();
    expect(nameField()).toHaveValue("Jordan Reyes");
    expect(screen.getByText("From your Google account")).toBeInTheDocument();
    const klass = screen.getByRole("textbox", { name: JOIN_WORDS.classLabel });
    expect(klass).toHaveValue("Fall 2026");
    expect(klass).toHaveAttribute("readonly");
    expect(
      screen.getByText(JOIN_WORDS.roomPlace("Fall 2026")),
    ).toBeInTheDocument();
  });

  it("adds a photo from the room", async () => {
    render(<WelcomePage />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.addPhoto }),
    );
    expect(state.pick).toHaveBeenCalled();
  });

  it("asks for a name before going on", async () => {
    render(<WelcomePage />);
    await userEvent.clear(nameField());
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    expect(
      screen.getByText(ONBOARDING_YOU_COPY.nameRequired),
    ).toBeInTheDocument();
    expect(state.updateOnboarding).not.toHaveBeenCalled();
  });

  it("saves a changed name and finishes onboarding, then opens the front door", async () => {
    render(<WelcomePage />);
    await userEvent.clear(nameField());
    await userEvent.type(nameField(), "Jordan R. Reyes");
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    expect(state.updateUser).toHaveBeenCalledWith({
      display_name: "Jordan R. Reyes",
    });
    expect(state.updateOnboarding).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(
      await screen.findByRole("heading", { name: "You're in, Jordan." }),
    ).toBeInTheDocument();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("goes straight to the chapter for someone who has walked through the door before", async () => {
    state.frontDoorPending = false;
    render(<WelcomePage />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(state.updateUser).not.toHaveBeenCalled();
    expect(state.updateOnboarding).toHaveBeenCalledTimes(1);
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
        prefillName="Leo Park"
      />,
    );
    expect(nameField()).toHaveValue("Leo Park");
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.continue }),
    );
    expect(state.updateUser).toHaveBeenCalledWith({ display_name: "Leo Park" });
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith("/chat?channel=spring"),
    );
  });

  it("keeps the account's own name over the rush sign-up's", () => {
    render(<WelcomeSteps prefillName="Leo Park" />);
    expect(nameField()).toHaveValue("Jordan Reyes");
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
});
