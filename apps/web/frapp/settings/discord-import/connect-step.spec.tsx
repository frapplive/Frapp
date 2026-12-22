import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { networkMock } from "@/tests/network";

const state = vi.hoisted(() => ({
  beginConnect: vi.fn(),
  confirmConnect: vi.fn(),
  availability: { available: true } as { available: boolean },
  connection: { connected: false } as Record<string, unknown>,
  // The connection read's state, over a settled one.
  read: {} as Record<string, unknown>,
  beginPending: false,
  confirmPending: false,
  refetch: vi.fn(),
}));
const { mockOffline } = vi.hoisted(() => ({ mockOffline: { value: false } }));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/hooks", () => ({
  useDiscordAvailability: () => ({ data: state.availability }),
  useDiscordConnection: () => ({
    data: state.connection,
    isPending: false,
    isPaused: false,
    isError: false,
    refetch: state.refetch,
    ...state.read,
  }),
  useBeginDiscordConnect: () => ({
    mutateAsync: state.beginConnect,
    isPending: state.beginPending,
  }),
  useConfirmDiscordConnect: () => ({
    mutateAsync: state.confirmConnect,
    isPending: state.confirmPending,
  }),
}));
vi.mock("@/lib/providers/network-provider", () => networkMock(mockOffline));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

import { ConnectStep } from "./connect-step";

const HANDSHAKE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/**
 * The wizard's hold on the step, as the shell keeps it: the token until it
 * is spent, the refusal, and the access answer, across Back and Continue
 * (`shown` unmounts and remounts the step).
 */
function Harness({
  handshake = null,
  onConnected = () => {},
}: {
  handshake?: string | null;
  onConnected?: () => void;
}) {
  const [shown, setShown] = useState(true);
  const [unspent, setUnspent] = useState<string | null>(handshake);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [accessGiven, setAccessGiven] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setShown((s) => !s)}>
        Toggle
      </button>
      {shown ? (
        <ConnectStep
          handshake={unspent}
          onHandshakeSpent={(spent) => setUnspent(spent ? null : handshake)}
          confirmError={confirmError}
          onConfirmErrorChange={setConfirmError}
          accessGiven={accessGiven}
          onAccessGivenChange={setAccessGiven}
          onConnected={onConnected}
        />
      ) : null}
    </>
  );
}

function backAndContinue() {
  fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
  fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
}

const STALE =
  "Couldn't recheck the Discord connection. This is the last answer that loaded.";

beforeEach(() => {
  state.availability = { available: true };
  state.connection = { connected: false };
  state.read = {};
  state.beginPending = false;
  state.confirmPending = false;
  state.confirmConnect.mockReset();
  state.confirmConnect.mockResolvedValue({ connected: true });
  state.beginConnect.mockReset();
  state.refetch.mockReset();
  toast.mockReset();
  mockOffline.value = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("ConnectStep — its async states (#2500)", () => {
  it("says the connection could not be checked, naming it, with a retry", () => {
    state.read = { data: undefined, isError: true };
    render(<Harness />);
    expect(
      screen.getByText("Couldn't check the Discord connection"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Add to Server/ })).toBeNull();
  });

  it("says it can't check offline, rather than checking for ever", () => {
    state.read = { data: undefined, isPending: true, isPaused: true };
    render(<Harness />);
    expect(screen.getByText("Can't check Discord offline")).toBeInTheDocument();
    expect(
      screen.getByText("Reconnect to check whether your server is connected."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: /Checking whether/ }),
    ).toBeNull();
  });

  it("says it can't check offline when the read failed while offline", () => {
    mockOffline.value = true;
    state.read = { data: undefined, isError: true };
    render(<Harness />);
    expect(screen.getByText("Can't check Discord offline")).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't check the Discord connection"),
    ).toBeNull();
  });

  it("keeps the last answer through a refetch that fails, and says so", () => {
    state.connection = {
      connected: true,
      guild_name: "Tau Nu",
      connected_discord_username: "paul",
    };
    state.read = { isError: true };
    render(<Harness />);
    expect(screen.getByText("Connected to Tau Nu")).toBeInTheDocument();
    expect(screen.getByText("Authorized by paul.")).toBeInTheDocument();
    expect(screen.getByText(STALE).closest('[role="status"]')).not.toBeNull();
  });

  it("says a 'not connected' answer is the last that loaded, too", () => {
    state.read = { isError: true };
    render(<Harness />);
    expect(
      screen.getByRole("button", { name: /Add to Server/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(STALE)).toBeInTheDocument();
  });

  it("announces the confirm while it runs", () => {
    state.confirmPending = true;
    render(<Harness />);
    expect(
      screen.getByRole("status", { name: "Confirming your Discord server…" }),
    ).toBeInTheDocument();
  });

  it("announces the check while it runs", () => {
    state.read = { data: undefined, isPending: true };
    render(<Harness />);
    expect(
      screen.getByRole("status", {
        name: "Checking whether Discord is connected…",
      }),
    ).toBeInTheDocument();
  });
});

describe("ConnectStep — confirming what the callback parked", () => {
  it("confirms automatically when the browser returns with a handshake", async () => {
    render(<Harness handshake={HANDSHAKE} />);
    await waitFor(() =>
      expect(state.confirmConnect).toHaveBeenCalledWith({
        handshake: HANDSHAKE,
      }),
    );
    // The token is sent back to the API, never drawn.
    expect(screen.queryByText(HANDSHAKE)).toBeNull();
  });

  it("confirms exactly once, so a double render cannot spend the token twice", async () => {
    const { rerender } = render(<Harness handshake={HANDSHAKE} />);
    rerender(<Harness handshake={HANDSHAKE} />);
    await waitFor(() => expect(state.confirmConnect).toHaveBeenCalledTimes(1));
  });

  it("does NOT confirm when there is no handshake: a plain visit binds nothing", async () => {
    render(<Harness />);
    expect(
      await screen.findByRole("button", { name: /Add to Server/ }),
    ).toBeInTheDocument();
    expect(state.confirmConnect).not.toHaveBeenCalled();
  });

  it("does not confirm again when Back and Continue bring the step back", async () => {
    state.connection = { connected: true, guild_name: "Tau Nu" };
    render(<Harness handshake={HANDSHAKE} />);
    await waitFor(() => expect(state.confirmConnect).toHaveBeenCalledTimes(1));
    backAndContinue();
    expect(await screen.findByText(/Tau Nu/)).toBeInTheDocument();
    expect(state.confirmConnect).toHaveBeenCalledTimes(1);
  });

  // A 400 spent the token; a 503 or a request that never arrived did not.
  it.each([
    { refusal: "a 400, which spent it", error: { statusCode: 400 }, calls: 1 },
    { refusal: "a 503, which did not", error: { statusCode: 503 }, calls: 2 },
    {
      refusal: "a request that never arrived",
      error: new TypeError("Failed to fetch"),
      calls: 2,
    },
  ])(
    "after $refusal, Back and Continue leave $calls confirm(s) in all",
    async ({ error, calls }) => {
      state.confirmConnect.mockRejectedValueOnce(error);
      render(<Harness handshake={HANDSHAKE} />);
      await waitFor(() =>
        expect(
          screen.getByText("Could not confirm that server"),
        ).toBeInTheDocument(),
      );
      backAndContinue();
      await waitFor(() =>
        expect(state.confirmConnect).toHaveBeenCalledTimes(calls),
      );
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(state.confirmConnect).toHaveBeenCalledTimes(calls);
    },
  );

  it("shows the reason in place when the confirmation is refused, and still after Back and Continue", async () => {
    state.confirmConnect.mockRejectedValueOnce({
      statusCode: 400,
      message: "That Discord confirmation does not belong to this chapter.",
    });
    render(<Harness handshake={HANDSHAKE} />);
    expect(
      await screen.findByText(/does not belong to this chapter/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Could not confirm that server"),
    ).toBeInTheDocument();
    backAndContinue();
    expect(
      await screen.findByText(/does not belong to this chapter/),
    ).toBeInTheDocument();
    expect(state.confirmConnect).toHaveBeenCalledTimes(1);
  });

  it("falls back to its own sentence for a refusal not written for members", async () => {
    state.confirmConnect.mockRejectedValueOnce(new Error("boom"));
    render(<Harness handshake={HANDSHAKE} />);
    expect(
      await screen.findByText(
        "That Discord authorization could not be confirmed for this chapter.",
      ),
    ).toBeInTheDocument();
  });
});

describe("ConnectStep — connecting", () => {
  it("sends the admin to Discord with today's return address", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    state.beginConnect.mockResolvedValue({
      authorize_url: "https://discord.com/oauth2/authorize?x=1",
    });
    render(<Harness />);
    expect(
      screen.getByText(/The bot asks for two permissions and no others/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to Server" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith(
        "https://discord.com/oauth2/authorize?x=1",
      ),
    );
    expect(state.beginConnect).toHaveBeenCalledWith({
      return_path: "/settings?tab=chat&tool=discord-import&wizard=bot",
    });
  });

  it("says so when the connection can't start", async () => {
    state.beginConnect.mockResolvedValue({});
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Server" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: "Could not start the Discord connection.",
        tone: "error",
      }),
    );
  });

  it("says Opening Discord… while the link is fetched", () => {
    state.beginPending = true;
    render(<Harness />);
    expect(
      screen.getByRole("button", { name: "Opening Discord…" }),
    ).toHaveAttribute("aria-busy", "true");
  });

  it("withdraws Add to Server, with a reason, once the API has switched Connect off", () => {
    state.availability = { available: false };
    render(<Harness />);
    expect(
      screen.getByText("Connecting Discord is not available here right now"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Go back and choose Upload an export, which does the same job.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add to Server" }),
    ).toBeDisabled();
  });

  it("keeps a connected chapter moving, and says why it cannot switch servers, while connecting is withdrawn", () => {
    state.availability = { available: false };
    state.connection = { connected: true, guild_name: "Tau Nu" };
    const onConnected = vi.fn();
    render(<Harness onConnected={onConnected} />);
    expect(
      screen.getByText(/Connecting a different server is not available/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Connect a different server" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it("asks for the bot to be given channel access before the scan, and holds Continue until it has", () => {
    state.connection = { connected: true, guild_name: "Tau Nu" };
    const onConnected = vi.fn();
    render(<Harness onConnected={onConnected} />);
    expect(
      screen.getByText(
        "Give the bot access to the channels you want to import",
      ),
    ).toBeInTheDocument();
    const next = screen.getByRole("button", { name: "Continue" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(next);
    expect(onConnected).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /given the Frapp bot a role that can see the channels/,
      }),
    );
    expect(next).not.toHaveAttribute("aria-disabled");
    fireEvent.click(next);
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it("keeps the channel-access answer across Back and Continue", () => {
    state.connection = { connected: true, guild_name: "Tau Nu" };
    render(<Harness />);
    fireEvent.click(screen.getByRole("checkbox"));
    backAndContinue();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("names the server it is connected to, or says so plainly when it has no name", () => {
    state.connection = { connected: true };
    render(<Harness />);
    expect(
      screen.getByText("Connected to your Discord server"),
    ).toBeInTheDocument();
    expect(screen.getByText("Authorized.")).toBeInTheDocument();
  });
});
