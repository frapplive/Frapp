import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A council's event in a chapter's own Frapp, on the phone (#8909): web's
 * `council-visit-page.spec.tsx` on the same page state.
 */
const h = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PUT: vi.fn(),
  DELETE: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "u-me",
  useMemberDisplayNames: () => ({
    nameFor: () => "Me",
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTaskWhoChoices: () => ({ choices: [], loading: false }),
}));

import { FrappClientProvider } from "@repo/hooks";
import { COUNCIL_VISIT_WORDS as WORDS } from "@repo/hooks/council-visits";
import { CouncilVisitScreen } from "@/frapp/events/council-visit-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const HOUR = 60 * 60_000;
const from = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString();
const VISIT = {
  id: "e1",
  name: "Hazing prevention",
  description: null,
  location: "Union 214",
  starts_at: from(48),
  ends_at: from(50),
  need_kind: "number",
  need_value: 8,
  need_roles: [],
  check_in_open: false,
  check_in_used: false,
  council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
  needed: 8,
  here: 0,
  people: 0,
  going: 1,
  my_pick: null,
  my_roles: [],
  open_roles: [],
  my_check_in_at: null,
  going_people: [
    {
      user_id: "u-me",
      name: "Alex Kim",
      title: null,
      cant: false,
      picked_by_name: "Jo Park",
    },
  ],
  roles: [],
  here_people: [],
};

let tree: ReactTestRenderer | undefined;
const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const draw = async (visit: object, permissions = ["events:update"]) => {
  h.GET.mockImplementation((path: string) =>
    Promise.resolve({
      data:
        path === "/v1/council-events/{id}"
          ? visit
          : path === "/v1/users/me/permissions"
            ? { permissions }
            : [],
    }),
  );
  await act(async () => {
    tree = create(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <FrappClientProvider client={h as never} chapterId="chi">
          <FrappUi>
            <CouncilVisitScreen eventId="e1" />
          </FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  // What the viewer may change is known a moment after the event.
  await settle();
  await settle();
  return screenText(tree!);
};
const pressable = (label: string) =>
  tree!.root.findAll(
    (one) =>
      one.props.accessibilityLabel === label &&
      typeof one.props.onPress === "function",
  );
const press = async (label: string) => {
  await act(async () => pressable(label).at(-1)!.props.onPress());
  await settle();
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council's event in a chapter, on the phone", () => {
  it("says how many have to be there, and lets an officer change who goes", async () => {
    const words = await draw(VISIT);
    expect(words).toContain("Interfraternity Council");
    expect(words).toContain(WORDS.needed(8));
    expect(words).toContain(WORDS.addPeople);
    h.DELETE.mockResolvedValue({ data: { ...VISIT, going_people: [] } });
    await press(WORDS.remove("Alex Kim"));
    expect(h.DELETE.mock.calls[0]?.[1].params.path).toEqual({
      id: "e1",
      userId: "u-me",
    });
    expect(screenText(tree!)).toContain(WORDS.nobodyPicked);
  });

  it("shows a member who is going, and nothing to change", async () => {
    const words = await draw(VISIT, ["members:view"]);
    expect(words).toContain("Alex Kim");
    expect(words).not.toContain(WORDS.addPeople);
    expect(pressable(WORDS.remove("Alex Kim"))).toHaveLength(0);
  });

  it("lets a picked member say they can't make it", async () => {
    expect(
      await draw({ ...VISIT, my_pick: "going" }, ["members:view"]),
    ).toContain(WORDS.pickedBy("Jo Park"));
    h.PUT.mockResolvedValue({ data: { ...VISIT, my_pick: "cant" } });
    await press(WORDS.cant);
    expect(h.PUT.mock.calls[0]?.[1].body).toEqual({ cant: true });
    expect(screenText(tree!)).toContain(WORDS.youCant);
  });
});
