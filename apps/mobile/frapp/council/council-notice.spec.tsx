import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  council: true,
  permissions: ["council:chapters_manage"] as string[],
  review: null as Record<string, unknown> | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    chapter: { id: "council-1" },
    permissions: h.permissions,
    council: h.council,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCouncil: () => ({ data: { review: h.review } }),
}));
vi.mock("@repo/hooks/use-council-review", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAnswerCouncilReview: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { COUNCIL_NOTICE_WORDS as WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { CouncilNotice } from "./council-notice";

let tree: ReactTestRenderer | null = null;
const { press } = pressByLabel(() => tree!);
const draw = () => {
  act(() => {
    tree = create(
      <FrappUi>
        <CouncilNotice />
      </FrappUi>,
    );
  });
  return screenText(tree!);
};
const review = (status: string, over = {}) => ({
  status,
  decided_at: null,
  notify_email: null,
  ...over,
});

beforeEach(() => {
  h.council = true;
  h.permissions = ["council:chapters_manage"];
  h.review = review("waiting", { notify_email: "jreyes@northfield.edu" });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

describe("the notice on a council's own pages", () => {
  it("says it is pending, and where the answer goes", () => {
    const said = draw();
    expect(said).toContain(WORDS.pending);
    expect(said).toContain("jreyes@northfield.edu");
    expect(said).not.toContain(WORDS.answer);
  });

  it("asks an officer for what the team needs, and opens where to send it", async () => {
    h.review = review("asked");
    expect(draw()).toContain(WORDS.askedLine);
    await press(WORDS.answer);
    expect(screenText(tree!)).toContain(WORDS.answerLabel);
  });

  it("draws nothing in a chapter", () => {
    h.council = false;
    expect(draw()).not.toContain(WORDS.pending);
  });
});
