import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A folder's Permissions on the phone (3C9, #7301): web's
 * `resources/resource-access.tsx`. What the rows offer is
 * `useFolderAccessForm`'s; these pin who Everyone else covers and the
 * footer's count (#7891), and that they follow the rows as they change.
 */
const state = vi.hoisted(() => ({
  data: null as unknown,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-documents")>()),
  ...(await import("@repo/hooks/test-document-reads")).documentReadMocks(state),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  const mutation = () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => ({})),
    isPending: false,
  });
  return {
    ...actual,
    useChapterAccent: () => null,
    useResourcesData: () => state.data,
    useDocumentAccessOptions: () => ({
      data: ACCESS_OPTIONS,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useSetFolderLevels: mutation,
    useSetDocumentAccess: mutation,
  };
});

import { ACCESS_WORDS, RESOURCES_WORDS, type ResourcesData } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  documentRow,
  folderRow,
  resetResourceRowIds,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { ResourceAccessScreen } from "@/frapp/resources/resource-access-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const option = (
  entry: string,
  kind: string,
  name: string,
  users: string[],
) => ({
  entry,
  kind,
  id: entry.split(":")[1],
  name,
  color: null,
  tier_id: null,
  user_ids: users,
});

/** Made-up names: the officers' tier, Actives, and two roles left off. */
const ACCESS_OPTIONS = vi.hoisted(() => ({
  options: [] as unknown[],
  always: ["tier:top"],
  kept_tiers: ["tier:top"],
  outranking: [] as string[],
}));
ACCESS_OPTIONS.options = [
  option("tier:top", "tier", "Officers", ["u1", "u2"]),
  option("role:actives", "role", "Actives", ["u1", "u2", "u3", "u4"]),
  option("role:new", "role", "New members", ["u5", "u6"]),
  option("role:alumni", "role", "Alumni", ["u7"]),
];

describe("Permissions on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const onClose = vi.fn();

  beforeEach(() => {
    onClose.mockReset();
    resetResourceRowIds();
    state.data = { ...(state.data as ResourcesData), retrying: false };
    state.data = resourcesDataFixture({
      folders: [
        folderRow("Rush", {
          who_can_see: ["role:actives", "tier:top"],
          my_level: "manage",
        }),
      ],
      documents: [],
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    dropAllKeptDrafts();
  });

  const draw = async (id = "folder-1") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourceAccessScreen id={id} onClose={onClose} />
        </FrappUi>,
      );
    });
  };

  it("keeps a Drive file to its folder while Drive follows Frapp (#6598)", async () => {
    const line =
      "Google Drive opens this file for everyone who can open its folder.";
    const file = documentRow("Bylaws", {
      folder: "House",
      drive_file_id: "drive-1",
    });
    const library = (driveFollows: boolean) =>
      resourcesDataFixture({
        folders: [folderRow("House", { my_level: "manage" })],
        documents: [file],
        over: { driveFollows },
      });
    state.data = library(false);
    await draw(file.id);
    expect(screenText(tree!)).toContain("Only these");
    expect(screenText(tree!)).not.toContain(line);
    act(() => tree!.unmount());
    state.data = library(true);
    await draw(file.id);
    expect(screenText(tree!)).not.toContain("Only these");
    expect(screenText(tree!)).toContain(line);
  });

  it("says its name, and the folder or the file it is of", async () => {
    await draw();
    expect(screenText(tree!)).toContain("Permissions");
    expect(screenText(tree!)).toContain("Rush");
    act(() => tree!.unmount());
    const file = documentRow("Bylaws", { folder: "House" });
    state.data = resourcesDataFixture({
      folders: [folderRow("House", { my_level: "manage" })],
      documents: [file],
    });
    await draw(file.id);
    expect(screenText(tree!)).toContain("Permissions");
    expect(screenText(tree!)).toContain("Bylaws");
  });

  it("says who Everyone else covers and how many can open it (#7891)", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(ACCESS_WORDS.everyoneElse);
    expect(text).toContain("New members 2 · Alumni 1");
    expect(text).toContain(ACCESS_WORDS.peopleCanOpen(4));
  });

  it("counts again as a row changes", async () => {
    await draw();
    await press("New members, No access");
    await press(`${ACCESS_WORDS.levels.view}. ${ACCESS_WORDS.levelLines.view}`);
    const text = screenText(tree!);
    expect(text).toContain(ACCESS_WORDS.peopleCanOpen(6));
    expect(text).toContain("Alumni 1");
    expect(text).not.toContain("New members 2");
  });

  it("says nobody else once the rows cover the whole chapter", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain(ACCESS_WORDS.everyoneElseNobody);
    // Every role off the list given a level: no one is left for Everyone
    // else to name.
    for (const role of ["New members", "Alumni"]) {
      await press(`${role}, ${ACCESS_WORDS.levels.none}`);
      await press(
        `${ACCESS_WORDS.levels.view}. ${ACCESS_WORDS.levelLines.view}`,
      );
    }
    const text = screenText(tree!);
    expect(text).toContain(ACCESS_WORDS.everyoneElseNobody);
    expect(text).not.toContain("Alumni 1");
    expect(text).toContain(ACCESS_WORDS.peopleCanOpen(7));
  });

  it.each([
    {
      of: "a folder",
      id: () => "folder-1",
      change: async () => {
        await press("New members, No access");
        await press(
          `${ACCESS_WORDS.levels.view}. ${ACCESS_WORDS.levelLines.view}`,
        );
      },
      changed: () => screenText(tree!).includes(ACCESS_WORDS.peopleCanOpen(6)),
    },
    {
      of: "a file",
      id: () => {
        const file = documentRow("Bylaws", { folder: "House" });
        state.data = resourcesDataFixture({
          folders: [folderRow("House", { my_level: "manage" })],
          documents: [file],
        });
        return file.id;
      },
      change: () => press(new RegExp(`^${ACCESS_WORDS.onlyThese}`)),
      changed: () => screenText(tree!).includes("Officers"),
    },
  ])(
    "keeps what was changed of $of when it is left, and Cancel asks before it goes",
    async ({ id, change, changed }) => {
      const of = id();
      await draw(of);
      await change();
      expect(changed()).toBe(true);
      // The swipe back.
      act(() => tree!.unmount());
      await draw(of);
      expect(changed()).toBe(true);
      expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.draftRestored);

      await press(CONTROL_WORDS.cancel);
      expect(onClose).not.toHaveBeenCalled();
      await press(UNSAVED_CHANGES_WORDS.keep);
      expect(changed()).toBe(true);
      await press(CONTROL_WORDS.cancel);
      // The question's own, over the restored line's.
      const answers = find(UNSAVED_CHANGES_WORDS.discard);
      await act(async () => answers.at(-1)!.props.onPress());
      expect(onClose).toHaveBeenCalledOnce();
      act(() => tree!.unmount());
      await draw(of);
      expect(changed()).toBe(false);
      // With nothing changed there is nothing to ask about.
      await press(CONTROL_WORDS.cancel);
      expect(onClose).toHaveBeenCalledTimes(2);
    },
  );

  it("waits for a folder just made rather than saying it isn't there", async () => {
    state.data = { ...(state.data as ResourcesData), retrying: true };
    await draw("folder-new");
    expect(screenText(tree!)).not.toContain(RESOURCES_WORDS.noSuchFile);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === ACCESS_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
    act(() => tree!.unmount());
    state.data = { ...(state.data as ResourcesData), retrying: false };
    await draw("folder-new");
    expect(screenText(tree!)).toContain(RESOURCES_WORDS.noSuchFile);
  });
});
