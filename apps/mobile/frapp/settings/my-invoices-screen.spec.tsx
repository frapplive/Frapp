import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  mine: {
    userId: "me",
    status: "ready" as "ready" | "loading" | "error",
    error: null as Error | null,
    retry: vi.fn(),
    retrying: false,
    invoices: [] as {
      id: string;
      user_id: string;
      title: string;
      amount: number;
      status: "OPEN" | "PAID" | "VOID" | "DRAFT";
      due_date: string;
    }[],
    owed: 0,
  },
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/invoice-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/invoice-settings")>()),
  useMyInvoices: () => state.mine,
}));

import { MyInvoicesScreen } from "@/frapp/settings/my-invoices-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Account › My invoices on the phone (#7900): to read, no Pay. */
describe("the phone's My invoices", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.mine.status = "ready";
    state.mine.invoices = [];
    state.mine.owed = 0;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MyInvoicesScreen />
        </FrappUi>,
      );
    });
  };

  it("lists your invoices with what you owe, and offers no Pay", async () => {
    state.mine.invoices = [
      {
        id: "i1",
        user_id: "me",
        title: "Fall dues",
        amount: 15000,
        status: "OPEN",
        due_date: "2026-12-01",
      },
    ];
    state.mine.owed = 15000;
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Fall dues");
    expect(text).toContain("You owe $150.00");
    expect(text).toContain("$150.00 · Open");
    const controls = tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .map((node) => String(node.props.accessibilityLabel ?? ""));
    expect(controls.some((name) => /pay/i.test(name))).toBe(false);
  });

  it("says when there is nothing, and when the read failed", async () => {
    await draw();
    expect(screenText(tree!)).toContain("Nothing billed to you yet.");
    act(() => tree?.unmount());
    state.mine.status = "error";
    await draw();
    expect(screenText(tree!)).toContain("Couldn't load your invoices");
  });
});
