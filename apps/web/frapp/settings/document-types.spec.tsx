import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  types: [] as { id: string; name: string; sort_order: number }[] | undefined,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/resources",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => null,
  PermissionView: () => null,
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentTypes: () => ({
    data: state.types,
    isPending: state.types === undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useCreateDocumentType: () => ({
    mutateAsync: state.create,
    isPending: false,
  }),
  useUpdateDocumentType: () => ({
    mutateAsync: state.update,
    isPending: false,
  }),
  useDeleteDocumentType: () => ({
    mutateAsync: state.remove,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useFeatureModule: () => ({
      ready: true,
      on: true,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    // Drive is drawn by its own spec (`resources-page.spec.tsx`).
    useDriveSettings: () => ({ manages: false }),
  };
});

import { DocumentTypesView } from "./document-types";
import { ResourcesPage } from "./resources-page";

const TYPES = [
  { id: "t1", name: "Bylaws", sort_order: 0 },
  { id: "t2", name: "Minutes", sort_order: 1 },
];

describe("Settings › Chapter › Resources › Document types (#7900)", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.types = TYPES;
    state.create.mockReset().mockResolvedValue({});
    state.update.mockReset().mockResolvedValue({});
    state.remove.mockReset().mockResolvedValue({});
    toast.mockReset();
  });

  it("lists the types under Documents' Tools for a member, with their count", () => {
    state.permissions = ["members:view"];
    render(<ResourcesPage />);
    expect(screen.getByText("Document types")).toBeInTheDocument();
    expect(screen.getByText("2 types")).toBeInTheDocument();
  });

  it("reads the list as facts for a member: no New type, rows don't open", () => {
    state.permissions = ["members:view", "chapter_docs:upload"];
    render(<DocumentTypesView />);
    expect(screen.queryByRole("button", { name: "New type" })).toBeNull();
    expect(screen.getByText("Bylaws")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Bylaws/ })).toBeNull();
  });

  it("adds a type for chapter_docs:manage", async () => {
    state.permissions = ["members:view", "chapter_docs:manage"];
    render(<DocumentTypesView />);
    await userEvent.click(screen.getByRole("button", { name: "New type" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "  Budget ");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New type" }),
    );
    expect(state.create).toHaveBeenCalledWith({ name: "Budget" });
  });

  it("won't add a name another type has, told apart as the server does", async () => {
    render(<DocumentTypesView />);
    await userEvent.click(screen.getByRole("button", { name: "New type" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "by-laws");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "New type" }),
    );
    expect(state.create).not.toHaveBeenCalled();
  });

  it("renames a type from its row", async () => {
    render(<DocumentTypesView />);
    await userEvent.click(screen.getByRole("button", { name: /Minutes/ }));
    const dialog = screen.getByRole("dialog");
    const field = within(dialog).getByRole("textbox");
    await userEvent.clear(field);
    await userEvent.type(field, "Meeting minutes");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "t2",
      name: "Meeting minutes",
    });
  });

  it("deletes a type only after asking", async () => {
    render(<DocumentTypesView />);
    await userEvent.click(screen.getByRole("button", { name: /Bylaws/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete type" }),
    );
    expect(state.remove).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText("Its documents keep everything but the type."),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.remove).toHaveBeenCalledWith("t1");
  });

  it("opens straight on the list at view=document-types", () => {
    render(<ResourcesPage view="document-types" />);
    expect(screen.getByText("Bylaws")).toBeInTheDocument();
  });

  it("closes New type on Escape when untouched and asks before discarding a typed name", async () => {
    render(<DocumentTypesView />);
    await userEvent.click(screen.getByRole("button", { name: "New type" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "New type" }));
    await userEvent.type(
      within(screen.getByRole("dialog")).getByRole("textbox"),
      "Budget",
    );
    await userEvent.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
