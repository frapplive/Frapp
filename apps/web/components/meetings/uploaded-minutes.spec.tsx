import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type React from "react";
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

vi.mock("@repo/hooks/document-file-upload", () => ({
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

// The menu's entries as plain buttons, so a test can see and pick them
// without driving Radix's context menu.
vi.mock("@/components/shared/row-menu", () => ({
  RowMenu: ({
    entries,
    children,
  }: {
    entries: {
      type: string;
      key: string;
      label?: string;
      onSelect?: () => void;
    }[];
    children: (button: React.ReactNode) => React.ReactElement;
  }) =>
    children(
      <div data-testid="row-menu">
        {entries
          .filter((entry) => entry.type === "item")
          .map((entry) => (
            <button key={entry.key} type="button" onClick={entry.onSelect}>
              {entry.label}
            </button>
          ))}
      </div>,
    ),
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
    mocks.state.current = { file: null, can_manage: false, can_remove: false };
    const { container } = render(<UploadedMinutes meetingId="m-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing while the read is pending or refused", () => {
    const { container } = render(<UploadedMinutes meetingId="m-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the file with who uploaded it and a download, and no changes for a reader", () => {
    mocks.state.current = { file: FILE, can_manage: false, can_remove: false };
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
    const menu = screen.getByTestId("row-menu");
    expect(menu).toHaveTextContent("Download");
    expect(menu).not.toHaveTextContent("Replace file");
    expect(menu).not.toHaveTextContent("Remove file");
  });

  it("gives an editor Replace file and Remove file, removing only after the confirm", async () => {
    mocks.state.current = { file: FILE, can_manage: true, can_remove: true };
    mocks.confirm
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ comment: "" });
    render(<UploadedMinutes meetingId="m-1" />);
    expect(screen.getByRole("button", { name: "Replace file" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Remove file" }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove file" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
  });

  it("gives an uploader who can't edit the minutes Remove file but not Replace file", () => {
    mocks.state.current = { file: FILE, can_manage: false, can_remove: true };
    render(<UploadedMinutes meetingId="m-1" />);
    expect(screen.getByRole("button", { name: "Remove file" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Replace file" }),
    ).not.toBeInTheDocument();
  });

  it("offers an editor Upload minutes, and uploads then confirms the path", async () => {
    mocks.state.current = { file: null, can_manage: true, can_remove: true };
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
    mocks.state.current = { file: null, can_manage: true, can_remove: true };
    render(<UploadedMinutes meetingId="m-1" />);
    const file = new File(["x"], "page.html", { type: "text/html" });
    fireEvent.change(screen.getByTestId("minutes-file-input"), {
      target: { files: [file] },
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    expect(mocks.requestUpload).not.toHaveBeenCalled();
  });
});
