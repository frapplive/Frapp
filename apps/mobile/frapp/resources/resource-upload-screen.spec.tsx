import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  types: [
    { id: "t1", name: "Bylaws", sort_order: 0 },
    { id: "t2", name: "Budget", sort_order: 1 },
  ] as { id: string; name: string; sort_order: number }[],
  upload: vi.fn(),
  data: null as unknown,
}));

const HOUSE_ID = "folder-house";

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
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useResourcesData: () => state.data,
    useDocumentTypes: () => ({ data: state.types }),
    useRequestDocumentUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmDocumentUpload: () => ({ mutateAsync: vi.fn() }),
    useAddGoogleDriveLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useGoogleDriveLinkInfo: () => ({ data: undefined }),
  };
});

import { NO_DOCUMENT_TYPE, TOP_FOLDER_VALUE } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  folderRow,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { ResourceUploadScreen } from "@/frapp/resources/resource-upload-screen";
import { Toaster } from "@repo/ui/phone/toast";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** The library, with `folders` in it that files may be added to. */
const libraryOf = (...folders: [id: string, name: string][]) =>
  resourcesDataFixture({
    folders: folders.map(([id, name]) =>
      folderRow(name, { id, my_level: "manage", my_can_add: true }),
    ),
    documents: [],
    viewer: { manages: true, uploads: true },
    over: { error: undefined },
  });

/**
 * Upload on the phone (#7900 row 5): the Type picked is the one every file
 * of the run is filed under, and No type files none, as web's
 * `resource-upload.spec.tsx`.
 */
describe("the phone's Upload Type", () => {
  let tree: ReactTestRenderer | undefined;
  const onClose = vi.fn();
  beforeEach(() => {
    onClose.mockReset();
    state.data = libraryOf([HOUSE_ID, "House"]);
    state.upload
      .mockReset()
      .mockResolvedValue({ status: "uploaded", title: "x" });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    dropAllKeptDrafts();
  });
  const draw = async (folder = "House") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourceUploadScreen folder={folder} onClose={onClose} />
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

  describe("what was picked and not sent", () => {
    /** Leaves as the swipe back does, and opens Upload again. */
    const leaveAndReturn = async (folder?: string) => {
      act(() => tree!.unmount());
      await draw(folder);
    };

    it("is there again when Upload is opened for that folder, and for no other", async () => {
      state.data = libraryOf([HOUSE_ID, "House"], ["folder-rush", "Rush"]);
      await draw();
      await press(/^Add files/);
      await leaveAndReturn("Rush");
      expect(screenText(tree!)).not.toContain("Rush budget.pdf");
      await leaveAndReturn();
      expect(screenText(tree!)).toContain("Rush budget.pdf");
      expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.draftRestored);
      await press(new RegExp(`^${UNSAVED_CHANGES_WORDS.discard}$`));
      expect(screenText(tree!)).not.toContain("Rush budget.pdf");
      expect(screenText(tree!)).not.toContain(
        UNSAVED_CHANGES_WORDS.draftRestored,
      );
    });

    it("goes only once Cancel has asked", async () => {
      await draw();
      await press(/^Add files/);
      await press(new RegExp(`^${CONTROL_WORDS.cancel}$`));
      expect(onClose).not.toHaveBeenCalled();
      await press(new RegExp(`^${UNSAVED_CHANGES_WORDS.keep}$`));
      expect(screenText(tree!)).toContain("Rush budget.pdf");
      await press(new RegExp(`^${CONTROL_WORDS.cancel}$`));
      await press(new RegExp(`^${UNSAVED_CHANGES_WORDS.discard}$`));
      expect(onClose).toHaveBeenCalledOnce();
      await leaveAndReturn();
      expect(screenText(tree!)).not.toContain("Rush budget.pdf");
      // With nothing picked there is nothing to ask about.
      await press(new RegExp(`^${CONTROL_WORDS.cancel}$`));
      expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("keeps one that didn't go up, and lets go of the sent ones on the way back", async () => {
      state.upload.mockResolvedValueOnce({
        status: "refused",
        reason: "Too slow",
      });
      await draw();
      await sendOne();
      await press(new RegExp(`^${CONTROL_WORDS.back}$`));
      await leaveAndReturn();
      expect(screenText(tree!)).toContain("Too slow");
      await press(/^Try again/);
      await press(new RegExp(`^${CONTROL_WORDS.back}$`));
      await leaveAndReturn();
      expect(screenText(tree!)).not.toContain("Rush budget.pdf");
    });

    it("waits at the top once its folder is deleted, and is filed there", async () => {
      const sent = { image: {}, folder: "House", title: "Rush budget" };
      state.upload.mockResolvedValueOnce({
        status: "refused",
        reason: "Too slow",
        sent,
      });
      await draw();
      await sendOne();
      act(() => tree!.unmount());
      state.data = libraryOf();
      await draw(HOUSE_ID);
      expect(screenText(tree!)).toContain(
        "That folder is gone, so files go to the top of Resources.",
      );
      await press(/^Upload 1/);
      // Nor are the bytes already up filed under the name of the one deleted,
      // which would make it again.
      expect(state.upload).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ folder: null }),
        expect.anything(),
        expect.objectContaining({ folder: null }),
      );
    });
  });
});
