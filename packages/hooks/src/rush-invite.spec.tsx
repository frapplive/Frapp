import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRushInvite } from "./rush-invite";
import { createHookWrapper } from "./test-utils";

const ROLES = [
  { id: "r-new", name: "New Member", permissions: [] },
  { id: "r-active", name: "Active", permissions: [] },
];

/** The API as each read answers it; a `null` email refuses the form's. */
function reads(over: {
  email?: string | null;
  role?: string | null;
  invitable?: string[];
}) {
  return vi.fn(async (path: string) => {
    switch (path) {
      case "/v1/rush/candidates/{id}/form":
        return over.email === null
          ? { error: { statusCode: 500 } }
          : { data: { submission: { email: over.email } } };
      case "/v1/rush/settings":
        return {
          data: {
            new_member_role_id: over.role ?? null,
            default_new_member_role_id: "r-new",
          },
        };
      case "/v1/invites/roles":
        return { data: { role_ids: over.invitable ?? ["r-new", "r-active"] } };
      case "/v1/roles":
        return { data: ROLES };
      default:
        throw new Error(path);
    }
  });
}

function invite(
  GET: ReturnType<typeof reads>,
  origin: "pnm" | "manual" = "pnm",
  offered = true,
) {
  return renderHook(
    ({ id }: { id: string }) => useRushInvite({ id, origin }, { offered }),
    {
      wrapper: createHookWrapper({ client: { GET }, chapterId: "c1" }),
      initialProps: { id: "p1" },
    },
  );
}

describe("useRushInvite", () => {
  it("opens once it has their email and the chapter's new-member role", async () => {
    const { result } = invite(reads({ email: "owen@example.edu" }));
    expect(result.current.open).toBe(false);
    act(() => result.current.start());
    await waitFor(() => expect(result.current.open).toBe(true));
    expect(result.current.pending).toBe(false);
    expect(result.current.prospect).toEqual({
      candidateId: "p1",
      email: "owen@example.edu",
      role: "New Member",
    });
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
  });

  it("waits, and says so, while it is still reading", () => {
    const GET = vi.fn(() => new Promise(() => undefined));
    const { result } = invite(GET as never);
    expect(result.current.pending).toBe(false);
    act(() => result.current.start());
    expect(result.current).toMatchObject({ open: false, pending: true });
  });

  it("picks the role the chapter chose, and none the viewer can't invite into", async () => {
    const chosen = invite(reads({ email: "a@example.edu", role: "r-active" }));
    act(() => chosen.result.current.start());
    await waitFor(() => expect(chosen.result.current.open).toBe(true));
    expect(chosen.result.current.prospect.role).toBe("Active");

    const barred = invite(
      reads({ email: "a@example.edu", invitable: ["r-active"] }),
    );
    act(() => barred.result.current.start());
    await waitFor(() => expect(barred.result.current.open).toBe(true));
    expect(barred.result.current.prospect.role).toBeNull();
  });

  it("asks for no form for a prospect a member added, and opens without one that failed", async () => {
    const GET = reads({ email: "a@example.edu" });
    const added = invite(GET, "manual");
    act(() => added.result.current.start());
    await waitFor(() => expect(added.result.current.open).toBe(true));
    expect(added.result.current.prospect.email).toBeNull();
    expect(GET.mock.calls.map(([path]) => path)).not.toContain(
      "/v1/rush/candidates/{id}/form",
    );

    const failed = invite(reads({ email: null }));
    act(() => failed.result.current.start());
    await waitFor(() => expect(failed.result.current.open).toBe(true));
    expect(failed.result.current.prospect.email).toBeNull();
  });

  it("reads nothing while no invite is offered", () => {
    const GET = reads({});
    invite(GET, "pnm", false);
    expect(GET).not.toHaveBeenCalled();
  });

  it("doesn't open on the next prospect the pane turns to", async () => {
    const { result, rerender } = invite(reads({ email: "a@example.edu" }));
    act(() => result.current.start());
    await waitFor(() => expect(result.current.open).toBe(true));
    rerender({ id: "p2" });
    expect(result.current).toMatchObject({ open: false, pending: false });
  });
});
