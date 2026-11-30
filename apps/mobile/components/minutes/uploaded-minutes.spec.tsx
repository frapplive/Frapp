/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MINUTES_FILE_COPY } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/** A meeting's uploaded minutes on the phone (#6313). */
const state = vi.hoisted(() => ({
  data: undefined as unknown,
  requestUpload: vi.fn(),
  confirmUpload: vi.fn(),
  remove: vi.fn(),
  pick: vi.fn(),
  put: vi.fn(),
  share: vi.fn(),
  menu: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMinutesFile: () => ({ data: state.data }),
  useRequestMinutesFileUploadUrl: () => ({ mutateAsync: state.requestUpload }),
  useConfirmMinutesFile: () => ({ mutateAsync: state.confirmUpload }),
  useRemoveMinutesFile: () => ({ mutateAsync: state.remove }),
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => true,
  pickDocumentFile: state.pick,
  pickDocumentPhoto: state.pick,
}));
vi.mock("@/lib/chat/gated-upload", () => ({
  uploadPickedImageGated: state.put,
}));
vi.mock("@/lib/more/document-file", () => ({
  shareNamedFile: state.share,
}));
vi.mock("@/components/item-actions-menu", () => ({
  openItemMenu: state.menu,
}));
vi.mock("@/lib/minutes/meetings-on", () => ({
  confirmAlert: state.confirm,
}));

import { UploadedMinutes } from "./uploaded-minutes";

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

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <UploadedMinutes meetingId="m1" />
      </FrappThemeProvider>,
    );
  });
  return tree;
}
const pressable = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    (node) =>
      typeof node.type === "string" && typeof node.props.onPress === "function",
  )[0];

beforeEach(() => {
  vi.clearAllMocks();
  state.data = undefined;
});

describe("UploadedMinutes", () => {
  it("draws nothing until the read answers, or for a reader with no file", () => {
    expect(render().toJSON()).toBeNull();
    state.data = { file: null, can_manage: false, can_remove: false };
    expect(render().toJSON()).toBeNull();
  });

  it("shows a reader the file and who uploaded it, and opens it in the share sheet", async () => {
    state.data = { file: FILE, can_manage: false, can_remove: false };
    state.share.mockResolvedValue(true);
    const tree = render();
    expect(screenText(tree)).toContain("Minutes Nov 30.pdf");
    expect(screenText(tree)).toContain("Eli Sorensen");
    await act(async () => pressable(tree).props.onPress());
    expect(state.share).toHaveBeenCalledWith(
      {
        key: "minutes-m1",
        url: "https://save",
        fileName: "Minutes Nov 30.pdf",
        contentType: "application/pdf",
      },
      expect.any(Function),
    );
  });

  it("gives a reader only Download in the long-press menu", () => {
    state.data = { file: FILE, can_manage: false, can_remove: false };
    const tree = render();
    act(() => pressable(tree).props.onLongPress());
    const actions = state.menu.mock.calls[0][0].actions as { key: string }[];
    expect(actions.map((a) => a.key)).toEqual(["download"]);
  });

  it("gives an editor Replace file and Remove file, removing after the confirm", async () => {
    state.data = { file: FILE, can_manage: true, can_remove: true };
    state.confirm.mockResolvedValue(true);
    const tree = render();
    act(() => pressable(tree).props.onLongPress());
    const actions = state.menu.mock.calls[0][0].actions as {
      key: string;
      destructive?: boolean;
      run: () => void;
    }[];
    expect(actions.map((a) => a.key)).toEqual([
      "download",
      "replace",
      "remove",
    ]);
    expect(actions[2].destructive).toBe(true);
    await act(async () => actions[2].run());
    expect(state.remove).toHaveBeenCalled();
  });

  it("gives an uploader who can't edit the minutes Remove file but not Replace file", () => {
    state.data = { file: FILE, can_manage: false, can_remove: true };
    const tree = render();
    act(() => pressable(tree).props.onLongPress());
    const actions = state.menu.mock.calls[0][0].actions as { key: string }[];
    expect(actions.map((a) => a.key)).toEqual(["download", "remove"]);
  });

  it("offers an editor Upload minutes, and files the uploaded path", async () => {
    state.data = { file: null, can_manage: true, can_remove: true };
    const image = {
      uri: "file:///minutes.pdf",
      filename: "minutes.pdf",
      contentType: "application/pdf",
      byteSize: 10,
    };
    state.pick.mockResolvedValue({ status: "picked", image });
    state.put.mockResolvedValue({
      status: "uploaded",
      image: { ...image, storagePath: "chapters/c/minutes/m1/u/minutes.pdf" },
    });
    const tree = render();
    expect(screenText(tree)).toContain(MINUTES_FILE_COPY.upload);
    await act(async () => pressable(tree).props.onPress());
    expect(state.confirmUpload).toHaveBeenCalledWith({
      filename: "minutes.pdf",
      content_type: "application/pdf",
      size_bytes: 10,
      storage_path: "chapters/c/minutes/m1/u/minutes.pdf",
    });
  });

  it("says why a pick was refused, under the row", async () => {
    state.data = { file: null, can_manage: true, can_remove: true };
    state.pick.mockResolvedValue({ status: "refused", reason: "Too big." });
    const tree = render();
    await act(async () => pressable(tree).props.onPress());
    expect(screenText(tree)).toContain("Too big.");
    expect(state.put).not.toHaveBeenCalled();
  });
});
