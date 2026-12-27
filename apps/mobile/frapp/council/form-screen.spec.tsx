import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The council's sign-up form on the phone (#8802), web's `form-page.spec.tsx`
 * on the same page state. The API is a stand-in at the client.
 */
const h = vi.hoisted(() => ({
  chatOnly: false,
  permissions: ["*"] as string[],
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
  listEnabled: [] as (boolean | undefined)[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("expo-keep-awake", () => ({ useKeepAwake: vi.fn() }));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({
    data: { id: "council-1", name: "Interfraternity Council" },
  }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => vi.fn(),
}));
vi.mock("@/frapp/council/council-notice", () => ({
  CouncilNotice: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => h.chatOnly,
  useReadOnlyNotice: () =>
    h.chatOnly ? { title: "Read only", meta: "The plan ended" } : null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentChapter: () => ({
    data: {
      id: "council-1",
      name: "Interfraternity Council",
      kind: "council",
      recruitment_model: "open_bidding",
    },
  }),
  useMyPermissions: () => ({ data: { permissions: h.permissions } }),
}));
vi.mock("@repo/hooks/use-council-recruitment", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCouncilMasterList: (_term: unknown, options?: { enabled?: boolean }) => {
    h.listEnabled.push(options?.enabled);
    return {
      data: options?.enabled
        ? {
            season: null,
            seasons: [],
            chapters: [],
            candidates: [
              { forms: [{ chapter_id: null, label: "quad-table" }] },
              { forms: [{ chapter_id: null, label: "quad-table" }] },
              { forms: [{ chapter_id: "dr", label: null }] },
            ],
          }
        : undefined,
      error: null,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    };
  },
  useCouncilKnownSeasons: () => [],
}));

import { drawQr } from "@repo/formatting/qr";
import { COUNCIL_FORM_WORDS as WORDS } from "@repo/hooks/council-form";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import { FrappClientProvider } from "@repo/hooks";
import { CouncilFormScreen } from "@/frapp/council/form-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { screenText } from "@/test/screen-text";

const SETTINGS = {
  form: { id: "form-1", slug: "abc", path: "/f/abc", is_open: true },
  labels: [
    {
      id: "code-1",
      label: "quad-table",
      path: "/f/abc?src=quad-table",
      created_at: "2027-01-02T00:00:00.000Z",
    },
  ],
  approved: true,
  takes_signups: true,
  opens_at: null,
  chapters: 22,
  left_off: [] as string[],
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
            <CouncilFormScreen />
          </FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
  return screenText(tree!);
};
const press = async (label: RegExp) => {
  const [node] = tree!.root.findAll(
    (one) =>
      typeof one.props.accessibilityLabel === "string" &&
      label.test(one.props.accessibilityLabel) &&
      typeof one.props.onPress === "function",
  );
  await act(async () => node!.props.onPress());
  await settle();
};

/** Share is the bar's own button. */
const sharesFromTheBar = () =>
  tree!.root.findAll(
    (node) => node.props.bar?.main?.label === FORM_CODE_WORDS.share,
  ).length > 0;

beforeEach(() => {
  vi.clearAllMocks();
  h.chatOnly = false;
  h.permissions = ["*"];
  h.listEnabled = [];
  h.GET.mockResolvedValue({ data: SETTINGS });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council's sign-up form on the phone", () => {
  it("holds up the plain link, then the code of a place that is picked", async () => {
    const said = await draw();
    expect(said).toContain("/f/abc");
    expect(said).not.toContain("src=quad-table");
    expect(said).toContain(WORDS.chapterForms);
    await press(/^Quad table/);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.d ===
          drawQr(`${webAppOrigin()}/f/abc?src=quad-table`, { mark: true }).path,
      ),
    ).not.toHaveLength(0);
    // The council's form has no page to print yet.
    expect(screenText(tree!)).not.toContain(FORM_CODE_WORDS.print);
  });

  it("takes sign-ups again from the strip", async () => {
    h.GET.mockResolvedValue({
      data: { ...SETTINGS, form: { ...SETTINGS.form, is_open: false } },
    });
    expect(await draw()).toContain(WORDS.stopped);
    h.PATCH.mockResolvedValue({ data: SETTINGS });
    await press(new RegExp(`^${WORDS.start}`));
    expect(h.PATCH).toHaveBeenCalledWith("/v1/council/recruitment/form", {
      body: { is_open: true },
    });
    expect(screenText(tree!)).not.toContain(WORDS.stopped);
  });

  it("only shares for someone who can't run recruitment", async () => {
    h.permissions = ["council:recruitment_view"];
    const said = await draw();
    expect(said).toContain(FORM_CODE_WORDS.fullScreen);
    expect(sharesFromTheBar()).toBe(true);
    expect(said).not.toContain(WORDS.newCode);
  });

  it("still shares while the council isn't paying, and changes nothing", async () => {
    h.chatOnly = true;
    const said = await draw();
    expect(said).toContain("Read only");
    expect(sharesFromTheBar()).toBe(true);
    expect(said).not.toContain(WORDS.newCode);
  });

  it("reads nothing, and says why, without the permission", async () => {
    h.permissions = ["members:view"];
    expect(await draw()).toContain(COUNCIL_RECRUITMENT_WORDS.noAccess);
    expect(h.GET).not.toHaveBeenCalledWith(
      "/v1/council/recruitment/form",
      expect.anything(),
    );
    expect(h.listEnabled.every((one) => one === false)).toBe(true);
  });

  it("offers another try when it didn't load", async () => {
    h.GET.mockResolvedValue({ error: { status: 500, message: "no" } });
    expect(await draw()).toContain(WORDS.cantLoad);
  });
});
