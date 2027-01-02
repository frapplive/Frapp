import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  status: undefined as unknown,
  pick: vi.fn(),
  preload: vi.fn(),
  forget: vi.fn(),
  connectPicked: vi.fn(),
  connectLink: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/google-drive-picker", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  pickDriveFolder: state.pick,
  preloadDrivePicker: state.preload,
  forgetDrivePickerSignIn: state.forget,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useGoogleDriveStatus: () => ({ data: state.status }),
    useConnectPickedGoogleDrive: () => ({
      mutateAsync: state.connectPicked,
      isPending: false,
    }),
    useConnectGoogleDrive: () => ({
      mutate: state.connectLink,
      isPending: false,
    }),
  };
});

import {
  DRIVE_SHARE_CHECK_MS,
  DRIVE_SHARE_WAIT_MS,
  DrivePickerError,
} from "@/lib/google-drive-picker";
import { ConnectDriveDialog } from "./drive-connect";

const PICKER = { client_id: "c", api_key: "k", app_id: "a" };
const STATUS = {
  available: true,
  service_account_email: "frapp@example.iam",
  picker: PICKER,
  connection: null,
};
const FOLDER = { id: "drive-1", name: "Chapter files", accessToken: "t" };

function shareByHand() {
  return Object.assign(new Error("share it"), {
    statusCode: 409,
    code: "google_drive.share_by_hand",
    body: { code: "google_drive.share_by_hand" },
  });
}

describe("ConnectDriveDialog", () => {
  beforeEach(() => {
    state.status = STATUS;
    state.pick.mockReset();
    state.preload.mockReset();
    state.preload.mockResolvedValue(undefined);
    state.forget.mockReset();
    state.connectPicked.mockReset();
    state.connectLink.mockReset();
    toast.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("offers Google's picker first, and loads it when the dialog opens", () => {
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    expect(
      screen.getByText("Choose a folder in Google Drive"),
    ).toBeInTheDocument();
    expect(state.preload).toHaveBeenCalled();
    expect(screen.queryByLabelText("Folder link")).toBeNull();
  });

  it("connects a pick at once and closes", async () => {
    const onClose = vi.fn();
    state.pick.mockResolvedValue(FOLDER);
    state.connectPicked.mockResolvedValue({});
    render(<ConnectDriveDialog open onClose={onClose} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    expect(state.connectPicked).toHaveBeenCalledWith({
      folderId: "drive-1",
      accessToken: "t",
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Chapter files connected. Copying it now",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("asks for the share by hand, then connects by itself once it lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onClose = vi.fn();
    state.pick.mockResolvedValue(FOLDER);
    state.connectPicked.mockRejectedValueOnce(shareByHand());
    render(<ConnectDriveDialog open onClose={onClose} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    expect(
      await screen.findByText("Share it with Frapp as an Editor"),
    ).toBeInTheDocument();
    expect(screen.getByText("frapp@example.iam")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the share")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    state.connectPicked.mockResolvedValueOnce({});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRIVE_SHARE_CHECK_MS);
    });
    expect(state.connectPicked).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps waiting through a failure a later check may not meet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state.pick.mockResolvedValue(FOLDER);
    state.connectPicked
      .mockRejectedValueOnce(shareByHand())
      .mockRejectedValueOnce(
        Object.assign(new Error("down"), { statusCode: 503 }),
      );
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    await screen.findByText("Waiting for the share");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRIVE_SHARE_CHECK_MS);
    });
    expect(state.connectPicked).toHaveBeenCalledTimes(2);
    expect(state.forget).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Waiting for the share")).toBeInTheDocument();
  });

  it("checks again when the tab comes back, and stops waiting after ten minutes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state.pick.mockResolvedValue(FOLDER);
    state.connectPicked.mockRejectedValue(shareByHand());
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    await screen.findByText("Waiting for the share");
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(state.connectPicked).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(
        DRIVE_SHARE_WAIT_MS + DRIVE_SHARE_CHECK_MS,
      );
    });
    expect(screen.queryByText("Waiting for the share")).toBeNull();
    const calls = state.connectPicked.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRIVE_SHARE_CHECK_MS * 3);
    });
    expect(state.connectPicked.mock.calls.length).toBe(calls);
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(state.connectPicked.mock.calls.length).toBe(calls + 1);
  });

  it("connects a new pick even while the last folder's check is in flight", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onClose = vi.fn();
    const other = { id: "drive-2", name: "Officer files", accessToken: "t2" };
    state.pick.mockResolvedValueOnce(FOLDER).mockResolvedValueOnce(other);
    state.connectPicked
      .mockRejectedValueOnce(shareByHand())
      // The waiting check for the first folder never answers.
      .mockReturnValueOnce(new Promise(() => undefined))
      .mockResolvedValueOnce({});
    render(<ConnectDriveDialog open onClose={onClose} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    await screen.findByText("Waiting for the share");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DRIVE_SHARE_CHECK_MS);
    });
    expect(state.connectPicked).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByText("Chapter files"));
    expect(state.connectPicked).toHaveBeenLastCalledWith({
      folderId: "drive-2",
      accessToken: "t2",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("says a refusal, forgets the sign-in, and lets them pick again", async () => {
    state.pick.mockResolvedValue(FOLDER);
    state.connectPicked.mockRejectedValue(
      Object.assign(new Error("no"), {
        statusCode: 403,
        message: "You can only view that folder.",
      }),
    );
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: expect.any(String) }),
      ),
    );
    expect(state.forget).toHaveBeenCalled();
    expect(
      screen.getByText("Choose a folder in Google Drive"),
    ).toBeInTheDocument();
  });

  it("says why the picker couldn't open", async () => {
    state.pick.mockRejectedValue(
      new DrivePickerError("Your browser blocked Google's sign-in window."),
    );
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(screen.getByText("Choose a folder in Google Drive"));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Your browser blocked Google's sign-in window.",
        }),
      ),
    );
    expect(state.connectPicked).not.toHaveBeenCalled();
  });

  it("keeps the link one press away, and back", async () => {
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Paste a folder link instead" }),
    );
    expect(screen.getByLabelText("Folder link")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Choose it in Google Drive instead" }),
    );
    expect(
      screen.getByText("Choose a folder in Google Drive"),
    ).toBeInTheDocument();
  });

  it("opens on the picker again after a Connect that used the link", async () => {
    const view = render(<ConnectDriveDialog open onClose={() => undefined} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Paste a folder link instead" }),
    );
    view.rerender(
      <ConnectDriveDialog open={false} onClose={() => undefined} />,
    );
    view.rerender(<ConnectDriveDialog open onClose={() => undefined} />);
    expect(
      screen.getByText("Choose a folder in Google Drive"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Folder link")).toBeNull();
  });

  it("connects by link alone where the server has no picker", () => {
    state.status = { ...STATUS, picker: null };
    render(<ConnectDriveDialog open onClose={() => undefined} />);
    expect(screen.getByLabelText("Folder link")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Choose it in Google Drive instead",
      }),
    ).toBeNull();
    expect(state.preload).not.toHaveBeenCalled();
  });
});
