import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushSignupsCardView } from "@repo/hooks/rush-signups-card";

/**
 * The day's sign-ups in the recruitment channel on the phone (#5985), drawn
 * from what `useRushSignupsCard` answers (its own spec holds the rules).
 */
const data = vi.hoisted(() => ({
  view: undefined as unknown,
  options: undefined as
    { recruitmentOff: boolean; onRefused: (line: string) => void } | undefined,
  moduleStatus: "ready",
  rushOn: true,
  hold: null as string | null,
  errorToast: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@repo/hooks/rush-signups-card", () => ({
  useRushSignupsCard: (_payload: unknown, options: typeof data.options) => {
    data.options = options;
    return data.view;
  },
}));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({
    status: data.moduleStatus,
    isEnabled: () => data.rushOn,
  }),
  usePaidWriteHold: () => ({ hold: data.hold, loading: false }),
}));
vi.mock("@repo/ui/phone/toast", () => ({ errorToast: data.errorToast }));

import { STATUS_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { prospectPath } from "../shell/places";
import { FrappUi } from "../ui/provider";
import { RushSignupsCard } from "./rush-signups-card";
import { ShowFromTopProvider } from "./show-from-top";

const PAYLOAD = {
  day: "2026-12-21",
  starts_at: "2026-12-21T05:00:00.000Z",
  ends_at: "2026-12-22T05:00:00.000Z",
  newest_at: "2026-12-21T18:00:00.000Z",
};
const claim = vi.fn();
const toggle = vi.fn();
const hold = vi.fn();
const showFromTop = vi.fn();
const VIEW: RushSignupsCardView = {
  title: "Sign-ups today",
  state: "ready",
  count: 7,
  rows: [
    {
      id: "p1",
      name: "Owen Bradley",
      line: "2029 · Referred by Trevor Nakamura",
      duplicate: true,
      owner: null,
      claim,
    },
    {
      id: "p2",
      name: "Sam Petrov",
      line: "2029",
      duplicate: false,
      owner: { name: "Cole Bennett", src: null, tint: null },
      claim: null,
    },
  ],
  more: { label: "Show all 7", open: false, toggle },
};

describe("the day's sign-ups card", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    data.moduleStatus = "ready";
    data.rushOn = true;
    data.hold = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = (view: RushSignupsCardView = VIEW) => {
    data.view = view;
    act(() => {
      tree = create(
        <FrappUi>
          <ShowFromTopProvider value={showFromTop}>
            <RushSignupsCard
              messageId="card-1"
              payload={PAYLOAD}
              onHold={hold}
            />
          </ShowFromTopProvider>
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const labels = () =>
    tree!.root
      .findAll((node) => typeof node.type === "string")
      .map((node) => node.props.accessibilityLabel as string | undefined);

  it("lists each prospect, who opens on their own screen", async () => {
    const words = draw();
    expect(words).toContain("Sign-ups today");
    expect(words).toContain("7");
    expect(words).toContain("2029 · Referred by Trevor Nakamura");
    await press.press("Owen Bradley, 2029 · Referred by Trevor Nakamura");
    expect(router.push).toHaveBeenCalledWith(prospectPath("p1"));
  });

  it("ends a row with who has them or a claim, and marks a duplicate", async () => {
    draw();
    expect(labels()).toContain(STATUS_WORDS.duplicate);
    expect(labels()).toContain("Cole Bennett");
    expect(labels()).not.toContain("Claim Sam Petrov");
    await press.press("Claim Owen Bradley");
    expect(claim).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("greys Claim, with the reason, while the chapter can't write", () => {
    data.hold = "Offline";
    draw();
    const button = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Claim Owen Bradley" &&
        node.props.accessibilityState !== undefined,
    );
    expect(button.props.accessibilityState.disabled).toBe(true);
    expect(button.props.accessibilityHint).toBe("Offline");
  });

  it("opens to all of them from its top, and folds where it is", async () => {
    draw();
    await press.press("Show all 7");
    expect(toggle).toHaveBeenCalledOnce();
    expect(showFromTop).toHaveBeenCalledExactlyOnceWith("card-1");
    draw({
      ...VIEW,
      more: { label: "Show fewer", open: true, toggle },
    } as RushSignupsCardView);
    await press.press("Show fewer");
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(showFromTop).toHaveBeenCalledOnce();
  });

  it("opens the message's sheet on a press and hold anywhere on a row", () => {
    draw();
    const rows = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.onLongPress !== undefined,
    );
    // Each row's words and the end beside them.
    expect(rows).toHaveLength(4);
    for (const row of rows) act(() => row.props.onLongPress());
    expect(hold).toHaveBeenCalledTimes(4);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("is its title alone when the viewer can't see prospects", () => {
    expect(draw({ title: "Sign-ups today", state: "hidden" })).toBe(
      "Sign-ups today",
    );
  });

  it("offers another try when the list didn't load", async () => {
    const retry = vi.fn();
    const words = draw({
      title: "Sign-ups today",
      state: "failed",
      retry,
      retrying: false,
    });
    expect(words).toContain("Couldn't load sign-ups");
    await press.press("Try again");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("calls Recruitment off only once that is known, and says a refusal", () => {
    data.rushOn = false;
    data.moduleStatus = "loading";
    draw();
    expect(data.options?.recruitmentOff).toBe(false);
    data.moduleStatus = "ready";
    draw();
    expect(data.options?.recruitmentOff).toBe(true);
    data.options?.onRefused("Someone else claimed them first.");
    expect(data.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Someone else claimed them first." }),
    );
  });
});
