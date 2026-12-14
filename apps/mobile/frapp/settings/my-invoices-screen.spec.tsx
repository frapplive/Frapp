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

const browser = vi.hoisted(() => ({ open: vi.fn(() => Promise.resolve()) }));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("expo-web-browser", () => ({ openBrowserAsync: browser.open }));
vi.mock("@/lib/settings/settings-search", () => ({
  settingWebUrl: () => "https://app.example.test/preferences?section=invoices",
}));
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

/** Settings › Account › My invoices on the phone (#7900): to read; Pay is the web's (#7916). */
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

  it("lists your invoices with what you owe, and pays on the web, not here", async () => {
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
    // No Pay of the phone's own yet (#7916): one row opens the web's.
    expect(controls.filter((name) => /pay/i.test(name))).toEqual([
      "Pay on the web",
    ]);
    const row = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Pay on the web",
    )[0]!;
    await act(async () => row.props.onPress());
    expect(browser.open).toHaveBeenCalledWith(
      "https://app.example.test/preferences?section=invoices",
    );
  });

  it("offers no Pay on the web with nothing owed", async () => {
    state.mine.invoices = [
      {
        id: "i2",
        user_id: "me",
        title: "Spring dues",
        amount: 15000,
        status: "PAID",
        due_date: "2026-04-01",
      },
    ];
    await draw();
    expect(screenText(tree!)).not.toContain("Pay on the web");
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
