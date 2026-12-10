import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockClasses = vi.fn();
const words = vi.hoisted(() => ({
  current: undefined as { vocabulary: Record<string, string> } | undefined,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePledgeClasses: (options?: { enabled?: boolean }) => mockClasses(options),
}));

vi.mock("@/lib/hooks/use-chapter-vocabulary", () => ({
  useChapterVocabulary: () => words.current,
}));

import { MemberPledgeClassSection } from "./member-pledge-class-section";

const CLASSES = [
  { id: "alpha", name: "Alpha" },
  { id: "beta", name: "Beta" },
];

describe("MemberPledgeClassSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    words.current = undefined;
    mockClasses.mockReturnValue({
      data: CLASSES,
      isPending: false,
      isSuccess: true,
      isError: false,
    });
  });

  it("shows the member's class read-only, with nothing to edit (#6529)", () => {
    render(<MemberPledgeClassSection open pledgeClassId="beta" />);
    expect(
      screen.getByRole("region", { name: "Pledge class" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the class in the chapter's own word, once", () => {
    words.current = { vocabulary: { class: "Line" } };
    render(<MemberPledgeClassSection open pledgeClassId="alpha" />);
    expect(screen.getByRole("region", { name: "Line" })).toBeInTheDocument();
    // The row's label is the only visible "Line": no heading repeats it.
    expect(screen.getAllByText("Line", { exact: true })).toHaveLength(1);
  });

  it("draws nothing and reads nothing for a member with no class", () => {
    const { container } = render(
      <MemberPledgeClassSection open pledgeClassId={null} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(mockClasses).toHaveBeenLastCalledWith({ enabled: false });
  });

  it("says Loading while the class list is on its way", () => {
    mockClasses.mockReturnValue({ data: undefined, isPending: true });
    render(<MemberPledgeClassSection open pledgeClassId="alpha" />);
    expect(screen.getByText("Loading")).toBeInTheDocument();
  });
});
