import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  modules: {} as Record<string, boolean>,
  types: [] as unknown[] | undefined,
  failed: false,
  save: vi.fn(async () => true),
  remove: vi.fn(async () => true),
  offline: false,
  hoursOn: true,
  set: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { modulePermissions } = await vi.importActual<
    typeof import("@repo/hooks/module-settings")
  >("@repo/hooks/module-settings");
  return {
    ...actual,
    useChapterAccent: () => null,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useFeatureModule: (module?: { key: string }) => ({
      ready: true,
      on: module ? state.modules[module.key] !== false : true,
      canManage: state.permissions.includes("*"),
      pending: false,
      set: vi.fn(),
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: (key: string) =>
        modulePermissions(key).map((entry) => ({
          permission: entry.permission,
          label: entry.label,
          description: entry.description,
          value: "Exec board",
        })),
      viewOf: () => null,
    }),
    useEventTypesSettings: () => {
      const types = (state.types ?? []) as never[];
      return {
        query: {
          data: state.types,
          isPending: state.types === undefined && !state.failed,
          isError: state.failed,
          error: new TypeError("Failed to fetch"),
          refetch: vi.fn(),
        },
        types,
        canManage: actual.canManageEventTypes(state.permissions),
        full: false,
      };
    },
    useEventTypeForm: ({
      type,
    }: {
      type: { name: string; counts_study_hours?: boolean } | null;
    }) => ({
      draft: {
        name: type?.name ?? "",
        points: "0",
        required: false,
        study: type?.counts_study_hours ?? false,
      },
      set: state.set,
      hoursOn: state.hoursOn,
      unmet: type ? null : "Give the type a name.",
      nameMax: 60,
      saving: false,
      deleting: false,
      save: state.save,
      remove: state.remove,
    }),
  };
});

import {
  CalendarEventTypesScreen,
  CalendarScreen,
} from "@/frapp/settings/calendar-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const SOCIAL = {
  id: "t1",
  name: "Social",
  point_value: 5,
  is_mandatory: false,
  color_key: "coral",
};

/** Settings › Chapter › Calendar on the phone (3F8, #7450; R12Phones). */
describe("the phone's Chapter › Calendar", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.modules = {};
    state.types = [SOCIAL];
    state.failed = false;
    state.offline = false;
    state.hoursOn = true;
    pointWords.current = { point: "point", points: "points" };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const named = (label: string) =>
    tree!.root.findAll((node) => {
      const name = node.props.accessibilityLabel as string | undefined;
      return (
        (node.type as unknown) === "Pressable" &&
        (name === label || name?.startsWith(`${label}, `) === true)
      );
    });
  const press = async (label: string) => {
    const node = named(label)[0];
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("draws Events' switch, its event types under Tools, then Who can", async () => {
    await draw(<CalendarScreen />);
    const said = screenText(tree!);
    const order = ["Events", "Tools", "Event types", "1 type", "Who can"];
    let at = -1;
    for (const word of order) {
      const next = said.indexOf(word, at + 1);
      expect(next, word).toBeGreaterThan(at);
      at = next;
    }
  });

  it("shows only the switch on Tasks while Tasks is off", async () => {
    state.modules = { tasks: false };
    await draw(<CalendarScreen tab="tasks" />);
    const said = screenText(tree!);
    expect(said).not.toContain("Who can");
    expect(said).not.toContain("Event types");
  });

  it("lists each type with what it sets", async () => {
    await draw(<CalendarEventTypesScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Social");
    expect(said).toContain("5 points");
  });

  it("says each type's points in the chapter's word, one and many (#7551)", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    state.types = [
      SOCIAL,
      { ...SOCIAL, id: "t3", name: "Study", point_value: 1 },
    ];
    await draw(<CalendarEventTypesScreen />);
    const said = screenText(tree!);
    expect(said).toContain("5 merits");
    expect(said).toContain("1 merit");
    expect(said).toContain("take a type's merits and attendance");
    expect(said).not.toContain("points");
  });

  it("edits a type from its row and saves it", async () => {
    await draw(<CalendarEventTypesScreen />);
    await press("Social");
    await press("Save");
    expect(state.save).toHaveBeenCalled();
  });

  it("sets whether a type counts as study hours, where the chapter keeps hours (#8758)", async () => {
    state.types = [
      SOCIAL,
      { ...SOCIAL, id: "t3", name: "Library", counts_study_hours: true },
    ];
    const label = "Counts as study hours";
    const study = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === label &&
          typeof node.props.onValueChange === "function",
      )[0];
    await draw(<CalendarEventTypesScreen />);
    await press("Library");
    expect(study()!.props.value).toBe(true);
    act(() => tree!.unmount());
    await draw(<CalendarEventTypesScreen />);
    await press("Social");
    expect(study()!.props.value).toBe(false);
    await act(async () => study()!.props.onValueChange(true));
    expect(state.set).toHaveBeenCalledWith({ study: true });
    act(() => tree!.unmount());
    state.hoursOn = false;
    await draw(<CalendarEventTypesScreen />);
    await press("Social");
    expect(screenText(tree!)).not.toContain(label);
  });

  it("deletes a type only after asking", async () => {
    await draw(<CalendarEventTypesScreen />);
    await press("Social");
    await press("Delete type");
    expect(state.remove).not.toHaveBeenCalled();
    await press("Delete");
    expect(state.remove).toHaveBeenCalled();
  });

  it("reads the list for a role that can't change it", async () => {
    state.permissions = ["members:view"];
    await draw(<CalendarEventTypesScreen />);
    expect(named("New type")).toHaveLength(0);
    // A fact with a lock, its word the reason: never a sentence under it.
    expect(screenText(tree!)).toContain("View only");
    expect(screenText(tree!)).not.toContain(
      "Your role can't change event types.",
    );
    expect(named("View only. Locked for your role")).toHaveLength(1);
  });

  it("says a failed read", async () => {
    state.types = undefined;
    state.failed = true;
    await draw(<CalendarEventTypesScreen />);
    expect(screenText(tree!)).toContain("Couldn't load the event types.");
  });
});
