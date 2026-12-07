import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  FolderDialog,
  type FolderManagement,
} from "@/components/documents/folder-management";
import { DocumentAccessDialog } from "@/components/documents/document-access";
import type { ChapterDocument } from "@/components/documents/document-types";
import {
  useGatedDialog,
  type SubscriptionGate,
} from "@/components/shared/subscription-gate";

/**
 * #5595: the New folder, Edit folder and Who can see dialogs are controlled
 * Radix dialogs with no `DialogTrigger`. Radix's modal content focuses its
 * trigger on close, so without a hand-back focus fell to `<body>` and a
 * keyboard user restarted at the top of the page.
 */

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDocumentAccessOptions: () => ({
    data: { options: [], always: null },
    isSuccess: true,
    isError: false,
  }),
  useSetDocumentAccess: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

const gate = {
  allowed: true,
  isOffline: false,
  isPending: false,
  noticeRef: { current: null },
  noticeId: "gate-notice",
  state: { allowed: true },
  controlProps: () => ({}),
} as unknown as SubscriptionGate;

function Folders() {
  const folderDialog = useGatedDialog(gate);
  const [folderDraft, setFolderDraft] = useState({
    id: null as string | null,
    name: "",
    whoCanSee: null as string[] | null,
    synced: false,
  });
  const management = {
    folderDialog,
    folderDraft,
    setFolderDraft,
    folderBusy: false,
    handleSaveFolder: (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      folderDialog.setOpen(false);
    },
  } as unknown as FolderManagement;
  return (
    <main id="main-content">
      <button type="button" onClick={() => folderDialog.setOpen(true)}>
        New folder
      </button>
      <FolderDialog gate={gate} management={management} />
    </main>
  );
}

const DOC = {
  id: "d-1",
  title: "Bylaws",
  folder: null,
  who_can_see: null,
} as unknown as ChapterDocument;

function Access() {
  const [doc, setDoc] = useState<ChapterDocument | null>(null);
  return (
    <main id="main-content">
      <button type="button" onClick={() => setDoc(DOC)}>
        Who can see Bylaws
      </button>
      <DocumentAccessDialog
        doc={doc}
        gate={gate}
        onClose={() => setDoc(null)}
      />
    </main>
  );
}

describe("Documents dialogs hand focus back on close (#5595)", () => {
  it.each([
    [
      "Escape",
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByLabelText("Folder name"));
        await user.keyboard("{Escape}");
      },
    ],
    [
      "Cancel",
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole("button", { name: "Cancel" }));
      },
    ],
    [
      "Save",
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.type(screen.getByLabelText("Folder name"), "Rush");
        await user.keyboard("{Enter}");
      },
    ],
  ])(
    "New folder: %s returns focus to the New folder button",
    async (_, close) => {
      const user = userEvent.setup();
      render(<Folders />);
      const opener = screen.getByRole("button", { name: "New folder" });
      await user.click(opener);
      await screen.findByRole("dialog", { name: "New folder" });
      await close(user);
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "New folder" })).toBeNull(),
      );
      await waitFor(() => expect(document.activeElement).toBe(opener));
    },
  );

  it("Who can see: Escape returns focus to the control that opened it", async () => {
    const user = userEvent.setup();
    render(<Access />);
    const opener = screen.getByRole("button", { name: "Who can see Bylaws" });
    await user.click(opener);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
