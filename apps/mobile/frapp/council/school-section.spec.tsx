import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The school addresses on a council's People on the phone (#8827), web's
 * `school-section.spec.tsx` on the same hooks.
 */
const h = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  kind: "council",
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { kind: h.kind, permissions: h.permissions },
  }),
}));

import { FrappClientProvider } from "@repo/hooks";
import { COUNCIL_SCHOOL_WORDS as WORDS } from "@repo/hooks/council-school";
import { SchoolSection } from "@/frapp/council/school-section";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const SHARES = "/v1/council/school-shares";
const DANA = {
  id: "share-1",
  email: "dana@northfield.edu",
  pieces: ["numbers", "chapter_numbers", "chapters"],
  created_at: "2027-01-02T00:00:00.000Z",
  mail_due_at: null,
  opened_at: null,
  opened_by_name: null,
};
const SCHOOL = { domains: ["northfield.edu"], recruits: true, shares: [DANA] };
const PREVIEW = {
  council_id: "council-1",
  council_name: "Interfraternity Council",
  council_mark_text: null,
  term: "Spring 2027",
  shared_by: null,
  pieces: ["numbers", "names"],
  numbers: { signed_up: 412, joined: 31 },
  chapters: [],
  candidates: [
    {
      id: "p1",
      first_name: "Owen",
      last_name: "Bradley",
      preferred_name: null,
      class_year: 2030,
      registered_at: "2027-01-02T00:00:00.000Z",
      school_email: null,
      phone: null,
      has_phone: true,
      joined: [],
      forms: [],
      picked: [],
    },
  ],
  officers: [],
};

let tree: ReactTestRenderer | undefined;
const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const draw = async () => {
  await act(async () => {
    tree = create(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <FrappClientProvider client={h as never} chapterId="council-1">
          <FrappUi>
            <SchoolSection />
          </FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
  return screenText(tree!);
};
const labelled = (label: string, handler: string) =>
  tree!.root.findAll(
    (one) =>
      one.props.accessibilityLabel === label &&
      typeof one.props[handler] === "function",
  )[0];
const press = async (label: string) => {
  await act(async () => labelled(label, "onPress")!.props.onPress());
  await settle();
};
const type = async (value: string) => {
  const field = tree!.root.findAll(
    (one) => typeof one.props.onChangeText === "function",
  )[0]!;
  await act(async () => field.props.onChangeText(value));
};

beforeEach(() => {
  vi.clearAllMocks();
  h.permissions = ["*"];
  h.kind = "council";
  h.GET.mockImplementation((path: string) =>
    Promise.resolve({ data: path === SHARES ? SCHOOL : PREVIEW }),
  );
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the school on a council's People, on the phone", () => {
  it("lists each address with what it sees and whether it was opened", async () => {
    const said = await draw();
    expect(said).toContain("dana@northfield.edu");
    expect(said).toContain(WORDS.notOpened);
  });

  it("reads nothing for anyone who can't run recruitment", async () => {
    h.permissions = ["members:view"];
    await draw();
    act(() => tree?.unmount());
    h.permissions = ["*"];
    h.kind = "chapter";
    await draw();
    expect(h.GET).not.toHaveBeenCalledWith(SHARES, expect.anything());
  });

  it("reads the candidates only once their page is opened", async () => {
    await draw();
    await press(WORDS.add);
    const previewed = () =>
      h.GET.mock.calls.some(([path]) => path === `${SHARES}/preview`);
    expect(previewed()).toBe(false);
    await press(WORDS.seePage);
    expect(previewed()).toBe(true);
    const said = screenText(tree!);
    expect(said).toContain("412");
    // Only the numbers are ticked to begin with.
    expect(said).not.toContain("Owen Bradley");
  });

  it("adds an address with just what was ticked", async () => {
    await draw();
    await press(WORDS.add);
    await type("fsl@northfield.edu");
    h.POST.mockResolvedValue({
      data: {
        ...SCHOOL,
        shares: [DANA, { ...DANA, id: "share-2", email: "fsl@northfield.edu" }],
      },
    });
    const commits = tree!.root.findAll(
      (one) =>
        one.props.accessibilityLabel === WORDS.add &&
        typeof one.props.onPress === "function",
    );
    await act(async () => commits[commits.length - 1]!.props.onPress());
    await settle();
    expect(h.POST).toHaveBeenCalledWith(SHARES, {
      body: {
        email: "fsl@northfield.edu",
        pieces: ["numbers", "chapter_numbers", "chapters"],
      },
    });
    expect(screenText(tree!)).toContain("fsl@northfield.edu");
  });
});
