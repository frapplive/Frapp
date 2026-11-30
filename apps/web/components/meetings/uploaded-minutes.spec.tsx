import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: { current: undefined as unknown },
  requestUpload: vi.fn(),
  confirmUpload: vi.fn(),
  remove: vi.fn(),
  put: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks", () => ({
  useMinutesFile: () => ({ data: mocks.state.current }),
  useRequestMinutesFileUploadUrl: () => ({ mutateAsync: mocks.requestUpload }),
  useConfirmMinutesFile: () => ({ mutateAsync: mocks.confirmUpload }),
  useRemoveMinutesFile: () => ({ mutateAsync: mocks.remove, isPending: false }),
}));

vi.mock("@/lib/documents/document-upload", () => ({
  inspectDocumentFile: (file: File) =>
    file.name.endsWith(".pdf")
      ? { ok: true, contentType: "application/pdf" }
      : { ok: false, description: "That file type is not allowed." },
  putDocumentFile: async (
    _file: File,
    _type: string,
    ticket: () => Promise<unknown>,
  ) => {
    await ticket();
    return mocks.put();
  },
}));

vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/components/shared/confirm-dialog", () => ({
  useConfirmDialog: () => ({ confirm: mocks.confirm, confirmDialog: null }),
}));

const { UploadedMinutes } = await import("./uploaded-minutes");

const FILE = {
  file_name: "Minutes Nov 30.pdf",
  content_type: "application/pdf",
  size_bytes: 1000,
  uploaded_by: "u-eli",
  uploaded_by_name: "Eli Sorensen",
  uploaded_at: "2026-11-30T05:00:00.000Z",
  url: "https://inline",
  download_url: "https://save",
};

beforeEach(() => {
  mocks.state.current = undefined;
  for (const fn of [
    mocks.requestUpload,
    mocks.confirmUpload,
    mocks.remove,
    mocks.put,
    mocks.confirm,
    mocks.toast,
  ]) {
    fn.mockReset();
  }
});

describe("UploadedMinutes", () => {
  it("shows a reader nothing when there is no file", () => {
    mocks.state.current = { file: null, can_manage: false };
    const { container } = render(<UploadedMinutes meetingId="m-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing while the read is pending or refused", () => {
    const { container } = render(<UploadedMinutes meetingId="m-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the file with who uploaded it and a download, and no changes for a reader", () => {
    mocks.state.current = { file: FILE, can_manage: false };
    render(<UploadedMinutes meetingId="m-1" />);
    expect(screen.getByText("Minutes Nov 30.pdf")).toHaveAttribute(
      "href",
      "https://save",
    );
    expect(screen.getByText(/Eli Sorensen/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Download Minutes Nov 30.pdf" }),
    ).toHaveAttribute("href", "https://save");
    expect(screen.queryByText("Upload minutes")).not.toBeInTheDocument();
    expect(screen.queryByTestId("minutes-file-input")).not.toBeInTheDocument();
  });

  it("offers an editor Upload minutes, and uploads then confirms the path", async () => {
    mocks.state.current = { file: null, can_manage: true };
    mocks.requestUpload.mockResolvedValue({
      upload_url: "https://upload",
      storage_path: "chapters/c/minutes/m-1/u/Minutes.pdf",
    });
    mocks.put.mockResolvedValue("chapters/c/minutes/m-1/u/Minutes.pdf");
    render(<UploadedMinutes meetingId="m-1" />);
    expect(
      screen.getByRole("button", { name: /Upload minutes/ }),
    ).toBeVisible();
    const file = new File(["x"], "Minutes.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("minutes-file-input"), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(mocks.confirmUpload).toHaveBeenCalledWith({
        filename: "Minutes.pdf",
        content_type: "application/pdf",
        size_bytes: 1,
        storage_path: "chapters/c/minutes/m-1/u/Minutes.pdf",
      }),
    );
  });

  it("refuses a type Documents does not take before anything is sent", async () => {
    mocks.state.current = { file: null, can_manage: true };
    render(<UploadedMinutes meetingId="m-1" />);
    const file = new File(["x"], "page.html", { type: "text/html" });
    fireEvent.change(screen.getByTestId("minutes-file-input"), {
      target: { files: [file] },
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    expect(mocks.requestUpload).not.toHaveBeenCalled();
  });
});
