import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  types: [
    { id: "t1", name: "Bylaws", sort_order: 0 },
    { id: "t2", name: "Budget", sort_order: 1 },
  ] as { id: string; name: string; sort_order: number }[],
  upload: vi.fn(),
}));

const HOUSE_ID = vi.hoisted(() => "folder-house");

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => true,
  pickDocumentFile: async () => ({
    status: "picked",
    image: {
      uri: "file:///rush.pdf",
      filename: "Rush budget.pdf",
      contentType: "application/pdf",
      byteSize: 10,
    },
  }),
  pickDocumentPhoto: async () => ({ status: "cancelled" }),
  uploadDocumentPhoto: state.upload,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { folderRow, resourcesDataFixture } = await vi.importActual<
    typeof import("@repo/hooks/resources-fixtures")
  >("@repo/hooks/resources-fixtures");
  const data = resourcesDataFixture({
    folders: [
      folderRow("House", {
        id: HOUSE_ID,
        my_level: "manage",
        my_can_add: true,
      }),
    ],
    documents: [],
    viewer: { manages: true, uploads: true },
    over: { error: undefined },
  });
  return {
    ...actual,
    useChapterAccent: () => null,
    useResourcesData: () => data,
    useDocumentTypes: () => ({ data: state.types }),
    useRequestDocumentUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmDocumentUpload: () => ({ mutateAsync: vi.fn() }),
    useAddGoogleDriveLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useGoogleDriveLinkInfo: () => ({ data: undefined }),
  };
});

import { NO_DOCUMENT_TYPE, TOP_FOLDER_VALUE } from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { ResourceUploadScreen } from "@/frapp/resources/resource-upload-screen";
import { Toaster } from "@repo/ui/phone/toast";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/**
 * Upload on the phone (#7900 row 5): the Type picked is the one every file
 * of the run is filed under, and No type files none, as web's
 * `resource-upload.spec.tsx`.
 */
describe("the phone's Upload Type", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.upload
      .mockReset()
      .mockResolvedValue({ status: "uploaded", title: "x" });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (folder = "House") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourceUploadScreen folder={folder} onClose={vi.fn()} />
          <Toaster />
        </FrappUi>,
      );
    });
  };
  const typePicker = () =>
    tree!.root.find(
      (node) => node.props.label === "Type" && !!node.props.options,
    );
  const press = async (label: RegExp) => {
    const node = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        label.test(String(each.props.accessibilityLabel ?? "")) &&
        typeof each.props.onPress === "function",
    )[0];
    if (!node) throw new Error(`Nothing to press named ${label}`);
    await act(async () => node.props.onPress());
  };
  const sendOne = async () => {
    await press(/^Add files/);
    await press(/^Upload 1/);
  };

  it("offers No type, then the chapter's types", async () => {
    await draw();
    expect(
      (typePicker().props.options as { label: string }[]).map((o) => o.label),
    ).toEqual(["No type", "Bylaws", "Budget"]);
  });

  it("files the run under the type picked", async () => {
    await draw();
    await act(async () => typePicker().props.onChange("Budget"));
    await sendOne();
    expect(state.upload).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ folder: "House", documentType: "Budget" }),
      expect.anything(),
      undefined,
    );
  });

  it("files into the folder it was opened from, by its id too", async () => {
    await draw(HOUSE_ID);
    await sendOne();
    expect(state.upload).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ folder: "House" }),
      expect.anything(),
      undefined,
    );
  });

  it.each([
    ["folder", "Folder", TOP_FOLDER_VALUE, { folder: null }],
    ["type", "Type", "Budget", { documentType: "Budget" }],
  ])(
    "takes down a failed run's Try again once the %s is changed, so the form's own sends them as they are set",
    async (_what, label, value, sent) => {
      state.upload.mockResolvedValueOnce({
        status: "failed",
        reason: "You can't add files here.",
      });
      await draw();
      await sendOne();
      expect(screenText(tree!)).toContain("1 file not uploaded");
      const picker = tree!.root.find(
        (node) => node.props.label === label && !!node.props.options,
      );
      await act(async () => picker.props.onChange(value));
      expect(screenText(tree!)).not.toContain("1 file not uploaded");
      await press(/^Try again/);
      expect(state.upload).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining(sent),
        expect.anything(),
        undefined,
      );
    },
  );

  it("offers Cancel only until something is sent, which leaving doesn't stop", async () => {
    const offered = () =>
      [CONTROL_WORDS.cancel, CONTROL_WORDS.back].filter(
        (label) =>
          tree!.root.findAll(
            (each) =>
              (each.type as unknown) === "Pressable" &&
              each.props.accessibilityLabel === label,
          ).length > 0,
      );
    let done: (sent: { status: string; title: string }) => void = () => {};
    state.upload.mockReturnValue(
      new Promise((resolve) => {
        done = resolve;
      }),
    );
    await draw();
    expect(offered()).toEqual([CONTROL_WORDS.cancel]);
    await sendOne();
    expect(offered()).toEqual([CONTROL_WORDS.back]);
    await act(async () => done({ status: "uploaded", title: "x" }));
    expect(offered()).toEqual([CONTROL_WORDS.back]);
  });

  it("files none when No type is picked again", async () => {
    await draw();
    await act(async () => typePicker().props.onChange("Budget"));
    await act(async () => typePicker().props.onChange(NO_DOCUMENT_TYPE));
    await sendOne();
    expect(state.upload).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ documentType: null }),
      expect.anything(),
      undefined,
    );
  });
});
