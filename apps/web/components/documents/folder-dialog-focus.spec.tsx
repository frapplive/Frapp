import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  FolderDialog,
  type FolderManagement,
} from "@/components/documents/folder-management";
import { FolderMenu, FolderRail } from "@/components/documents/folder-rail";
import type { DocumentMarks } from "@/components/documents/use-document-marks";
import { DocumentAccessDialog } from "@/components/documents/document-access";
import type {
  ChapterDocument,
  FolderRow,
} from "@/components/documents/document-types";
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

vi.mock("@/lib/auth/use-auth-user-id", () => ({
  useAuthUserId: () => "u-1",
}));
vi.mock("@/components/shared/can", () => ({
  Can: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const RUSH: FolderRow = { id: "f-rush", name: "Rush", sort_order: 0 };
const marks = {
  starsFailed: false,
  retryStars: () => {},
  starred: new Set<string>(),
  isStarred: () => false,
  toggleStar: () => {},
  setPinned: async () => {},
  pinBusy: false,
} as unknown as DocumentMarks;

/** The real rail, inline or in the narrow page's Folder popover, opening the real dialog. */
function Folders({ inPopover = false }: { inPopover?: boolean }) {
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
    openFolderDialog: (folder: FolderRow | null) => {
      setFolderDraft({
        id: folder?.id ?? null,
        name: folder?.name ?? "",
        whoCanSee: null,
        synced: false,
      });
      folderDialog.setOpen(true);
    },
    handleSaveFolder: (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      folderDialog.setOpen(false);
    },
    handleDeleteFolder: async () => {},
    handleMoveFolder: async () => {},
  } as unknown as FolderManagement;
  const rail = {
    railFolders: [RUSH],
    activeFolder: null,
    setActiveFolder: () => {},
    gate,
    management,
    marks,
    loadFailed: false,
    onRetryLoad: () => {},
  };
  return (
    <main id="main-content">
      {inPopover ? <FolderMenu {...rail} /> : <FolderRail {...rail} />}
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

type User = ReturnType<typeof userEvent.setup>;

async function closeWith(how: "Escape" | "Cancel" | "Save", user: User) {
  if (how === "Escape") {
    await user.click(screen.getByLabelText("Folder name"));
    await user.keyboard("{Escape}");
  } else if (how === "Cancel") {
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  } else {
    await user.type(screen.getByLabelText("Folder name"), "x");
    await user.keyboard("{Enter}");
  }
}

describe("Documents dialogs hand focus back on close (#5595)", () => {
  it.each([
    ["the rail", "New folder", "Escape", false],
    ["the rail", "New folder", "Cancel", false],
    ["the rail", "New folder", "Save", false],
    ["the rail", "Edit Rush", "Escape", false],
    ["the Folder popover", "New folder", "Escape", true],
    ["the Folder popover", "New folder", "Cancel", true],
    ["the Folder popover", "Edit Rush", "Escape", true],
    ["the Folder popover", "Edit Rush", "Save", true],
  ] as const)(
    "in %s, %s then %s returns focus to the opener",
    async (_, openerName, how, inPopover) => {
      const user = userEvent.setup();
      render(<Folders inPopover={inPopover} />);
      if (inPopover) {
        await user.click(
          screen.getByRole("button", { name: "Folder: All files" }),
        );
      }
      if (openerName === "Edit Rush") {
        await user.click(
          await screen.findByRole("button", { name: "Edit folders" }),
        );
      }
      const opener = await screen.findByRole("button", { name: openerName });
      await user.click(opener);
      await screen.findByRole("dialog", {
        name: openerName === "New folder" ? "New folder" : "Edit folder",
      });
      await closeWith(how, user);
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: /folder$/ })).toBeNull(),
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
