import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A council event's code, scanned in the app (#8909). */
const h = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  status: "authenticated",
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: h.status }),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});

import { FrappClientProvider } from "@repo/hooks";
import { COUNCIL_CHECK_IN_WORDS as WORDS } from "@repo/hooks/council-check-in";
import { useRouter } from "expo-router";
import { CouncilCheckInScreen } from "@/frapp/council/check-in-screen";
import { forgetScans, peekScanReturn } from "@/frapp/council/kept-scan";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const COUNCIL = {
  id: "c",
  name: "Interfraternity Council",
  mark_text: "IFC",
  color: "#33475b",
};
const CHI = { id: "chi", name: "Chi Phi", mark_text: null, color: "#b3261e" };
const START = {
  pass: "pass-1",
  event: { id: "e1", name: "Hazing prevention" },
  council: COUNCIL,
  chapters: [CHI],
  roles: [],
};
const HERE = {
  event: START.event,
  council: COUNCIL,
  chapter: CHI,
  check_in_id: "x",
  checked_in_at: "2027-02-02T19:04:00.000Z",
  already: false,
  need_kind: "number",
  needed: 8,
  here: 3,
  here_people: [
    {
      id: "x",
      user_id: "u1",
      name: "Alex Kim",
      title: null,
      roles: [],
      typed: false,
      checked_in_at: "2027-02-02T19:04:00.000Z",
    },
  ],
};

let tree: ReactTestRenderer | undefined;
const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const said = () => screenText(tree!);
const draw = async (answers: Record<string, unknown>) => {
  h.POST.mockImplementation((path: string) =>
    Promise.resolve(answers[path.split("/").at(-1)!]),
  );
  await act(async () => {
    tree = create(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <FrappClientProvider client={h as never}>
          <FrappUi>
            <CouncilCheckInScreen eventId="e1" token="code-1" />
          </FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
  await settle();
  return said();
};
const last = (label: RegExp, does: string) =>
  tree!.root
    .findAll(
      (one) =>
        typeof one.props.accessibilityLabel === "string" &&
        label.test(one.props.accessibilityLabel) &&
        typeof one.props[does] === "function",
    )
    .at(-1)!;
const press = async (label: RegExp) => {
  await act(async () => last(label, "onPress").props.onPress());
  await settle();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  h.status = "authenticated";
  forgetScans();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council event's code in the app", () => {
  it("checks a member of one of its chapters in at once", async () => {
    const words = await draw({
      start: { data: START },
      mine: { data: { here: HERE } },
    });
    expect(words).toContain(WORDS.youreHere);
    expect(words).toContain("Hazing prevention");
    expect(words).toContain("3 of 8");
    expect(words).toContain("Alex Kim");
    expect(words).not.toContain(WORDS.pickChapter);
  });

  it("asks anyone else for a name and a chapter", async () => {
    const words = await draw({
      start: { data: START },
      mine: { data: { here: null } },
      typed: { data: { ...HERE, already: false } },
    });
    // The event's own ticket, over whose event it is.
    expect(words).toContain("Hazing prevention");
    expect(words).toContain(WORDS.title);
    expect(words).toContain("Interfraternity Council");
    await act(async () =>
      last(new RegExp(`^${WORDS.name}$`), "onChangeText").props.onChangeText(
        "Sam Ortiz",
      ),
    );
    await press(new RegExp(`^${WORDS.chapter}`));
    await press(/^Chi Phi/);
    await press(new RegExp(`^${WORDS.submit}$`));
    expect(
      h.POST.mock.calls.find(([path]) => path.endsWith("/typed"))?.[1].body,
    ).toMatchObject({ pass: "pass-1", name: "Sam Ortiz", chapter_id: "chi" });
    expect(said()).toContain(WORDS.youreHere);
    expect(said()).toContain("Hazing prevention");
    expect(said()).toContain("Sam Ortiz");
    expect(said()).toContain(WORDS.someoneElse);
  });

  it("gives the form to someone signed out, and their check-in once they sign in", async () => {
    h.status = "unauthenticated";
    const words = await draw({ start: { data: START } });
    expect(words).toContain(WORDS.title);
    await press(new RegExp(`^${WORDS.signIn}$`));
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith("/sign-in");
    expect(peekScanReturn()).toBe("/council-check-in?council=e1&t=code-1");
    act(() => tree!.unmount());

    // Back from signing in: the code on the wall has changed since.
    h.status = "authenticated";
    h.POST.mockClear();
    expect(
      await draw({
        start: {
          error: {
            statusCode: 403,
            code: "council_check_in.code",
            message: "",
          },
        },
        mine: { data: { here: HERE } },
      }),
    ).toContain(WORDS.youreHere);
    expect(h.POST.mock.calls.map(([path]) => path)).toEqual([
      "/v1/council-check-ins/mine",
    ]);
  });

  it("sends the code again for someone who scanned before check-in opened", async () => {
    const words = await draw({
      start: {
        error: {
          statusCode: 403,
          code: "council_check_in.closed",
          message: "",
        },
      },
    });
    expect(words).toContain(WORDS.closed);
    h.POST.mockImplementation((path: string) =>
      Promise.resolve({
        data: path.endsWith("/start") ? START : { here: HERE },
      }),
    );
    await press(new RegExp(`^${WORDS.tryAgain}$`));
    await settle();
    expect(said()).toContain(WORDS.youreHere);
  });

  it("says a code from earlier has changed", async () => {
    const words = await draw({
      start: {
        error: { statusCode: 403, code: "council_check_in.code", message: "" },
      },
    });
    expect(words).toContain(WORDS.changed);
    expect(words).toContain(WORDS.changedLine);
  });
});
