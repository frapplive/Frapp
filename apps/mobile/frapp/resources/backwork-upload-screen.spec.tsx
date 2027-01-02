import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["backwork:upload"] as string[],
  hold: null as string | null,
  upload: vi.fn(),
  /** What the next pick gives, and what it was picked for. */
  filename: "Exam 2.pdf",
  pickedFor: vi.fn(),
}));

vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => true,
  pickDocumentFile: async (into: unknown) => {
    state.pickedFor(into);
    return {
      status: "picked",
      image: {
        uri: "file:///exam-2.pdf",
        filename: state.filename,
        contentType: "application/pdf",
        byteSize: 2048,
      },
    };
  },
  pickDocumentPhoto: async () => ({ status: "cancelled" }),
}));
vi.mock("@/lib/more/backwork-upload", () => ({
  PICKED_FOR_BACKWORK: "backwork",
  uploadBackworkFile: state.upload,
}));
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({ access: { permissions: state.permissions } }),
}));
vi.mock("@/frapp/chat/chapter-modules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePaidWriteHold: () => ({ hold: state.hold }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
  useActiveChapterId: () => "chapter-1",
  useRequestBackworkUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmBackworkUpload: () => ({ mutateAsync: vi.fn() }),
}));

import { BACKWORK_UPLOAD_WORDS as WORDS } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { DraftRestored } from "@repo/ui/phone/unsaved-guard";
import { BackworkUploadScreen } from "@/frapp/resources/backwork-upload-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";

/** Upload backwork on the phone: one file, filed for the chapter at once. */
let tree: ReactTestRenderer | undefined;
const onClose = vi.fn();

beforeEach(() => {
  dropAllKeptDrafts();
  state.filename = "Exam 2.pdf";
  state.permissions = ["backwork:upload"];
  state.hold = null;
  onClose.mockReset();
  state.upload
    .mockReset()
    .mockResolvedValue({ status: "uploaded", title: "Exam 2" });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const draw = async (
  course: React.ComponentProps<typeof BackworkUploadScreen>["course"] = null,
) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <BackworkUploadScreen course={course} onClose={onClose} />
      </FrappUi>,
    );
  });
};
const main = () => tree!.root.findByType(Screen).props.bar.main;
const press = async (label: string) => {
  const node = tree!.root.findAll(
    (each) =>
      (each.type as unknown) === "Pressable" &&
      each.props.accessibilityLabel === label &&
      typeof each.props.onPress === "function",
  )[0];
  if (!node) throw new Error(`Nothing to press named ${label}`);
  await act(async () => node.props.onPress({}));
};
/** What holds a value under this name: a list, or the copies. */
const pick = async (label: string, value: string) => {
  const node = tree!.root.find(
    (each) =>
      each.props.label === label &&
      !!each.props.options &&
      typeof each.props.onChange === "function",
  );
  await act(async () => node.props.onChange(value));
};
const words = () => JSON.stringify(tree!.toJSON());
/** What the title's field holds. */
const title = () =>
  tree!.root.findAll(
    (each) =>
      (each.type as unknown) === "TextInput" &&
      typeof each.props.value === "string",
  )[0]!;
/** Swiped away, or gone by Android's back: nothing on the form is pressed. */
const swipeAway = () => {
  act(() => tree?.unmount());
  tree = undefined;
};

it("starts with the class it was opened from, and the file's own name", async () => {
  await draw({ department_code: "CHEM", course_number: "1100" });
  await press(WORDS.chooseFile);
  await pick(WORDS.semester, "Fall");
  await pick(WORDS.year, "2026");
  await pick(WORDS.copy, "Blank Copy");
  expect(main().unmet).toBeNull();
  await act(async () => main().onPress());
  expect(state.upload).toHaveBeenCalledWith(
    expect.objectContaining({ uri: "file:///exam-2.pdf" }),
    expect.objectContaining({
      title: "Exam 2",
      department_code: "CHEM",
      course_number: "1100",
      semester: "Fall",
      year: "2026",
      document_variant: "Blank Copy",
    }),
    expect.objectContaining({ chapterId: "chapter-1" }),
  );
  expect(state.pickedFor).toHaveBeenLastCalledWith("backwork");
  expect(toast).toHaveBeenCalledWith(
    expect.objectContaining({ line: WORDS.uploaded("Exam 2") }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("holds Upload until there is a file and a copy, and sends a student copy to web", async () => {
  await draw();
  expect(main().unmet).toBe(WORDS.pickFileFirst);
  await press(WORDS.chooseFile);
  expect(main().unmet).toBe(WORDS.pickCopyFirst);
  await pick(WORDS.copy, "Student Copy");
  expect(main().unmet).toBe(WORDS.studentCopyOnWeb);
  expect(words()).toContain(WORDS.studentCopyOnWebLine);
  await pick(WORDS.copy, "Answer Key");
  expect(main().unmet).toBeNull();
  expect(words()).not.toContain(WORDS.studentCopyOnWebLine);
  state.hold = "Read only";
  await pick(WORDS.copy, "Blank Copy");
  expect(main().unmet).toBe("Read only");
});

it("keeps everything typed when it fails, and says why", async () => {
  state.upload.mockResolvedValue({
    status: "refused",
    reason: "This file is already in Backwork.",
    final: false,
  });
  await draw({ department_code: "CHEM", course_number: "1100" });
  await press(WORDS.chooseFile);
  await pick(WORDS.copy, "Blank Copy");
  await act(async () => main().onPress());
  expect(onClose).not.toHaveBeenCalled();
  expect(errorToast).toHaveBeenCalledWith(
    expect.objectContaining({ line: "This file is already in Backwork." }),
  );
  expect(words()).toContain("Exam 2.pdf");
  expect(main()).toMatchObject({ unmet: null, pending: false });
});

it("asks before it throws a picked file away, and not before", async () => {
  await draw({ department_code: "CHEM", course_number: "1100" });
  await act(async () => tree!.root.findByType(Screen).props.bar.onCancel());
  expect(onClose).toHaveBeenCalledTimes(1);
  await press(WORDS.chooseFile);
  await act(async () => tree!.root.findByType(Screen).props.bar.onCancel());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("takes a removed file's name with it, and leaves one someone wrote", async () => {
  await draw();
  await press(WORDS.chooseFile);
  expect(title().props.value).toBe("Exam 2");
  await press(WORDS.removeFile);
  expect(title().props.value).toBe("");
  state.filename = "Lab report.pdf";
  await press(WORDS.chooseFile);
  expect(title().props.value).toBe("Lab report");
  await act(async () => title().props.onChangeText("Lab 3"));
  await press(WORDS.removeFile);
  expect(title().props.value).toBe("Lab 3");
});

it("keeps what it held when it is swiped away, for the class it was for", async () => {
  const chem = { department_code: "CHEM", course_number: "1100" };
  await draw(chem);
  await press(WORDS.chooseFile);
  await pick(WORDS.copy, "Blank Copy");
  swipeAway();
  await draw({ department_code: "MATH", course_number: "1010" });
  expect(words()).not.toContain("Exam 2.pdf");
  swipeAway();
  await draw(chem);
  expect(words()).toContain("Exam 2.pdf");
  expect(main().unmet).toBeNull();
  // Discard starts over, and what was sent or discarded never comes back.
  await act(async () => tree!.root.findByType(DraftRestored).props.onDiscard());
  expect(words()).not.toContain("Exam 2.pdf");
  await press(WORDS.chooseFile);
  await pick(WORDS.copy, "Blank Copy");
  await act(async () => main().onPress());
  swipeAway();
  await draw(chem);
  expect(words()).not.toContain("Exam 2.pdf");
});

it("has no form for someone who may not add backwork", async () => {
  state.permissions = ["backwork:admin"];
  await draw();
  expect(words()).toContain(WORDS.noRole);
  expect(words()).not.toContain(WORDS.chooseFile);
});
